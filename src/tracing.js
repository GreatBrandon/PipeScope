const fs = require('fs');
const path = require('path');
const yargsParser = require('yargs-parser');
const { getWorkDir } = require('./dirs');
const parserArgs = require('./parserArgs');

const rec = (text, file, line) => ({ text, src: [{ file, line }] });

function addWarn(latest, warning) {
    (latest.warn ??= []).push(warning);
}

function checkAndWarn(input, latest) {
    if (input) addWarn(latest, 'Warn: ignoring stdin');
}

function checkVersionAndHelp(parsedArgs, latest, input, cmd) {
    if (parsedArgs.version || parsedArgs.help) {
        checkAndWarn(input, latest);
        traceLinesInOrder(cmd, latest);
        return true;
    }
    return false;
}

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
    return {lines: s.newlines+1, terminated: s.lastByte === 10 }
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
            checkAndWarn(input, latest);
            traceLinesInOrder(cmd, latest);
            break;
        case 'head':
            traceHead(args, latest, input);
            break;
        case 'tail':
            traceTail(args, latest, input);
            break;
        case 'wc':
            traceWC(args, latest, input);
            break;
        case 'uniq':
            traceUniq(args, latest, input);
            break;
        case 'cat':
            traceCat(args, latest, input);
            break;
        case 'cut':
            traceCut(args, latest, input);
            break;
        case 'tr':
            traceTr(args, latest, input);
            break;
        case 'find':
            traceFind(args, latest, input);
            break;
        case 'grep':
            traceLinesInOrder('grep', latest);
            break;
        case 'sort':
            traceLinesInOrder('sort', latest);
            break;
        case 'od':
            traceLinesInOrder('od', latest);
            break;
        default:
            dummyRecords(latest);
            break;
    }
}

// TODO remove after everything is done
function dummyRecords(latest) {
    latest.recs = latest.out.split('\n').map((text, i) => rec(text, 'dummy', i + 1));
}

function traceLinesInOrder(filenameOrCmd, latest) {
    latest.recs = latest.out.split('\n').map((text, i) => rec(text, filenameOrCmd, i + 1));
}

function traceHeadStdIn(latest, input) {
    latest.recs = latest.out.split('\n').map((text, i) => ({
        text,
        src: input.recs[i] ? [...input.recs[i].src] : [{ file: 'head', line: i + 1 }]
    }));
}

function traceHead(args, latest, input) {
    const parsedArgs = yargsParser(normalizeArgs(args), parserArgs.head);
    const inputs = parsedArgs._;

    if (checkVersionAndHelp(parsedArgs, latest, input, 'head')) return;

    if (inputs.length === 0) {
        if (parsedArgs.verbose) {
            inputs.push('-');
        } else {
            if (input) {
                traceHeadStdIn(latest, input);
            } else {
                throw new Error("Unsupported, empty input from stdin");
            }
            return;
        }
    }

    if (inputs.length === 1 && !parsedArgs.verbose) {
        if (inputs[0] !== '-') {
            checkAndWarn(input, latest);
            traceLinesInOrder(inputs[0], latest);
        } else {
            traceHeadStdIn(latest, input);
        }
        return;
    }

    if (parsedArgs.quiet) {
        addWarn(latest, 'Quiet mode, dummy results used'); // TODO
        dummyRecords(latest);
        return;
    }

    // multifile and verbose
    let currentOutputLine = 0;
    let currentHeadLine = 1;
    let ignoredStdIn = true;
    let stdinConsumed = false;

    const recs = [];
    const bannerOf = name => name === '-' ? '==> standard input <==' : '==> ' + name + ' <==';
    const lines = latest.out.split('\n');
    for (let i = 0; i < inputs.length; i++) {
        const stdIn = inputs[i] === '-';
        const stdinAvailable = stdIn && input && !stdinConsumed; // only the first '-' gets real stdin
        if (stdIn) {
            ignoredStdIn = false;
            stdinConsumed = true;
        }
        
        const nextBanner = i + 1 === inputs.length ? null : bannerOf(inputs[i + 1]);

        recs.push(rec(bannerOf(inputs[i]), 'head', currentHeadLine++));
        currentOutputLine++;

        let currentTracedLine = 1;
        while (currentOutputLine < lines.length) {
            if (nextBanner !== null && lines[currentOutputLine] === '' && lines[currentOutputLine + 1] === nextBanner) {
                // the empty line before the next banner is always head output
                recs.push(rec('', 'head', currentHeadLine++));
                currentOutputLine++;
                break;
            }
            if (lines[currentOutputLine] === nextBanner) {
                break;
            }
            if (stdinAvailable) {
                const r = input.recs[currentTracedLine - 1];
                recs.push({
                    text: lines[currentOutputLine],
                    src: r ? [...r.src] : [{ file: 'head', line: currentHeadLine++ }]
                });
            } else if (stdIn) {
                // stdin already consumed (or missing): head generated this line itself
                recs.push(rec(lines[currentOutputLine], 'head', currentHeadLine++));
            } else {
                recs.push(rec(lines[currentOutputLine], inputs[i], currentTracedLine));
            }
            currentTracedLine++;
            currentOutputLine++;
        }
    }
    latest.recs = recs;
    if (ignoredStdIn && input) addWarn(latest, 'Warn: ignoring stdin');
}

