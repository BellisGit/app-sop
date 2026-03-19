/**
 * 中控端 - preload.js
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getStats: () => ipcRenderer.invoke('get-stats'),
  setThemeColor: (color) => ipcRenderer.send('set-theme-color', color),
  minimizeWindow: () => ipcRenderer.send('minimize-window'),
  maximizeWindow: () => ipcRenderer.invoke('maximize-window'),
  closeWindow: () => ipcRenderer.send('close-window'),
  isMaximized: () => ipcRenderer.invoke('is-maximized'),
  onMaximizeChange: (cb) => {
    ipcRenderer.on('maximize-change', (_, val) => cb(val));
    return () => ipcRenderer.removeAllListeners('maximize-change');
  },
  platform: process.platform,
});
