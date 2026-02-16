import './style.css'
import { WebContainer } from '@webcontainer/api';
import { files } from './files';

let webcontainerInstance;
let isReady = false;
let consoleContent = document.querySelector('#consoleContent');
let iframeEl;
let textareaEl;

const consoleLogs = [];
const maxLogs = 500;

window.addEventListener('load', async () => {
  initializeUI();

  setupConsoleInterception();

  textareaEl = document.querySelector('textarea');
  iframeEl = document.querySelector('iframe');

  textareaEl.value = files['index.js'].file.contents;
  textareaEl.addEventListener('input', (e) => {
    if (isReady) {
      writeIndexJS(e.currentTarget.value);
    }
  });

  addConsoleLog('system', 'WebContainers initialized');
  updateStatusBadge('loading');

  try {
    webcontainerInstance = await WebContainer.boot();
    addConsoleLog('system', 'WebContainer booted successfully');

    await webcontainerInstance.mount(files);
    addConsoleLog('system', 'Files mounted');

    const exitCode = await installDependencies();
    if (exitCode !== 0) {
      throw new Error('Installation failed');
    }

    isReady = true;
    updateStatusBadge('ready');
    addConsoleLog('system', 'Ready to run code');
    startDevServer();
  } catch (error) {
    addConsoleLog('error', `Initialization error: ${error.message}`);
    updateStatusBadge('error');
  }
});

async function installDependencies() {
  addConsoleLog('system', 'Installing npm dependencies...');
  const installProcess = await webcontainerInstance.spawn('npm', ['install']);
  installProcess.output.pipeTo(new WritableStream({
    write(data) {
      addConsoleLog('npm', data);
    }
  }))
  return installProcess.exit;
}

async function startDevServer() {
  await webcontainerInstance.spawn('npm', ['run', 'start']);

  webcontainerInstance.on('server-ready', (port, url) => {
    addConsoleLog('system', `Server ready at ${url}`);
    iframeEl.src = url;
  });
}

async function writeIndexJS(content) {
  await webcontainerInstance.fs.writeFile('/index.js', content);
}

function initializeUI() {
  document.querySelector('#app').innerHTML = `
    <div class="content-wrapper">
      <div class="editor-preview-section">
        <div id="editorContainer">
          <div class="panel-header">
            Editor
            <div class="panel-tools">
              <button class="tool-btn" id="clearBtn">Clear</button>
              <button class="tool-btn" id="copyBtn">Copy</button>
              <span class="status-badge" id="statusBadge">Initializing...</span>
            </div>
          </div>
          <textarea placeholder="Write your Node.js code here..."></textarea>
        </div>
        <div id="previewContainer">
          <div class="panel-header">
            Preview
            <div class="panel-tools">
              <button class="tool-btn" id="refreshBtn">Refresh</button>
            </div>
          </div>
          <iframe src="loading.html"></iframe>
        </div>
      </div>
      <div id="consolePanel" class="console-panel">
        <div class="console-header">
          <span class="console-title">Console Output</span>
          <div class="console-tools">
            <button id="consoleClear" class="console-btn" title="Clear console">Clear</button>
            <button id="consoleMinimize" class="console-btn" title="Toggle console">−</button>
          </div>
        </div>
        <div id="consoleContent" class="console-content"></div>
      </div>
    </div>
  `

  consoleContent = document.querySelector('#consoleContent');
  attachEventListeners();
}

