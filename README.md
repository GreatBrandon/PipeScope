# PipeScope
PipeScope: Linux Pipeline Explorer

## To run:

PipeScope is fully supported on Linux or WSL, using GNU coreutils commands.

PipeScope is partially supported on MacOS/Darwin, support is not guaranteed for all commands and/or arguments.

PipeScope is not supported on Windows or any other operating system, attempting to override the lock will cause errors.

### Run from npm:
Run `npm install -g pipescope`, then navigate to your chosen directory and run `pipescope`

### Run from source:
1. Clone this repository locally.
2. Run `npm install` to install npm packages
3. `node src/server.js` to launch PipeScope from this directory

To run from any directory, run `npm link`, then navigate to your chosen directory and run `pipescope`

## Features:

- **Stage-by-stage output:** see what each command in a pipeline produces, including its errors. Execution stops at the first stage that exits with a non-zero code.
- **Source tracing (experimental):** 10 commands, including `head`, `tail`, `cat`, `cut` and `tr` can trace output lines back to their input file and line number. Other commands, such as `grep` and `sort`, currently label lines by command and output position, and some options fall back to placeholder labels.
- **Restricted command set:** supports `cat`, `cut`, `echo`, `find`, `grep`, `head`, `ls`, `od`, `sort`, `tail`, `tr`, `uniq` and `wc`, with some arguments blocked. This is not a security sandbox, and some commands can still modify files.
- **Directory navigation:** use `cd` to change the working directory from within the app.
- **Execution history:** reopen earlier pipelines and their saved output without rerunning them. History lasts for the current launch.
- **Local web interface:** runs on `127.0.0.1` on a random port, requires a per-launch token to run commands, and offers light and dark themes.

Disclaimer: PipeScope is not responsible for preventing file modification or deletion. While every effort has been made to restrict such operations, some arguments may still remain and will be removed in the future.

### Testing:
As of 1.3.0, there are 211 tests, you can run them via the following steps:
- Using a Linux terminal or WSL, navigate to the `test` directory
- Run `node --test` or alternatively, run `node --test --experimental-test-coverage`

## FAQ:

### Why do I get "Unsupported syntax"?
Only pipes (`|`) work. Redirects, `;`, `&&` and unquoted wildcards are rejected, so put wildcards in quotes, e.g. `find . -name "*.log"`.

### Why did my `$VARIABLE` disappear?
Environment variables aren't expanded from your shell, and are replaced with empty text. Use single quotes if you need a literal `$`.

### Why did my pipeline stop early?
Any non-zero exit code stops the pipeline, including `grep` finding no matches.

### Why was a long-running command cut off?
Each stage has a 5-second timeout.

### Why do I get "bad token"?
The page is probably left over from an earlier launch, or the URL is missing its token. Use the URL printed in the terminal.

### Why is my history gone?
Each launch uses a new port, so the browser treats it as a new site.

### Can I use it on Windows?
Yes, through WSL, but not natively.

### Is it safe to run any pipeline?
No. PipeScope isn't a sandbox, so only run commands you'd be willing to run in your own terminal.

© Brandon Jaroszczak 2027