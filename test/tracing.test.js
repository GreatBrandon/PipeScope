const { test, describe, before } = require('node:test');
const { setWorkDir } = require('../src/dirs.js');
const { runStage, splitStages } = require("../src/functions");
const { getSourceRecords } = require("../src/tracing");

async function testPipelines(pipelines) {
    pipelines.forEach((pipeline) => {
        test(`Run pipeline: ${pipeline}`, async () => {
            const stages = splitStages(pipeline);
            const results = [];
            let input = '';
            for (const stage of stages) {
                const result = await runStage(stage, input);
                results.push({ cmd: stage.join(' '), ...result });
                if (result.code !== 0) {
                    console.log('Stage failed: ', results[results.length-1].cmd);
                    return;
                }
                input = result.out;
                try {
                    getSourceRecords(stage, results);
                } catch (e) {
                    (results[results.length - 1].warn ??= []).push('Tracing failed: ' + e.message);
                }
            }
            for (const r of results) {
                if (r.warn) {
                    for (const w of r.warn) console.log(w);
                    if (!r.recs) continue; // dont throw if empty lineNums
                }
                const shown = r.recs.length && r.recs[r.recs.length - 1].text === ''
                    ? r.recs.slice(0, -1)
                    : r.recs;
                    
                shown.forEach(rec => {
                    console.log(rec.src.map(x => `${x.file}:${x.line}`).join(', '), rec.text);
                });

                if (r.err) {
                    console.log('[error] ' + r.err);
                }
                // console.log(JSON.stringify(r.recs.map(x => x.text)));
                console.log();
            }
        });
    });
}

before(() => {
    setWorkDir(__dirname);
});

describe('Test ls tracing', () => {
    const pipelines = [
        'ls -l',
        'ls -l | ls',
    ];
    testPipelines(pipelines);
});

describe('Test echo tracing', () => {
    const pipelines = [
        String.raw`echo Hello world`,
        String.raw`echo -e Hello world\nI am\nmultiple lines | echo -e "New text\nOverwritten\nHi"`,
        String.raw`echo Hello world\nI am\nmultiple lines | echo "New text\nOverwritten\nHi"`,
    ];
    testPipelines(pipelines);
});

describe('Test head tracing', () => {
    const pipelines = [
        'ls -l | head -n 2',
        'ls -l | head -n -2',
        'ls -l | head -c -30 app.log',
        'ls -l | head -c -30 app.log - app2.log',
        'head',
        'head -',
        'head app.log',
        'head -2 app.log',
        'head -2 app.log | head app.log - app2.log',
        'head -2 app.log | head app.log app2.log',
        'head -c -30 app.log app2.log',
        'head app.log | head app2.log - - app.log', // 2 stdins
        'head app.log | head -2 app2.log - - app.log', // 2 stdins
        'head app.log | head -2 app2.log - app.log -', // 2 stdins
        'head -q app.log app2.log', // produces dummy output for now
        'head -v app.log',
        'head app.log | head -v',
        'head --help',
        'head -V'
    ];
    testPipelines(pipelines);
});

describe('Test tail tracing', () => {
    const pipelines = [
        'ls -l | tail -n 2',
        'ls -l | tail -n -2',
        'ls -l | tail -c -30 app.log',
        'ls -l | tail -c -30 app.log - app2.log',
        'tail',
        'tail -',
        'tail app.log',
        'tail -2 app.log',
        'tail -2 app.log | tail app.log - app2.log',
        'tail -2 app.log | tail app.log app2.log',
        'tail -c -30 app.log app2.log',
        'tail app.log | tail app2.log - - app.log', // 2 stdins
        'tail app.log | tail -n 2 app2.log - - app.log', // 2 stinds (must use -n 2 as linux doesn't allow -2 for multi files)
        'tail app.log | tail -n 2 app2.log - app.log -', // 2 stdins
        'tail -q app.log app2.log', // produces dummy output for now
        'tail -v app.log',
        'tail app.log | tail -v',
        'tail -h',
        'tail --version'
    ];
    testPipelines(pipelines);
});

describe('Test wc tracing', () => {
    const pipelines = [
        'head app.log | wc',
        'head app.log | wc -c',
        'head app.log | wc app2.log',
        'head app.log | wc app2.log -',
        'wc app.log',
        'wc app.log app2.log',
        'wc app.log --total always',
        'wc --help',
        'wc -V'
    ];
    testPipelines(pipelines);
});

describe('Test uniq tracing', () => {
    const pipelines = [
        'head app.log | uniq',
        'head app.log | uniq -c app2.log',
        'head app.log | uniq app2.log -',
        'head app.log | uniq app2.log app3.tmp | wc',
        'head app.log | uniq - app3.tmp | wc',
        'uniq app.log',
        'uniq app.log app3.tmp',
        'uniq -h',
        'uniq --version'
    ];
    testPipelines(pipelines);
});

