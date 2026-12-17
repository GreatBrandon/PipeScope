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

const parserArgs = {
    head: headAndTailArgs,
    tail: headAndTailArgs,
    wc:   wcArgs,
    uniq: uniqArgs,
    // override args like this
    // ls: getParserArgs(['help'], {
    //     h: ['human-readable']
    // }),
};
module.exports = parserArgs;