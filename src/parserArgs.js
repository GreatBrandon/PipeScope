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

const parserArgs = {
    head: headAndTailArgs,
    tail: headAndTailArgs,
    // override args like this
    // ls: getParserArgs(['help'], {
    //     h: ['human-readable']
    // }),
};
module.exports = parserArgs;