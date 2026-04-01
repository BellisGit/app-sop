"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SOP 中控端 - Electron 主进程
 */
const electron_1 = require("electron");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const http = __importStar(require("http"));
const child_process_1 = require("child_process");
const electron_log_1 = __importDefault(require("electron-log"));
// 日志
electron_log_1.default.transports.file.level = 'info';
electron_log_1.default.transports.console.level = 'info';
electron_log_1.default.info('[Control] 应用启动');
// 去掉原生菜单
electron_1.Menu.setApplicationMenu(null);
// 全局窗口
let mainWindow = null;
let backendProcess = null;
const DEFAULT_SERVER_URL = 'http://10.80.8.198:8765';
/**
 * 读取服务器地址配置（优先级：exe 旁的 config.json > 默认值）
 * 允许运维人员在不重新打包的情况下修改服务器地址
 */
function getServerURL() {
    // 已打包 exe 时，读取 exe 同目录的 config.json
    const configPath = electron_1.app.isPackaged
        ? path.join(path.dirname(electron_1.app.getPath('exe')), 'config.json')
        : path.join(__dirname, '..', '..', 'backend', 'config.json');
    if (fs.existsSync(configPath)) {
        try {
            const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
            const host = cfg.server?.host || cfg.server_host;
            const port = cfg.server?.port || cfg.server_port || 8765;
            if (host && host !== '0.0.0.0') {
                const url = `http://${host}:${port}`;
                electron_log_1.default.info('[Control] 使用配置文件服务器地址:', url);
                return url;
            }
        }
        catch (e) {
            const err = e;
            electron_log_1.default.warn('[Control] 读取 config.json 失败:', err.message);
        }
    }
    electron_log_1.default.info('[Control] 使用默认服务器地址:', DEFAULT_SERVER_URL);
    return DEFAULT_SERVER_URL;
}
function isLocalServerURL(serverURL) {
    try {
        const { hostname } = new URL(serverURL);
        return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    }
    catch {
        return false;
    }
}
// 启动后端服务
function startBackend(serverURL) {
    if (!isLocalServerURL(serverURL)) {
        electron_log_1.default.info('[Control] 远程后端模式，跳过启动本地后端:', serverURL);
        return;
    }
    const backendPath = path.join(process.resourcesPath, 'backend', 'sop_server.exe');
    if (!fs.existsSync(backendPath)) {
        electron_log_1.default.warn('[Control] 后端 exe 不存在，跳过启动:', backendPath);
        return;
    }
    backendProcess = (0, child_process_1.spawn)(backendPath, ['8765'], {
        stdio: 'pipe',
        detached: false,
        env: { ...process.env } // 继承环境变量（含 DASHSCOPE_API_KEY）
    });
    backendProcess.stdout?.on('data', (d) => process.stdout.write(d));
    backendProcess.stderr?.on('data', (d) => process.stderr.write(d));
    backendProcess.on('exit', (code) => electron_log_1.default.info('[Control] 后端进程退出:', code));
}
// 等待后端就绪
async function waitForBackend(serverURL, maxAttempts = 60) {
    const healthUrl = `${serverURL}/api/stats`;
    for (let i = 0; i < maxAttempts; i++) {
        try {
            await new Promise((resolve, reject) => {
                const req = http.get(healthUrl, (res) => {
                    if (res.statusCode === 200)
                        resolve();
                    else
                        reject(new Error(`status ${res.statusCode}`));
                });
                req.on('error', reject);
                req.setTimeout(1000, () => { req.destroy(); reject(new Error('timeout')); });
            });
            electron_log_1.default.info('[Control] 后端已就绪');
            return true;
        }
        catch {
            await new Promise(r => setTimeout(r, 1000));
        }
    }
    electron_log_1.default.warn('[Control] 后端未能在预期时间内就绪');
    return false;
}
function createWindow(serverURL) {
    mainWindow = new electron_1.BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1024,
        minHeight: 700,
        frame: false, // 无边框（自定义标题栏）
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
    electron_1.ipcMain.on('minimize-window', () => mainWindow?.minimize());
    electron_1.ipcMain.handle('maximize-window', async () => {
        if (mainWindow?.isMaximized()) {
            mainWindow.unmaximize();
        }
        else {
            mainWindow?.maximize();
        }
    });
    electron_1.ipcMain.on('close-window', () => mainWindow?.close());
    electron_1.ipcMain.handle('is-maximized', () => mainWindow?.isMaximized());
    electron_1.ipcMain.handle('get-stats', () => ({}));
    mainWindow.on('maximize', () => mainWindow?.webContents.send('maximize-change', true));
    mainWindow.on('unmaximize', () => mainWindow?.webContents.send('maximize-change', false));
    mainWindow.once('ready-to-show', () => {
        mainWindow?.show();
        mainWindow?.setTitle('SOP 中控端');
        electron_log_1.default.info('[Control] 窗口已显示');
    });
    // 加载 React 页面
    // 开发模式：npm start 的 SOP 前端在 localhost:3000
    // 打包模式：同目录 resources/webapp
    const isDev = !electron_1.app.isPackaged;
    const DEV_SERVER = 'http://localhost:3000';
    const API_URL = serverURL;
    if (isDev) {
        mainWindow.loadURL(`${DEV_SERVER}?mode=control&api_url=${encodeURIComponent(API_URL)}`);
    }
    else {
        const buildPath = path.join(process.resourcesPath, 'webapp');
        const indexPath = path.join(buildPath, 'index.html');
        if (fs.existsSync(indexPath)) {
            mainWindow.loadFile(indexPath, {
                query: { mode: 'control', api_url: API_URL }
            });
        }
        else {
            electron_log_1.default.error('[Control] 未找到 index.html:', indexPath);
        }
    }
    mainWindow.on('closed', () => { mainWindow = null; });
}
electron_1.app.whenReady().then(async () => {
    electron_log_1.default.info('[Control] Electron 就绪');
    const serverURL = getServerURL();
    // 启动后端（后台运行，不阻塞窗口显示）
    startBackend(serverURL);
    // 先创建窗口，后台等待后端
    createWindow(serverURL);
    // 后端就绪后通知前端
    void waitForBackend(serverURL);
    electron_1.app.on('activate', () => {
        if (electron_1.BrowserWindow.getAllWindows().length === 0)
            createWindow(serverURL);
    });
});
electron_1.app.on('window-all-closed', () => {
    if (backendProcess)
        backendProcess.kill();
    if (process.platform !== 'darwin')
        electron_1.app.quit();
});
electron_1.app.on('before-quit', () => {
    if (backendProcess)
        backendProcess.kill();
});
