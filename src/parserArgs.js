const rootArgs = {
    configuration: {
        // 'parse-numbers': false,
        'boolean-negation': false,
        'dot-notation': false,
        'camel-case-expansion': false,
    },
    boolean: ['V', 'h'],
    alias: {
        h: ['help'],
        V: ['version']
    }
};

function getParserArgs(boolean = [], alias = {}) {
    return {
        ...rootArgs,
        boolean: [...rootArgs.boolean, ...boolean],
        alias: { ...rootArgs.alias, ...alias }
    };
}

const headAndTailArgs = getParserArgs(['q', 'v', 'z'], {
    q: ['quiet', 'silent'],
    v: ['verbose'],
    z: ['zero-terminated'],
    c: ['bytes'],
    n: ['lines']
});

const wcArgs = getParserArgs(['c', 'm', 'l', 'L', 'w'], {
    c: ['bytes'],
    m: ['chars'],
    l: ['lines'],
    L: ['max-line-length'],
    w: ['words']
});

const catArgs = getParserArgs(['A', 'b', 'e', 'E', 'n', 's', 't', 'T', 'u', 'v'], {
    A: ['show-all'],
    b: ['number-nonblank'],
    E: ['show-ends'],
    n: ['number'],
    s: ['squeeze-blank'],
    T: ['show-tabs'],
    v: ['show-nonprinting'],
});

const uniqArgs = getParserArgs(['D', 'w', 'c', 'i', 'd', 's', 'f', 'u', 'z'], {
    D: ['all-repeated'],
    w: ['check-chars'],
    c: ['count'],
    i: ['ignore-case'],
    d: ['repeated'],
    s: ['skip-chars'],
    f: ['skip-fields'],
    u: ['unique'],
    z: ['zero-terminated']
});

const cutArgs = getParserArgs(['w', 's', 'z', 'n', 'complement'], {
    b: ['bytes'],
    c: ['characters'],
    d: ['delimiter'],
    f: ['fields'],
    s: ['only-delimited'],
    z: ['zero-terminated'],
    O: ['output-delimiter'],
    n: ['no-partial']
});

const trArgs = getParserArgs(['c', 'd', 's', 't'], {
    c: ['complement', 'C'],
    d: ['delete'],
    s: ['squeeze-repeats'],
    t: ['truncate-set1']
});

const parserArgs = {
    head: headAndTailArgs,
    tail: headAndTailArgs,
    wc:   wcArgs,
    uniq: uniqArgs,
    cat:  catArgs,
    cut:  cutArgs,
    tr:   trArgs
    // override args like this
    // ls: getParserArgs(['help'], {
    //     h: ['human-readable']
    // }),
};
module.exports = parserArgs;