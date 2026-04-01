/**
 * API配置 - 支持Electron和Capacitor双平台
 */

// 检测运行环境
const isElectron = typeof window !== 'undefined' && !!window.electronAPI;
const isCapacitor = typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();

// API基础URL配置
const API_CONFIG = {
  // Electron 模式：默认连接工厂固定后端，也可由 URL 参数覆盖
  electron: {
    baseURL: 'http://10.80.8.198:8765',
    timeout: 30000
  },
  // Capacitor 模式：默认连接工厂固定后端，也可由原生配置覆盖
  capacitor: {
    // 可从环境变量或配置文件读取
    baseURL: (window as unknown as { CAPACITOR_API_URL?: string }).CAPACITOR_API_URL || 'http://10.80.8.198:8765',
    timeout: 30000
  }
};

// 获取当前环境的配置
function getConfig() {
  if (isElectron) {
    return API_CONFIG.electron;
  }
  return API_CONFIG.capacitor;
}

// 导出环境检测和配置
export { isElectron, isCapacitor, getConfig };
export default getConfig();
