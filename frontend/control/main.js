/**
 * SOP 中控端 - Electron 主进程
 */
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const log = require('electron-log');
const { spawn } = require('child_process');

// 日志
log.transports.file.level = 'info';
log.transports.console.level = 'info';
log.info('[Control] 应用启动');

// 去掉原生菜单
Menu.setApplicationMenu(null);

// 全局窗口
let mainWindow = null;
let backendProcess = null;

// 启动后端服务
function startBackend() {
  const backendPath = path.join(process.resourcesPath, 'backend', 'sop_server.exe');
  const fs = require('fs');
  if (!fs.existsSync(backendPath)) {
    log.warn('[Control] 后端 exe 不存在，跳过启动:', backendPath);
    return;
  }

  backendProcess = spawn(backendPath, ['8765'], {
    stdio: 'pipe',
    detached: false,
    env: { ...process.env }  // 继承环境变量（含 DASHSCOPE_API_KEY）
  });

  backendProcess.stdout.on('data', d => process.stdout.write(d));
  backendProcess.stderr.on('data', d => process.stderr.write(d));
  backendProcess.on('exit', code => log.info('[Control] 后端进程退出:', code));
}

// 等待后端就绪
async function waitForBackend(maxAttempts = 60) {
  const http = require('http');
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get('http://localhost:8765/api/stats', res => resolve(res));
        req.on('error', reject);
        req.setTimeout(1000, () => { req.destroy(); reject(new Error('timeout')); });
      });
      log.info('[Control] 后端已就绪');
      return true;
    } catch {
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  log.warn('[Control] 后端未能在预期时间内就绪');
  return false;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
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
  ipcMain.handle('maximize-window', async () => {
    if (mainWindow?.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow?.maximize();
    }
  });
  ipcMain.on('close-window', () => mainWindow?.close());
  ipcMain.handle('is-maximized', () => mainWindow?.isMaximized());
  ipcMain.handle('get-stats', () => ({}));
  mainWindow.on('maximize', () => mainWindow?.webContents.send('maximize-change', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('maximize-change', false));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    log.info('[Control] 窗口已显示');
  });

  // 加载 React 页面
  // 开发模式：npm start 的 SOP 前端在 localhost:3500
  // 打包模式：同目录 resources/webapp
  const isDev = !app.isPackaged;
  const DEV_SERVER = 'http://localhost:3500';
  const API_URL = 'http://10.80.8.199:8765';

  if (isDev) {
    mainWindow.loadURL(`${DEV_SERVER}?mode=control&api_url=${encodeURIComponent(API_URL)}`);
  } else {
    const buildPath = path.join(process.resourcesPath, 'webapp');
    const indexPath = path.join(buildPath, 'index.html');
    if (require('fs').existsSync(indexPath)) {
      mainWindow.loadFile(indexPath, {
        query: { mode: 'control', api_url: 'http://localhost:8765' }
      });
    } else {
      log.error('[Control] 未找到 index.html:', indexPath);
    }
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  log.info('[Control] Electron 就绪');

  // 启动后端
  startBackend();
  await waitForBackend();

  // 创建窗口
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
