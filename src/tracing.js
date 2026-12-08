const fs = require('fs');
const path = require('path');
const yargsParser = require('yargs-parser');
const { getWorkDir } = require('./dirs');
const parserArgs = require('./parserArgs');

// count newlines in the first `limit` bytes of a file
function scanFile(file, workDir, limit = Infinity) {
    const p = path.resolve(workDir, file);
    const st = fs.statSync(p);
    if (!st.isFile()) return null;            // FIFO, /dev/zero, etc.
    const fd = fs.openSync(p, 'r');
    try {
        const buf = Buffer.alloc(1 << 16);
        const end = Math.min(st.size, limit);
        let pos = 0, newlines = 0, last = 10;
        while (pos < end) {
            const n = fs.readSync(fd, buf, 0, Math.min(buf.length, end - pos), pos);
            if (n === 0) break;
            for (let i = 0; i < n; i++) if (buf[i] === 10) newlines++;
            last = buf[n - 1];
            pos += n;
        }
        return { newlines, size: st.size, lastByte: last };
    } finally {
        fs.closeSync(fd);
    }
}

function getTotalLines(file) {
    const s = scanFile(file, getWorkDir());
    if (!s) return null;
    return s.newlines + 1; //(s.size > 0 && s.lastByte !== 10 ? 1 : 0); // unterminated last line counts
}

function checkAndWarn(input, latest) {
    if (input) latest.warn = "Warn: ignoring stdin";
}

// Normalizes args such as -1 into -n 1 (head and tail)
function normalizeArgs(args) {
    return args.map(arg => {
        if (/^-\d+$/.test(arg)) {
            return ['-n', arg.slice(1)];
        }
        return arg;
    }).flat();
}

function getSourceRecords(stage, results) {
    const [cmd, ...args] = stage;
    const latest = results[results.length - 1];
    let input = null;
    if (results.length !== 1) {
        input = results[results.length - 2]; // get input from previous stage
    }
    switch (cmd) {
        case 'ls':
        case 'echo':
            if (input) latest.warn = "Warn: ignoring stdin";
            traceLinesInOrder(cmd, latest);
            break;
        case 'head':
            traceHead(args, latest, input);
            break;
        case 'tail':
            traceTail(args, latest, input);
            break;
        default:
            dummyRecords(latest);
            break;
    }
}

// TODO remove after everything is done
function dummyRecords(latest) {
    let filenames = [];
    let lineNums = [];
    let lineNum = 1;
    const lines = latest.out.split('\n');
    for (const line of lines) {
        filenames.push('dummy');
        lineNums.push([lineNum++, line]);
    }
    latest.filenames = filenames;
    latest.lineNums = lineNums;
}

function traceLinesInOrder(cmd, latest) {
    let filenames = [];
    let lineNums = [];
    let lineNum = 1;
    const lines = latest.out.split('\n');
    for (const line of lines) {
        filenames.push(cmd);
        lineNums.push([lineNum++, line]);
    }
    latest.filenames = filenames;
    latest.lineNums = lineNums;
}

function traceHeadStdIn(latest, input) {
    const lines = latest.out.split('\n');
    latest.lineNums = input.lineNums.slice(0, lines.length);
    latest.filenames = input.filenames.slice(0, lines.length);
}

function traceHead(args, latest, input) {
    const parsedArgs = yargsParser(normalizeArgs(args), parserArgs.head);
    const inputs = parsedArgs._;
    
    if (parsedArgs.version || parsedArgs.help) {
        if (input) latest.warn = "Warn: ignoring stdin";
        traceLinesInOrder('head', latest);
        return;
    }

    if (inputs.length === 0) {
        if (input) {
            traceHeadStdIn(latest, input);
        } else {
            throw new Error("Unsupported, empty input from stdin");
        }
        return;
    }
    if (inputs.length === 1) {
        if (inputs[0] !== '-') {
            if (input) latest.warn = "Warn: ignoring stdin";
            traceLinesInOrder(inputs[0], latest);
        } else {
            traceHeadStdIn(latest, input);
        }
        return;
    }

    let quietMode = parsedArgs.q;
    let currentOutputLine = 0;
    let currentHeadLine = 1;
    let lineNums = [];
    let filenames = [];
    let ignoredStdIn = true;

    const lines = latest.out.split('\n');
    for (let i = 0; i < inputs.length; i++) {
        if (quietMode) {
            latest.warn = 'Dummy results used'; // TODO
            dummyRecords(latest);
            return;
        } else {
            const stdIn = inputs[i] === '-';
            if (stdIn) ignoredStdIn = false;
            const nextBanner = i+1 === inputs.length ? null : inputs[i+1] === '-' ? '==> standard input <==' : '==> ' + inputs[i+1] + ' <==';

            lineNums.push([currentHeadLine++, stdIn ? '==> standard input <==' : '==> ' + inputs[i] + ' <==']);
            filenames.push('head');
            currentOutputLine++;

            let currentTracedLine = 1;
            while (currentOutputLine < lines.length) {
                if (nextBanner !== null && lines[currentOutputLine] === '' && lines[currentOutputLine + 1] === nextBanner) {
                    // the empty line before the next banner is always head output
                    lineNums.push([currentHeadLine++, '']);
                    filenames.push('head');
                    currentOutputLine++;
                    break;
                }
                if (lines[currentOutputLine] === nextBanner) {
                    break;
                }
                if (stdIn) {
                    lineNums.push(input.lineNums[currentTracedLine-1]);
                    filenames.push(input.filenames[currentTracedLine-1]);
                } else {
                    lineNums.push([currentTracedLine, lines[currentOutputLine]]);
                    filenames.push(inputs[i]);
                }
                currentTracedLine++;
                currentOutputLine++;
            }
        }
    };
    latest.lineNums = lineNums;
    latest.filenames = filenames;
    if (ignoredStdIn && input) latest.warn = 'Warn: ignoring stdin';
}