function traceTailStdIn(latest, input) {
    const lines = latest.out.split('\n');
    const start = Math.max(0, input.recs.length - lines.length);
    latest.recs = lines.map((text, i) => {
        const r = input.recs[start + i];
        return {
            text,                                                    // text from the real output
            src: r ? [...r.src] : [{ file: 'tail', line: i + 1 }]    // sources from the input, copied
        };
    });
}

function traceTail(args, latest, input) {
    const parsedArgs = yargsParser(normalizeArgs(args), parserArgs.tail);
    const inputs = parsedArgs._;

    if (checkVersionAndHelp(parsedArgs, latest, input, 'tail')) return;

    if (inputs.length === 0) {
        if (parsedArgs.verbose) {
            inputs.push('-');
        } else {
            if (input) {
                traceTailStdIn(latest, input);
            } else {
                throw new Error("Unsupported, empty input from stdin");
            }
            return;
        }
    }

    if (inputs.length === 1 && !parsedArgs.verbose) {
        if (inputs[0] !== '-') {
            checkAndWarn(input, latest);
            traceFromBack(inputs[0], latest);
        } else {
            traceTailStdIn(latest, input);
        }
        return;
    }

    if (parsedArgs.quiet) {
        addWarn(latest, 'Dummy results used'); // TODO
        dummyRecords(latest);
        return;
    }

    let currentOutputLine = 0;
    let currentTailLine = 1;
    let ignoredStdIn = true;
    let stdinConsumed = false;

    const recs = [];
    const bannerOf = name => name === '-' ? '==> standard input <==' : '==> ' + name + ' <==';
    const lines = latest.out.split('\n');
    for (let i = 0; i < inputs.length; i++) {
        const stdIn = inputs[i] === '-';
        if (stdIn) ignoredStdIn = false;
        const nextBanner = i + 1 === inputs.length ? null : bannerOf(inputs[i + 1]);

        recs.push(rec(bannerOf(inputs[i]), 'tail', currentTailLine++));
        currentOutputLine++;

        const currentFileLines = [];
        let appendEmptyLine = false;
        while (currentOutputLine < lines.length) {
            if (nextBanner !== null && lines[currentOutputLine] === '' && lines[currentOutputLine + 1] === nextBanner) {
                // the empty line before the next banner is always tail output
                appendEmptyLine = true;
                break;
            }
            if (lines[currentOutputLine] === nextBanner) {
                break;
            }
            currentFileLines.push(lines[currentOutputLine]);
            currentOutputLine++;
        }

        const fileLength = currentFileLines.length;
        const stdinAvailable = stdIn && input && !stdinConsumed; // only the first '-' gets real stdin
        if (stdIn) stdinConsumed = true;

        if (stdinAvailable) {
            // local copy: never modify the previous stage's recs
            let stdinRecs = input.recs;
            if (nextBanner !== null && input.out.endsWith('\n')) {
                stdinRecs = stdinRecs.slice(0, -1); // phantom '' is not part of this section
            }
            const start = Math.max(0, stdinRecs.length - fileLength);
            currentFileLines.forEach((text, k) => {
                const r = stdinRecs[start + k];
                recs.push({
                    text, // text from the real output
                    src: r ? [...r.src] : [{ file: 'tail', line: currentTailLine++ }]
                });
            });
        } else if (stdIn) {
            // stdin already consumed (or missing): tail generated these lines itself
            for (const text of currentFileLines) {
                recs.push(rec(text, 'tail', currentTailLine++));
            }
        } else {
            const info = getTotalLines(inputs[i]);
            // terminated file followed by another banner: the phantom '' is the separator, not content
            const lastLine = info.terminated && nextBanner !== null ? info.lines - 1 : info.lines;
            const first = lastLine - fileLength + 1;
            currentFileLines.forEach((text, k) => {
                recs.push(rec(text, inputs[i], first + k));
            });
        }

        if (appendEmptyLine) {
            recs.push(rec('', 'tail', currentTailLine++));
            currentOutputLine++;
        }
    }
    latest.recs = recs;
    if (ignoredStdIn && input) addWarn(latest, 'Warn: ignoring stdin');
}

