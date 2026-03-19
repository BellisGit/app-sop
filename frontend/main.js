const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const log = require('electron-log');

// 配置日志
log.transports.file.level = 'info';
log.transports.file.maxSize = 5 * 1024 * 1024;

// 替换console
Object.assign(console, log.functions);

log.info('应用启动...');

let mainWindow;
let pythonProcess;

// 检测开发模式
const isDev = !app.isPackaged;

// 去除默认菜单栏
Menu.setApplicationMenu(null);

// 窗口控制 IPC
ipcMain.on('window-minimize', () => {
  mainWindow?.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});

ipcMain.on('window-close', () => {
  mainWindow?.close();
});

ipcMain.handle('window-is-maximized', () => {
  return mainWindow?.isMaximized() || false;
});

// 主题背景色更新
ipcMain.on('set-theme-color', (event, color) => {
  if (mainWindow) {
    mainWindow.setBackgroundColor(color);
  }
});

function createWindow() {
  log.info('创建主窗口...');

  // 设置应用图标（打包后 assets 与 main.js 同级，使用相对路径即可）
  const iconPath = path.join(__dirname, 'assets', 'logo-256X256.png');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    icon: iconPath,
    frame: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: false  // 允许加载本地文件(file://)用于图片显示
    },
    backgroundColor: '#f5f5f5',
    show: false
  });

  // 加载应用
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    // 生产模式才打开 DevTools
    // mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, 'build', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    log.info('窗口已显示');
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// 启动Python后端
function startPythonBackend() {
  const { spawn } = require('child_process');

  if (isDev) {
    // 开发模式：直接运行Python脚本
    const pythonPath = 'python';
    const apiScript = path.join(__dirname, '..', 'backend', 'api_server.py');

    pythonProcess = spawn(pythonPath, [apiScript], {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true
    });
  } else {
    // 生产模式：运行打包后的exe
    const exePath = path.join(process.resourcesPath, 'backend', 'sop_backend.exe');

    log.info('启动后端: ' + exePath);

    pythonProcess = spawn(exePath, [], {
      stdio: ['pipe', 'pipe', 'pipe']
    });
  }

  pythonProcess.stdout.on('data', (data) => {
    log.info('Python: ' + data.toString());
  });

  pythonProcess.stderr.on('data', (data) => {
    log.error('Python Error: ' + data.toString());
  });

  pythonProcess.on('close', (code) => {
    log.info('Python进程退出，代码: ' + code);
  });

  pythonProcess.on('error', (err) => {
    log.error('Python进程启动失败: ' + err.message);
  });
}

// 等待Python服务就绪
function waitForPython() {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const maxAttempts = 30;

    const check = () => {
      attempts++;
      const http = require('http');

      const req = http.get('http://localhost:8765/api/stats', (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const stats = JSON.parse(data);
            log.info('Python后端就绪，统计: ', stats);
            resolve();
          } catch (e) {
            reject(e);
          }
        });
      });

      req.on('error', () => {
        if (attempts < maxAttempts) {
          setTimeout(check, 1000);
        } else {
          reject(new Error('Python后端启动超时'));
        }
      });
    };

    setTimeout(check, 2000);
  });
}

app.whenReady().then(async () => {
  log.info('应用准备就绪');

  startPythonBackend();

  try {
    await waitForPython();
    log.info('后端服务就绪');
  } catch (e) {
    log.error('后端启动失败:', e);
    dialog.showErrorBox('启动失败', '无法启动后端服务: ' + e.message);
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (pythonProcess) {
      pythonProcess.kill();
    }
    app.quit();
  }
});

app.on('before-quit', () => {
  if (pythonProcess) {
    pythonProcess.kill();
  }
});