function traceTailStdIn(latest, input) {
    const lines = latest.out.split('\n');
    const start = input.lineNums.length - lines.length;
    latest.lineNums = input.lineNums.slice(start);
    latest.filenames = input.filenames.slice(start);
}

function traceTail(args, latest, input) {
    const parsedArgs = yargsParser(normalizeArgs(args), parserArgs.tail);
    const inputs = parsedArgs._;

    if (parsedArgs.version || parsedArgs.help) {
        if (input) latest.warn = "Warn: ignoring stdin";
        traceLinesInOrder('tail', latest);
        return;
    }

    if (inputs.length === 0) {
        if (input) {
            traceTailStdIn(latest, input);
        } else {
            throw new Error("Unsupported, empty input from stdin");
        }
        return;
    }

    if (inputs.length === 1) {
        if (inputs[0] !== '-') {
            checkAndWarn(input, latest);
            traceFromBack(inputs[0], latest);
        } else {
            traceTailStdIn(latest, input);
        }
        return;
    }

    let quietMode = parsedArgs.q;
    let currentOutputLine = 0;
    let currentTailLine = 1;
    let lineNums = [];
    let filenames = [];
    let ignoredStdIn = true;

    const lines = latest.out.split('\n');
    for (let i = 0; i < inputs.length; i++) {
        if (quietMode) {
            latest.warn = 'Dummy results used'; // TODO
            dummyRecords(latest);
            return;
        } else {
            const stdIn = inputs[i] === '-';
            if (stdIn) ignoredStdIn = false;
            const nextBanner = i+1 === inputs.length ? null : inputs[i+1] === '-' ? '==> standard input <==' : '==> ' + inputs[i+1] + ' <==';
            
            lineNums.push([currentTailLine++, stdIn ? '==> standard input <==' : '==> ' + inputs[i] + ' <==']);
            filenames.push('tail');
            currentOutputLine++;

            let currentFileLines = [];
            let currentFileNames = [];
            let appendEmptyLine = false;
            while (currentOutputLine < lines.length) {
                if (nextBanner !== null && lines[currentOutputLine] === '' && lines[currentOutputLine + 1] === nextBanner) {
                    // the empty line before the next banner is always head output
                    appendEmptyLine = true;
                    break;
                }
                if (lines[currentOutputLine] === nextBanner) {
                    break;
                }
                currentFileLines.push(lines[currentOutputLine]);
                if (!stdIn) {
                    currentFileNames.push(inputs[i]);
                }
                currentOutputLine++;
            }

            const fileLength = currentFileLines.length;
            if (stdIn) {
                if (nextBanner !== null && input.out.endsWith('\n')) {
                    input.lineNums = input.lineNums.slice(0, -1);
                    input.filenames = input.filenames.slice(0, -1);
                }

                const start = input.lineNums.length - fileLength;
                lineNums.push(...input.lineNums.slice(start));
                filenames.push(...input.filenames.slice(start));
            } else {
                const totalLines = getTotalLines(inputs[i]);
                let lineNum = 1 - fileLength;
                for (const line of currentFileLines) {
                    lineNums.push([totalLines+lineNum++, line]);
                    filenames.push(inputs[i]);
                }
            }

            if (appendEmptyLine) {
                lineNums.push([currentTailLine++, '']);
                filenames.push('tail');
                currentOutputLine++;
            }
        }
    };
    latest.lineNums = lineNums;
    latest.filenames = filenames;
    if (ignoredStdIn && input) latest.warn = 'Warn: ignoring stdin';
}

function traceFromBack(file, latest) {
    let filenames = [];
    let lineNums = [];
    const totalLines = getTotalLines(file);
    const lines = latest.out.split('\n');
    let lineNum = 1 - lines.length;

    for (const line of lines) {
        filenames.push(file);
        lineNums.push([totalLines+lineNum++, line]);
    }
    latest.lineNums = lineNums;
    latest.filenames = filenames;
}

module.exports = {
    getSourceRecords
}