function traceFromBack(file, latest) {
    const totalLines = getTotalLines(file).lines;
    const lines = latest.out.split('\n');
    const first = totalLines - lines.length + 1; // file line number of the first output record
    latest.recs = lines.map((text, i) => rec(text, file, first + i));
}

function traceWC(args, latest, input) {
    const parsedArgs = yargsParser(args, parserArgs.wc);
    const inputs = parsedArgs._;

    if (checkVersionAndHelp(parsedArgs, latest, input, 'wc')) return;

    if (input && inputs.length > 0 && !inputs.includes('-')) {
        addWarn(latest, 'Warn: ignoring stdin');
    }

    traceLinesInOrder('wc', latest);
}

function traceUniq(args, latest, input) {
    const parsedArgs = yargsParser(args, parserArgs.uniq);
    const inputs = parsedArgs._;

    if (checkVersionAndHelp(parsedArgs, latest, input, 'uniq')) return;

    if (inputs.length == 2) {
        if (input && inputs[0] !== '-') {
            addWarn(latest, 'Warn: ignoring stdin');
        }

        if (inputs[1] !== '-') {
            addWarn(latest, 'Warn: output written to ' + inputs[1]);
        } else {
            traceLinesInOrder('uniq', latest);
        }
        return;
    }

    if (input && inputs.length == 1 && inputs[0] !== '-') {
        addWarn(latest, 'Warn: ignoring stdin');
    }

    traceLinesInOrder('uniq', latest);
}

