/**
 * SOP 中控端 - Electron 主进程
 */
import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as http from 'http';
import { spawn, ChildProcess } from 'child_process';
import log from 'electron-log';

// 日志
log.transports.file.level = 'info';
log.transports.console.level = 'info';
log.info('[Control] 应用启动');

// 去掉原生菜单
Menu.setApplicationMenu(null);

// 全局窗口
let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
const DEFAULT_SERVER_URL = 'http://10.80.8.198:8765';

/**
 * 读取服务器地址配置（优先级：exe 旁的 config.json > 默认值）
 * 允许运维人员在不重新打包的情况下修改服务器地址
 */
function getServerURL(): string {
  // 已打包 exe 时，读取 exe 同目录的 config.json
  const configPath = app.isPackaged
    ? path.join(path.dirname(app.getPath('exe')), 'config.json')
    : path.join(__dirname, '..', '..', 'backend', 'config.json');

  if (fs.existsSync(configPath)) {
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

function isLocalServerURL(serverURL: string): boolean {
  try {
    const { hostname } = new URL(serverURL);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

// 启动后端服务
function startBackend(serverURL: string): void {
  if (!isLocalServerURL(serverURL)) {
    log.info('[Control] 远程后端模式，跳过启动本地后端:', serverURL);
    return;
  }

  const backendPath = path.join(process.resourcesPath!, 'backend', 'sop_server.exe');
  if (!fs.existsSync(backendPath)) {
    log.warn('[Control] 后端 exe 不存在，跳过启动:', backendPath);
    return;
  }

  backendProcess = spawn(backendPath, ['8765'], {
    stdio: 'pipe',
    detached: false,
    env: { ...process.env }  // 继承环境变量（含 DASHSCOPE_API_KEY）
  });

  backendProcess.stdout?.on('data', (d: Buffer) => process.stdout.write(d));
  backendProcess.stderr?.on('data', (d: Buffer) => process.stderr.write(d));
  backendProcess.on('exit', (code: number | null) => log.info('[Control] 后端进程退出:', code));
}

// 等待后端就绪
async function waitForBackend(serverURL: string, maxAttempts = 60): Promise<boolean> {
  const healthUrl = `${serverURL}/api/stats`;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const req = http.get(healthUrl, (res) => {
          if (res.statusCode === 200) resolve();
          else reject(new Error(`status ${res.statusCode}`));
        });
        req.on('error', reject);
        req.setTimeout(1000, () => { req.destroy(); reject(new Error('timeout')); });
      });
      log.info('[Control] 后端已就绪');
      return true;
    } catch {
      await new Promise<void>(r => setTimeout(r, 1000));
    }
  }
  log.warn('[Control] 后端未能在预期时间内就绪');
  return false;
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
    const buildPath = path.join(process.resourcesPath!, 'webapp');
    const indexPath = path.join(buildPath, 'index.html');
    if (fs.existsSync(indexPath)) {
      mainWindow.loadFile(indexPath, {
        query: { mode: 'control', api_url: API_URL }
      });
    } else {
      log.error('[Control] 未找到 index.html:', indexPath);
    }
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  log.info('[Control] Electron 就绪');
  const serverURL = getServerURL();

  // 启动后端（后台运行，不阻塞窗口显示）
  startBackend(serverURL);
  // 先创建窗口，后台等待后端
  createWindow(serverURL);
  // 后端就绪后通知前端
  void waitForBackend(serverURL);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(serverURL);
  });
});

app.on('window-all-closed', () => {
  if (backendProcess) backendProcess.kill();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (backendProcess) backendProcess.kill();
});
