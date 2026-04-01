/**
 * SOP 中控端 - Electron 主进程
 */
import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import log from 'electron-log';

// 日志
log.transports.file.level = 'info';
log.transports.console.level = 'info';
log.info('[Control] 应用启动');

// 去掉原生菜单
Menu.setApplicationMenu(null);

// 全局窗口
let mainWindow: BrowserWindow | null = null;
const DEFAULT_SERVER_URL = 'http://10.80.8.198:8765';

/**
 * 读取服务器地址配置（优先级：exe 旁的 config.json > 默认值）
 * 允许运维人员在不重新打包的情况下修改服务器地址
 */
function getServerURL(): string {
  // 已打包 exe 时，读取 exe 同目录的 config.json
  const configPath = app.isPackaged
    ? path.join(path.dirname(app.getPath('exe')), 'config.json')
    : DEFAULT_SERVER_URL;

  if (configPath !== DEFAULT_SERVER_URL && fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
        server?: { host?: string; port?: number };
        server_host?: string;
        server_port?: number;
      };
      const host = cfg.server?.host || cfg.server_host;
      const port = cfg.server?.port || cfg.server_port || 8765;
      if (host && host !== '0.0.0.0') {
        const url = `http://${host}:${port}`;
        log.info('[Control] 使用配置文件服务器地址:', url);
        return url;
      }
    } catch (e) {
      const err = e as Error;
      log.warn('[Control] 读取 config.json 失败:', err.message);
    }
  }
  log.info('[Control] 使用默认服务器地址:', DEFAULT_SERVER_URL);
  return DEFAULT_SERVER_URL;
}

function createWindow(serverURL: string): void {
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
    mainWindow?.show();
    mainWindow?.setTitle('SOP 中控端');
    log.info('[Control] 窗口已显示');
  });

  // 加载 React 页面
  // 开发模式：npm start 的 SOP 前端在 localhost:3000
  // 打包模式：同目录 resources/webapp
  const isDev = !app.isPackaged;
  const DEV_SERVER = 'http://localhost:3000';
  const API_URL = serverURL;

  if (isDev) {
    mainWindow.loadURL(`${DEV_SERVER}?mode=control&api_url=${encodeURIComponent(API_URL)}`);
  } else {
    // 使用 file:// URL 使 /assets/ 等绝对路径正确解析
    const buildPath = path.join(process.resourcesPath!, 'webapp').replace(/\\/g, '/');
    mainWindow.loadURL(`file://${buildPath}/index.html?mode=control&api_url=${encodeURIComponent(API_URL)}`);
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  log.info('[Control] Electron 就绪');
  const serverURL = getServerURL();
  createWindow(serverURL);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(serverURL);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
