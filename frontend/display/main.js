/**
 * SOP 展示端 - Electron 主进程
 * 自动进入全屏展示模式
 */
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const log = require('electron-log');
const { spawn } = require('child_process');

log.transports.file.level = 'info';
log.transports.console.level = 'info';
log.info('[Display] 应用启动');

// 去掉原生菜单
Menu.setApplicationMenu(null);

let mainWindow = null;
let backendProcess = null;

function startBackend() {
  const backendPath = path.join(process.resourcesPath, 'backend', 'sop_server.exe');
  const fs = require('fs');
  if (!fs.existsSync(backendPath)) {
    log.warn('[Display] 后端 exe 不存在，跳过:', backendPath);
    return;
  }
  backendProcess = spawn(backendPath, ['8765'], {
    stdio: 'pipe',
    detached: false,
    env: { ...process.env }  // 继承环境变量（含 DASHSCOPE_API_KEY）
  });
  backendProcess.stdout.on('data', d => process.stdout.write(d));
  backendProcess.stderr.on('data', d => process.stderr.write(d));
  backendProcess.on('exit', code => log.info('[Display] 后端退出:', code));
}

async function waitForBackend(maxAttempts = 60) {
  const http = require('http');
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get('http://localhost:8765/api/stats', res => resolve(res));
        req.on('error', reject);
        req.setTimeout(1000, () => { req.destroy(); reject(new Error('timeout')); });
      });
      log.info('[Display] 后端已就绪');
      return true;
    } catch {
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  log.warn('[Display] 后端未就绪');
  return false;
}

function createWindow() {
  const buildPath = path.join(process.resourcesPath, 'webapp');

  mainWindow = new BrowserWindow({
    width: 1920,
    height: 1080,
    frame: false,          // 无边框（自定义标题栏）
    titleBarStyle: 'hidden',
    titleBarOverlay: false,
    backgroundColor: '#1e293b',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    show: false,
  });

  // IPC 标题栏控制
  ipcMain.on('minimize-window', () => mainWindow?.minimize());
  ipcMain.handle('maximize-window', () => {
    if (mainWindow?.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow?.maximize();
    }
  });
  ipcMain.on('close-window', () => mainWindow?.close());
  ipcMain.handle('is-maximized', () => mainWindow?.isMaximized());

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    // 启动后3秒进入全屏
    setTimeout(() => {
      mainWindow.setFullScreen(true);
    }, 3000);
    log.info('[Display] 窗口已显示');
  });

  const indexPath = path.join(buildPath, 'index.html');
  if (require('fs').existsSync(indexPath)) {
    mainWindow.loadFile(indexPath, { query: { mode: 'display' } });
  } else {
    log.warn('[Display] 未找到 index.html');
    mainWindow.loadURL('http://localhost:3000?mode=display');
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  log.info('[Display] Electron 就绪');
  startBackend();
  await waitForBackend();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (backendProcess) backendProcess.kill();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (backendProcess) backendProcess.kill();
});