function traceCat(args, latest, input) {
    const parsedArgs = yargsParser(args, parserArgs.cat);
    const inputs = parsedArgs._;
    const lines = latest.out.split('\n');

    if (checkVersionAndHelp(parsedArgs, latest, input, 'cat')) return;

    if (inputs.length === 0) {
        if (!input) throw new Error('Invalid state no input');
        latest.recs = lines.map((text, i) => ({
            text,
            src: [...input.recs[i].src]
        }));
        return;
    }

    const usesStdin = inputs.includes('-');
    if (usesStdin && !input) addWarn(latest, 'Warn: attempting to read from empty stdin');
    if (input && !usesStdin) addWarn(latest, 'Warn: ignoring stdin');

    const recs = [];
    let lastLineTerminated = true;
    let stdinConsumed = false;
    let phantomSrc = null; // sources for the trailing '' record

    // adds one output line; joins the previous record if that input had no trailing newline
    const addLine = src => {
        if (!lastLineTerminated) {
            recs[recs.length - 1].src.push(...src);
            lastLineTerminated = true;
        } else {
            recs.push({ text: '', src });
        }
    };

    for (const inp of inputs) {
        let count, terminated, srcOf, phantom;

        if (inp === '-') {
            if (stdinConsumed) {
                addWarn(latest, 'Warn: stdin was attempted to be consumed twice');
                continue;
            }
            stdinConsumed = true;
            if (!input) continue;
            const endsNl = input.out.endsWith('\n');
            count = input.out === '' ? 0 : input.recs.length - (endsNl ? 1 : 0);
            terminated = input.out === '' || endsNl;
            srcOf = k => [...input.recs[k].src];
            phantom = endsNl ? [...input.recs[count].src] : null;
        } else {
            const info = getTotalLines(inp);
            terminated = info.terminated;
            count = terminated ? info.lines - 1 : info.lines; // lines includes the phantom when terminated
            srcOf = k => [{ file: inp, line: k + 1 }];
            phantom = terminated ? [{ file: inp, line: count + 1 }] : null;
        }

        if (count === 0) continue; // empty input changes nothing

        for (let k = 0; k < count; k++) addLine(srcOf(k));
        lastLineTerminated = terminated;
        phantomSrc = phantom;
    }

    // output ends with '\n': keep the trailing '' record (recs.length === out.split('\n').length)
    if (lines[lines.length - 1] === '') {
        recs.push({ text: '', src: phantomSrc || [{ file: 'cat', line: 1 }] });
    }

    // options like -s can drop lines, so sources can't be matched up
    if (recs.length !== lines.length) {
        addWarn(latest, 'Dummy results used');
        dummyRecords(latest);
        return;
    }

    recs.forEach((r, i) => { r.text = lines[i]; }); // text always comes from the real output
    latest.recs = recs;
}

function traceCut(args, latest, input) {
    const parsedArgs = yargsParser(args, parserArgs.cut);
    const inputs = parsedArgs._;
    const lines = latest.out.split('\n');

    if (checkVersionAndHelp(parsedArgs, latest, input, 'cut')) return;

    if (parsedArgs.s) {
        dummyRecords(latest);
        if (latest.out) addWarn(latest, '-s argument used, dummy records used');
        else addWarn(latest, '-s argument used, no records found');
        return;
    }

    if (parsedArgs.z) {
        dummyRecords(latest);
        addWarn(latest, '-z argument used, dummy records used');
        return;
    }

    if (inputs.length === 0) {
        if (!input) throw new Error('Invalid state no input');
        latest.recs = lines.map((text, i) => ({
            text,
            src: [...input.recs[i].src]
        }));
        return;
    }
    
    const usesStdin = inputs.includes('-');
    if (usesStdin && !input) addWarn(latest, 'Warn: attempting to read from empty stdin');
    if (input && !usesStdin) addWarn(latest, 'Warn: ignoring stdin');

    const recs = [];
    let stdinConsumed = false;
    let phantomSrc = null; // sources for the trailing '' record

    for (const inp of inputs) {
        let count, srcOf, phantom;

        if (inp === '-') {
            if (stdinConsumed) {
                addWarn(latest, 'Warn: stdin was attempted to be consumed twice');
                continue;
            }
            stdinConsumed = true;
            if (!input) continue;
            const endsNl = input.out.endsWith('\n');
            count = input.out === '' ? 0 : input.recs.length - (endsNl ? 1 : 0);
            srcOf = k => [...input.recs[k].src];
            phantom = endsNl ? [...input.recs[count].src] : [{ file: 'cut', line: count + 1 }];
        } else {
            const info = getTotalLines(inp);
            if (!info) throw new Error(`Unsupported operand: ${inp}`);
            count = info.terminated ? info.lines - 1 : info.lines;
            srcOf = k => [{ file: inp, line: k + 1 }];
            phantom = [{ file: inp, line: count + 1 }];
        }

        if (count === 0) continue;

        // cut never joins inputs: each line is its own record, and an
        // unterminated last line still gets a newline in the output
        for (let k = 0; k < count; k++) recs.push({ text: '', src: srcOf(k) });
        phantomSrc = phantom;
    }

    if (lines[lines.length - 1] === '') {
        recs.push({ text: '', src: phantomSrc || [{ file: 'cut', line: 1 }] });
    }

    if (recs.length !== lines.length) {
        addWarn(latest, 'Dummy results used');
        dummyRecords(latest);
        return;
    }

    recs.forEach((r, i) => { r.text = lines[i]; });
    latest.recs = recs;
}

