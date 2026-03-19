/**
 * SOP 展示端 - Electron 主进程
 * 不启动本地后端，直接连接中控服务器
 */
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const log = require('electron-log');

log.transports.file.level = 'info';
log.transports.console.level = 'info';
log.info('[Display] 应用启动');

Menu.setApplicationMenu(null);

let mainWindow = null;

/**
 * 读取服务器地址配置（优先级：exe 旁的 config.json > 默认值）
 * 允许运维人员在不重新打包的情况下修改服务器地址
 */
function getServerURL() {
  // 已打包 exe 时，读取 exe 同目录的 config.json
  const configPath = app.isPackaged
    ? path.join(path.dirname(app.getPath('exe')), 'config.json')
    : path.join(__dirname, '..', '..', 'backend', 'config.json');

  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const host = cfg.server?.host || cfg.server_host;
      const port = cfg.server?.port || cfg.server_port || 8765;
      if (host && host !== '0.0.0.0') {
        const url = `http://${host}:${port}`;
        log.info('[Display] 使用配置文件服务器地址:', url);
        return url;
      }
    } catch (e) {
      log.warn('[Display] 读取 config.json 失败:', e.message);
    }
  }
  // 默认地址（可通过修改 config.json 覆盖）
  const defaultURL = 'http://10.80.8.199:8765';
  log.info('[Display] 使用默认服务器地址:', defaultURL);
  return defaultURL;
}

function createWindow() {
  const buildPath = path.join(process.resourcesPath, 'webapp');
  const serverURL = getServerURL();

  mainWindow = new BrowserWindow({
    width: 1920,
    height: 1080,
    frame: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: false,
    backgroundColor: '#0d1117',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    show: false,
  });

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
    log.info('[Display] 窗口已显示，服务器:', serverURL);
  });

  const indexPath = path.join(buildPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    // 通过 URL 参数把服务器地址注入到前端
    mainWindow.loadFile(indexPath, {
      query: { mode: 'display', api_url: serverURL }
    });
  } else {
    log.warn('[Display] 未找到 index.html，尝试开发服务器');
    mainWindow.loadURL(`http://localhost:3000?mode=display&api_url=${encodeURIComponent(serverURL)}`);
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  log.info('[Display] Electron 就绪（展示端不启动本地后端）');
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
