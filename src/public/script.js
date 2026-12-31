const token = new URLSearchParams(location.search).get('token');
const traceToggle = document.getElementById('traceToggle');
let lastStages = null; // most recent stage results, so the toggle can re-render without re-running

// History storage
const HISTORY_KEY = 'pipeScopeHistory';
let history = [];

try {
    history = JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
    if (!Array.isArray(history)) history = [];
} catch (e) {
    history = [];
}

// TODO known limitation of 5MB local storage, fix with local DB and save to file instead
// fix when allowing saving and reopening files
// Save history to localStorage
function saveHistory() {
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (e) {
        console.error('Unable to save execution history:', e);
    }
}

// Render execution history
function renderHistory() {
    const list = document.getElementById('historyList');
    list.innerHTML = '';

    if (history.length === 0) {
        list.textContent = 'No previous executions.';
        return;
    }

    history.forEach((entry, index) => {
        const item = document.createElement('div');
        item.className = 'historyItem';

        const command = document.createElement('button');
        command.className = 'historyCommand';
        command.textContent = entry.pipeline;
        command.title = entry.pipeline;

        const date = document.createElement('small');
        date.textContent = new Date(entry.timestamp).toLocaleString();

        command.addEventListener('click', () => {
            lastStages = entry.stages;
            document.getElementById('pipelineInput').value = entry.pipeline;
            renderStages();
        });

        const deleteBtn = document.createElement('button');
        deleteBtn.textContent = '×';
        deleteBtn.title = 'Delete execution';

        deleteBtn.addEventListener('click', () => {
            history.splice(index, 1);
            saveHistory();
            renderHistory();
        });

        item.append(command, date, deleteBtn);
        list.append(item);
    });
}

// Add execution to history
function addToHistory(pipeline, stages) {
    history.unshift({
        pipeline,
        stages,
        timestamp: Date.now()
    });

    saveHistory();
    renderHistory();
}

// Restore saved trace preference
try {
    traceToggle.checked = localStorage.getItem('showTrace') === '1';
} catch (e) {}

// Render stages
function renderStages() {
    const box = document.getElementById('stages');
    box.innerHTML = '';
    if (!lastStages) return;
    const showTrace = traceToggle.checked;

    lastStages.forEach((s, i) => {
        const div = document.createElement('div');
        const title = document.createElement('h4');
        title.textContent = `Stage ${i + 1}: ${s.cmd}`;
        const pre = document.createElement('pre');
        div.append(title, pre);

        const hasTrace = showTrace && Array.isArray(s.recs);
        if (hasTrace) {
            // drop the phantom trailing '' record (the "no output" artifact after the final newline)
            const shown = s.recs.length && s.recs[s.recs.length - 1].text === ''
                ? s.recs.slice(0, -1)
                : s.recs;
                
            shown.forEach(r => {
                const row = document.createElement('div');
                row.className = 'traceLine';

                const src = document.createElement('span');
                src.className = 'traceSrc';
                src.textContent = r.src.map(x => `${x.file}:${x.line}`).join(', ');

                const txt = document.createElement('span');
                txt.textContent = r.text;

                row.append(src, txt);
                pre.append(row);
            });
            if (s.err) {
                const errRow = document.createElement('div');
                errRow.className = 'traceLine';
                errRow.textContent = '[error] ' + s.err;
                pre.append(errRow);
            }
        } else {
            pre.textContent = s.out + (s.err ? '\n[error] ' + s.err : '');
        }

        if (showTrace && s.warn) {
            s.warn.forEach(w => {
                const warn = document.createElement('p');
                warn.className = 'traceWarn';
                warn.textContent = w;
                div.append(warn);
            });
        }
        box.append(div);
    });
}

// Trace toggle
traceToggle.addEventListener('change', () => {
    try { localStorage.setItem('showTrace', traceToggle.checked ? '1' : '0'); } catch (e) {}
    renderStages();
});

// Run pipeline
document.getElementById('pipelineForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const pipeline = document.getElementById('pipelineInput').value;

    try {
        const res = await fetch('/run', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-token': token
            },
            body: JSON.stringify({ pipeline })
        });

        // get response
        const data = await res.json();
        const box = document.getElementById('stages');

        box.innerHTML = '';
        lastStages = null;

        if (data.error) { box.textContent = data.error; return; }
        if (data.cwdError) {
            box.textContent = data.cwdError;
            return;
        }
        if (data.cwdPath) {
            box.textContent = 'Current working directory changed successfully';
            document.getElementById('cwd').textContent = 'Current working directory: ' + data.cwdPath;
            return;
        }

        lastStages = data.stages;
        // Save successful execution
        addToHistory(pipeline, data.stages);
        renderStages();
    } catch (err) {
        box.textContent = 'Unable to execute pipeline: ' + err.message;
    }
});

// fetch platform and enable/disable run button if linux/windows/other
fetch('/initial')
    .then(res => res.json())
    .then(data => {
        let text;
        if (data.platform === 'win32') {
            text = 'The current platform is Windows, PipeScope only works on Linux, WSL or MacOS. The run button has been disabled.';
        } else {
            document.getElementById('run').disabled = false;
            if (data.platform === 'linux') {
                text = 'Current platform: Linux or WSL';
            } else if (data.platform === 'darwin') {
                text = 'Current platform: MacOS or Darwin';
            } else {
                text = `The current platform is ${data.platform}, PipeScope has not been tested on this platform.`;
            }
        }
        document.getElementById('platform').textContent = text;
        document.getElementById('cwd').textContent = 'Current working directory: ' + data.workDir;
    })
    .catch(err => console.log(err));
// Theme toggle
const root = document.documentElement;
const themeBtn = document.getElementById('themeToggle');
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
 
function currentTheme() {
    return root.dataset.theme || (systemDark.matches ? 'dark' : 'light');
}
 
function updateThemeButton() {
    themeBtn.textContent = currentTheme() === 'dark' ? 'Switch to light' : 'Switch to dark';
}
 
themeBtn.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
    updateThemeButton();
});
 
updateThemeButton();

// Sidebar controls
const sidebar = document.getElementById('historySidebar');
const historyToggle = document.getElementById('historyToggle');

historyToggle.addEventListener('click', () => {
    sidebar.classList.add('open');
    historyToggle.style.display = 'none';
});

document.getElementById('closeHistory').addEventListener('click', () => {
    sidebar.classList.remove('open');
    historyToggle.style.display = '';
});

// Clear all history
document.getElementById('clearHistory').addEventListener('click', () => {
    if (!confirm('Delete all execution history?')) return;
    history = [];
    saveHistory();
    renderHistory();
});

// Initial history rendering
renderHistory();