// match[k] = index of the input character that produced output character k, or null if they can't be matched
function alignChars(inText, outText, positional) {
    const match = new Array(outText.length);
    if (positional) {
        // pure translation: tr maps one character to one character
        if (inText.length !== outText.length) return null;
        for (let k = 0; k < outText.length; k++) match[k] = k;
        return match;
    }
    // delete / squeeze: the output is the input with characters removed, characters unchanged.
    // Whether a character is deleted depends only on the character itself, so greedy matching is exact.
    // For squeeze, the first character of each run is the one that is kept.
    let j = 0;
    for (let k = 0; k < outText.length; k++) {
        while (j < inText.length && inText[j] !== outText[k]) j++;
        if (j === inText.length) return null;
        match[k] = j++;
    }
    return match;
}

function traceTr(args, latest, input) {
    const parsedArgs = yargsParser(args, parserArgs.tr);
    const sets = parsedArgs._;

    if (checkVersionAndHelp(parsedArgs, latest, input, 'tr')) return;

    const fallback = reason => {
        addWarn(latest, `Warn: ${reason}, dummy results used`);
        dummyRecords(latest);
    };

    // tr only reads stdin
    if (!input) return fallback('tr has no previous stage to read from');
    if (sets.length < 1 || sets.length > 2) return fallback('unexpected number of character sets');

    const deleting = !!parsedArgs.d;
    const squeezing = !!parsedArgs.s;
    // tr SET1 SET2 translates. With -d, SET2 (if given) is only the squeeze set.
    const translating = !deleting && sets.length === 2;

    if (translating && squeezing) {
        // translate then squeeze: output characters differ from input characters and some are removed
        return fallback('-s with two sets translates and squeezes, so characters cannot be matched');
    }

    const inText = input.out;
    const outText = latest.out;
    const match = alignChars(inText, outText, translating);
    if (!match) return fallback('output characters could not be matched to input characters');

    // record index of every input character ('\n' belongs to the line it ends)
    const lastRec = input.recs.length - 1;
    const inRec = new Array(inText.length);
    for (let j = 0, r = 0; j < inText.length; j++) {
        inRec[j] = Math.min(r, lastRec);
        if (inText[j] === '\n') r++;
    }

    const outLines = outText.split('\n');
    let pos = 0;
    latest.recs = outLines.map((text, i) => {
        const isLast = i === outLines.length - 1;
        const start = pos;
        const end = pos + text.length + (isLast ? 0 : 1); // include the '\n' that ends this line
        pos = end;

        const seen = new Set();
        const src = [];
        for (let k = start; k < end; k++) {
            for (const s of input.recs[inRec[match[k]]].src) {
                const key = `${s.file}:${s.line}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    src.push({ ...s }); // copy so we never alias the previous stage
                }
            }
        }
        // empty span (the trailing '' after the final newline): use the input's last record
        if (src.length === 0) src.push(...input.recs[lastRec].src.map(s => ({ ...s })));

        return { text, src };
    });
}

function traceFind(args, latest, input) {
    let lastArgFile = false;
    let consumedStdIn = false;
    let helpOrVersion = false;
    for (const arg of args) {
        if (arg === '--version' || arg === '--help') {
            helpOrVersion = true;
            break;
        }
        if (!lastArgFile && arg === '-files0-from') {
            lastArgFile = true;
        } else {
            if (lastArgFile && arg === '-') consumedStdIn = true;
            lastArgFile = false;
        }
    }
    if (input && (helpOrVersion || !consumedStdIn)) addWarn(latest, 'Warn: ignoring stdin');
    traceLinesInOrder('find', latest);
}

module.exports = {
    getSourceRecords,
    addWarn
}