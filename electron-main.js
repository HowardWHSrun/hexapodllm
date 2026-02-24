const { app, BrowserWindow } = require('electron');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 3001;
const ROOT = path.join(__dirname);
let backendProcess = null;

function startBackend() {
  return new Promise((resolve, reject) => {
    const serverPath = path.join(ROOT, 'backend', 'server.js');
    backendProcess = spawn('node', [serverPath], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    backendProcess.on('error', (err) => reject(err));
    const deadline = Date.now() + 15000;
    function check() {
      if (Date.now() > deadline) {
        if (backendProcess) backendProcess.kill();
        return reject(new Error('Backend failed to start in time'));
      }
      const req = http.request({ hostname: '127.0.0.1', port: PORT, path: '/api/health', method: 'GET' }, () => resolve());
      req.on('error', () => setTimeout(check, 300));
      req.end();
    }
    setTimeout(check, 800);
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 800,
    height: 700,
    title: 'Hexapod LLM',
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  });
  win.loadURL(`http://127.0.0.1:${PORT}`);
  win.on('closed', () => { app.quit(); });
}

app.whenReady().then(() => {
  startBackend()
    .then(createWindow)
    .catch((err) => {
      console.error(err);
      app.quit(1);
    });
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  if (backendProcess) backendProcess.kill();
});