describe('Test cat tracing', () => {
    const pipelines = [
        'ls -l | cat',
        'ls -l | cat -n',
        'ls -l | cat --show-all',
        'cat',
        'cat -',
        'cat - app.log',
        'cat app.log',
        'cat app.log app2.log',
        'cat app2.log app.log',
        'cat app.log | cat app2.log',
        'cat app.log | cat app2.log -',
        'cat app.log | cat app2.log - app.log',
        'cat app.log | cat app2.log - app.log -',
        'cat app2.log | cat - app.log',
        'cat --help',
        'cat -V'
    ];
    testPipelines(pipelines);
});

describe('Test cut tracing', () => {
    const pipelines = [
        'ls -l | cut -f 1',
        'ls -l | cut -f 1 -s',
        'ls -l | cut -f 1 -z',
        'cut -f 1',
        'cut -f 1 -',
        'cut -f 1 - app.log',
        'cut -f 1 app.log',
        'cut -f 1 -s app.log',
        'cut -f 1 -z app.log',
        'cut -f 1 app.log app2.log',
        'cut -f 1 app2.log app.log',
        'cut -f 1 app.log | cut -f 1 app2.log',
        'cut -f 1 app.log | cut -f 1 app2.log -',
        'cut -f 1 app.log | cut -f 1 app2.log - app.log',
        'cut -f 1 app.log | cut -f 1 app2.log - app.log -',
        'cut -f 1 app2.log | cut -f 1 - app.log',
        'cut --help',
        'cut -V'
    ];
    testPipelines(pipelines);
});

describe('Test tr tracing', () => {
    const pipelines = [
        // already in your list
        'cat app.log | tr E A',
        'cat app.log | tr -C E A',
        'cat app.log | tr -d E A',
        'cat app.log | tr -d -s E A',
        'cat app.log | tr -s E A',
        'cat app.log | tr -t E A',
        String.raw`cat app.log | tr -c '\n' A`,
        String.raw`cat app.log | tr -d -s '\n' A`,
        String.raw`cat app.log | tr -s '\n' A`,
        String.raw`cat app.log | tr -t '\n' A`,
        'tr --help',
        'tr -V',

        // plain translation: one character to one character, same line count
        'cat app.log | tr a-z A-Z',
        `cat app.log | tr '[:lower:]' '[:upper:]'`,
        'cat app.log | tr -t abc X',
        'cat app.log | tr -c E A',
        'ls -l | tr -c a-z X',

        // translation that changes the line count
        String.raw`cat app.log | tr E '\n'`,
        String.raw`cat app.log | tr -t E '\n'`,
        String.raw`cat app.log | tr '\n' ' '`,
        String.raw`cat app.log | tr '\n' '\n'`,

        // delete only
        'cat app.log | tr -d E',
        `cat app.log | tr -d '[:digit:]'`,
        String.raw`cat app.log | tr -d '\n'`,
        String.raw`cat app.log | tr -cd '\n'`,
        `cat app.log | tr -cd '[:alpha:]'`,
        'cat app.log | tr -d Z',                    // nothing to delete: output equals input
        `cat app.log | tr -d '[:print:]\\n'`,       // deletes everything: empty output

        // squeeze only
        'cat app.log | tr -s E',
        'cat app.log | tr -s a-z',
        String.raw`cat app.log | tr -s '\n'`,
        `ls -l | tr -s ' '`,

        // delete + squeeze (-ds): SET2 is only the squeeze set
        'cat app.log | tr -ds E A',
        'cat app.log | tr -sd E A',
        String.raw`cat app.log | tr -ds '\n' E`,

        // translate + squeeze: falls back to dummy records
        'cat app.log | tr -s a-z A-Z',
        `cat app.log | tr -cs 'A-Za-z' '\\n'`,
        'cat app.log | tr -s -t abc X',

        // input records that already have several sources, or that lack a trailing newline
        String.raw`cat app.log app2.log | tr -d '\n'`,
        String.raw`cat app2.log | tr -d '\n'`,
        `cat app2.log | tr E A`,
        `cat app.log app2.log | tr E A`,
        String.raw`cat app2.log app.log | tr E '\n'`,
    ];
    testPipelines(pipelines);
});

describe('Test find tracing', () => {
    const pipelines = [
        'find --help',
        'find --version',
        'cat app.log | find --version',
        'cat app.log | find --help',
        'cat app.log | find -files0-from finddirs.txt',
        'cat finddirs.txt | find -files0-from -',
        'find -type f',
        'cat app.log | find -type f'
    ];
    testPipelines(pipelines);
})