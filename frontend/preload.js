const { contextBridge, ipcRenderer } = require('electron');

const API_BASE = 'http://localhost:8765';

// 暴露API给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
  // 联想搜索
  suggest: (query, limit = 10) =>
    fetch(`${API_BASE}/api/suggest?q=${encodeURIComponent(query)}&limit=${limit}`)
      .then(res => res.json()),

  // 关键词搜索
  searchByJob: (jobName) =>
    fetch(`${API_BASE}/api/search?job=${encodeURIComponent(jobName)}`)
      .then(res => res.json()),

  // 向量语义搜索
  searchByText: (text) =>
    fetch(`${API_BASE}/api/search-text?q=${encodeURIComponent(text)}`)
      .then(res => res.json()),

  // 混合搜索
  searchHybrid: (query) =>
    fetch(`${API_BASE}/api/search-hybrid?q=${encodeURIComponent(query)}`)
      .then(res => res.json()),

  // 统计
  getStats: () =>
    fetch(`${API_BASE}/api/stats`)
      .then(res => res.json()),

  // 窗口控制
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),

  // 主题背景色更新
  setThemeColor: (color) => ipcRenderer.send('set-theme-color', color)
});
