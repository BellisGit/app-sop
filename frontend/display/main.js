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
 * SOP 展示端 - Electron 主进程
 * 不启动本地后端，直接连接中控服务器
 */
const electron_1 = require("electron");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const electron_log_1 = __importDefault(require("electron-log"));
electron_log_1.default.transports.file.level = 'info';
electron_log_1.default.transports.console.level = 'info';
electron_log_1.default.info('[Display] 应用启动');
electron_1.Menu.setApplicationMenu(null);
let mainWindow = null;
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
                electron_log_1.default.info('[Display] 使用配置文件服务器地址:', url);
                return url;
            }
        }
        catch (e) {
            const err = e;
            electron_log_1.default.warn('[Display] 读取 config.json 失败:', err.message);
        }
    }
    // 默认地址（可通过修改 config.json 覆盖）
    const defaultURL = 'http://10.80.8.199:8765';
    electron_log_1.default.info('[Display] 使用默认服务器地址:', defaultURL);
    return defaultURL;
}
function createWindow() {
    const buildPath = path.join(process.resourcesPath, 'webapp');
    const serverURL = getServerURL();
    mainWindow = new electron_1.BrowserWindow({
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
    electron_1.ipcMain.on('minimize-window', () => mainWindow?.minimize());
    electron_1.ipcMain.handle('maximize-window', () => {
        if (mainWindow?.isMaximized()) {
            mainWindow.unmaximize();
        }
        else {
            mainWindow?.maximize();
        }
    });
    electron_1.ipcMain.on('close-window', () => {
        electron_log_1.default.info('[Display] 关闭窗口');
        if (mainWindow) {
            mainWindow.setFullScreen(false);
            mainWindow.close();
        }
        electron_1.app.quit();
    });
    electron_1.ipcMain.handle('is-maximized', () => mainWindow?.isMaximized());
    mainWindow.once('ready-to-show', () => {
        mainWindow?.show();
        // 启动后3秒进入全屏
        setTimeout(() => {
            mainWindow?.setFullScreen(true);
        }, 3000);
        electron_log_1.default.info('[Display] 窗口已显示，服务器:', serverURL);
    });
    const indexPath = path.join(buildPath, 'index.html');
    if (fs.existsSync(indexPath)) {
        // 通过 URL 参数把服务器地址注入到前端
        mainWindow.loadFile(indexPath, {
            query: { mode: 'display', api_url: serverURL }
        });
    }
    else {
        electron_log_1.default.warn('[Display] 未找到 index.html，尝试开发服务器');
        mainWindow.loadURL(`http://localhost:3000?mode=display&api_url=${encodeURIComponent(serverURL)}`);
    }
    mainWindow.on('closed', () => { mainWindow = null; });
}
electron_1.app.whenReady().then(() => {
    electron_log_1.default.info('[Display] Electron 就绪（展示端不启动本地后端）');
    createWindow();
    electron_1.app.on('activate', () => {
        if (electron_1.BrowserWindow.getAllWindows().length === 0)
            createWindow();
    });
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin')
        electron_1.app.quit();
});
