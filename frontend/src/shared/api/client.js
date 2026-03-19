/**
 * API 客户端 - 统一的 HTTP 请求层
 * 支持 JWT 自动附加、错误处理、平台检测
 */

const isElectron = () => {
  return typeof window !== 'undefined' && window.electronAPI !== undefined;
};

const getBaseURL = () => {
  // Electron 模式：访问同端口的 Flask API（Electron 主进程启动了后端服务）
  if (isElectron()) {
    return 'http://10.80.8.199:8765';
  }
  // Capacitor/Web 模式
  if (typeof window !== 'undefined' && window.CAPACITOR !== undefined) {
    // 从 localStorage 或 Capacitor 配置获取 API 地址
    return localStorage.getItem('api_url') || 'http://10.80.8.199:8765';
  }
  return 'http://10.80.8.199:8765';
};

// 创建 axios 实例（兼容无 axios 的环境，使用 fetch）
class APIClient {
  constructor() {
    this.baseURL = getBaseURL();
    this.timeout = 15000;
  }

  _getHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem('sop_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async _request(method, endpoint, data = null) {
    const url = `${this.baseURL}${endpoint}`;
    const options = {
      method,
      headers: this._getHeaders(),
      signal: AbortSignal.timeout(this.timeout),
    };
    if (data && method !== 'GET') {
      options.body = JSON.stringify(data);
    }

    try {
      const response = await fetch(url, options);
      const text = await response.text();
      let json;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { raw: text };
      }
      if (!response.ok) {
        throw new Error(json?.error || `HTTP ${response.status}: ${response.statusText}`);
      }
      return json;
    } catch (error) {
      console.error(`[API] ${method} ${endpoint} 失败:`, error);
      throw error;
    }
  }

  get(endpoint) { return this._request('GET', endpoint); }
  post(endpoint, data) { return this._request('POST', endpoint, data); }
  put(endpoint, data) { return this._request('PUT', endpoint, data); }
  del(endpoint) { return this._request('DELETE', endpoint); }

  // ========== 认证 ==========
  async login(username, password) {
    return this.post('/api/auth/login', { username, password });
  }

  async getMe() {
    return this.get('/api/auth/me');
  }

  async changePassword(oldPassword, newPassword) {
    return this.post('/api/auth/change-password', { old_password: oldPassword, new_password: newPassword });
  }

  // ========== 设备 ==========
  async registerDevice(uuid, displayName, deviceInfo = {}) {
    return this.post('/api/devices/register', { uuid, display_name: displayName, device_info: deviceInfo });
  }

  async getDevices() {
    return this.get('/api/devices');
  }

  async updateDevice(deviceId, data) {
    return this.put(`/api/devices/${deviceId}`, data);
  }

  async deleteDevice(deviceId) {
    return this.del(`/api/devices/${deviceId}`);
  }

  async getOnlineDevices() {
    return this.get('/api/devices/online');
  }

  // ========== 命令 ==========
  async sendCommand(deviceUuid, commandType, payload) {
    return this.post('/api/command/send', { device_uuid: deviceUuid, type: commandType, payload });
  }

  async broadcastCommand(commandType, payload) {
    return this.post('/api/command/send-all', { type: commandType, payload });
  }

  async getCommandHistory(deviceId = null, limit = 100) {
    const params = new URLSearchParams({ limit });
    if (deviceId) params.set('device_id', deviceId);
    return this.get(`/api/command/history?${params}`);
  }

  async getCommandStats() {
    return this.get('/api/command/stats');
  }

  // ========== 检索 ==========
  async getStats() {
    return this.get('/api/stats');
  }

  async suggest(keyword, limit = 10) {
    return this.get(`/api/suggest?q=${encodeURIComponent(keyword)}&limit=${limit}`);
  }

  async search(jobName, topK = 20) {
    return this.get(`/api/search?job=${encodeURIComponent(jobName)}&top_k=${topK}`);
  }

  async searchSemantic(q, topK = 10) {
    return this.get(`/api/semantic?q=${encodeURIComponent(q)}&top_k=${topK}`);
  }

  async searchHybrid(q, topK = 10) {
    return this.get(`/api/search/full?q=${encodeURIComponent(q)}&top_k=${topK}`);
  }

  async getImagesByJob(jobName) {
    return this.get(`/api/images/by-job?job=${encodeURIComponent(jobName)}`);
  }

  // ========== SSE 命令订阅 ==========
  createCommandSource(uuid, callbacks = {}) {
    const url = `${this.baseURL}/api/command/subscribe?uuid=${encodeURIComponent(uuid)}`;
    let es = null;
    let reconnectTimer = null;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      es = new EventSource(url);

      es.addEventListener('connected', (e) => {
        console.log('[SSE] 已连接', uuid);
        callbacks.onConnect?.(JSON.parse(e.data));
      });

      es.addEventListener('command', (e) => {
        try {
          const data = JSON.parse(e.data);
          callbacks.onCommand?.(data);
        } catch (err) {
          console.error('[SSE] 解析命令失败', err);
        }
      });

      es.addEventListener('heartbeat', () => {
        callbacks.onHeartbeat?.();
      });

      es.onerror = (err) => {
        console.error('[SSE] 连接错误', err);
        es.close();
        // 5秒后重连
        if (!stopped) {
          reconnectTimer = setTimeout(connect, 5000);
        }
      };
    };

    connect();

    return {
      stop() {
        stopped = true;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (es) es.close();
      }
    };
  }

  // ========== 工具 ==========
  getImageUrl(imagePath) {
    if (!imagePath) return '';
    const filename = imagePath.split(/[/\\]/).pop();
    return `${this.baseURL}/api/image/${encodeURIComponent(filename)}`;
  }

  // ========== OTA 更新 ==========
  async checkUpdate() {
    return this.get('/api/update/check');
  }

  getApkDownloadUrl(filename) {
    return `${this.baseURL}/api/update/download/${encodeURIComponent(filename)}`;
  }
}

const apiClient = new APIClient();
export default apiClient;
export { isElectron };