function attachEventListeners() {
  const clearBtn = document.querySelector('#clearBtn');
  const copyBtn = document.querySelector('#copyBtn');
  const refreshBtn = document.querySelector('#refreshBtn');
  const consoleClearBtn = document.querySelector('#consoleClear');
  const consoleMinimizeBtn = document.querySelector('#consoleMinimize');
  const consolePanel = document.querySelector('#consolePanel');

  clearBtn?.addEventListener('click', () => {
    if (confirm('Clear all code?')) {
      textareaEl.value = '';
      writeIndexJS('');
      addConsoleLog('system', 'Code cleared');
    }
  });

  copyBtn?.addEventListener('click', () => {
    textareaEl.select();
    document.execCommand('copy');
    showToast('Code copied to clipboard!');
  });

  refreshBtn?.addEventListener('click', () => {
    iframeEl.src = iframeEl.src;
    addConsoleLog('system', 'Preview refreshed');
    showToast('Preview refreshed!');
  });

  consoleClearBtn?.addEventListener('click', () => {
    consoleLogs.length = 0;
    consoleContent.innerHTML = '';
    addConsoleLog('system', 'Console cleared');
  });

  consoleMinimizeBtn?.addEventListener('click', () => {
    consolePanel.classList.toggle('minimized');
    consoleMinimizeBtn.textContent = consolePanel.classList.contains('minimized') ? '+' : '−';
  });
}

function setupConsoleInterception() {
  const originalLog = console.log;
  const originalError = console.error;
  const originalWarn = console.warn;
  const originalInfo = console.info;

  console.log = function(...args) {
    originalLog.apply(console, args);
    addConsoleLog('log', args.map(arg => formatValue(arg)).join(' '));
  };

  console.error = function(...args) {
    originalError.apply(console, args);
    addConsoleLog('error', args.map(arg => formatValue(arg)).join(' '));
  };

  console.warn = function(...args) {
    originalWarn.apply(console, args);
    addConsoleLog('warn', args.map(arg => formatValue(arg)).join(' '));
  };

  console.info = function(...args) {
    originalInfo.apply(console, args);
    addConsoleLog('info', args.map(arg => formatValue(arg)).join(' '));
  };
}

function formatValue(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function addConsoleLog(type, message) {
  if (!consoleContent) return;

  const typeLabels = {
    'log': 'log',
    'error': 'error',
    'warn': 'warn',
    'info': 'info',
    'npm': 'npm',
    'system': 'system'
  };

  const logEntry = {
    type,
    message: String(message),
    time: new Date().toLocaleTimeString()
  };

  consoleLogs.push(logEntry);
  if (consoleLogs.length > maxLogs) {
    consoleLogs.shift();
  }

  const lineDiv = document.createElement('div');
  lineDiv.className = `console-line ${type}`;
  lineDiv.innerHTML = `
    <span class="console-line-type">[${typeLabels[type] || type}]</span>
    <span class="console-line-content">${escapeHtml(logEntry.message)}</span>
  `;

  consoleContent.appendChild(lineDiv);
  consoleContent.scrollTop = consoleContent.scrollHeight;
}

function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}

function updateStatusBadge(status) {
  const badge = document.querySelector('#statusBadge');
  if (!badge) return;

  badge.classList.remove('loading', 'ready', 'error');

  const statusMap = {
    loading: { text: 'Loading...', class: 'loading' },
    ready: { text: 'Ready', class: 'ready' },
    error: { text: 'Error', class: 'error' }
  };

  const statusInfo = statusMap[status] || statusMap.loading;
  badge.textContent = statusInfo.text;
  badge.classList.add(statusInfo.class);
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed;
    bottom: 2rem;
    right: 2rem;
    background: #10b981;
    color: white;
    padding: 1rem 1.5rem;
    border-radius: 0.5rem;
    font-weight: 500;
    font-size: 0.875rem;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
    animation: slideIn 0.3s ease-in-out;
    z-index: 1000;
  `;
  toast.textContent = message;

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideOut 0.3s ease-in-out';
    setTimeout(() => toast.remove(), 300);
  }, 2000);
}

const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from {
      opacity: 0;
      transform: translateX(100%);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }
  @keyframes slideOut {
    from {
      opacity: 1;
      transform: translateX(0);
    }
    to {
      opacity: 0;
      transform: translateX(100%);
    }
  }
`;
document.head.appendChild(style);