/**
 * API 客户端 - 统一的 HTTP 请求层
 * 支持 JWT 自动附加、错误处理、平台检测
 */

const isElectron = () => {
  return typeof window !== 'undefined' && window.electronAPI !== undefined;
};

const DEFAULT_API_URL = 'http://10.80.8.199:8765';

const getBaseURL = () => {
  if (typeof window === 'undefined') return DEFAULT_API_URL;

  // 1. 优先：URL 参数（由 Electron main.js 通过 loadFile query 注入，最权威）
  const urlParams = new URLSearchParams(window.location.search);
  const urlParam = urlParams.get('api_url');
  if (urlParam) return urlParam;

  // 2. 其次：localStorage（用户手动配置或测试用）
  const stored = localStorage.getItem('api_url');
  if (stored) return stored;

  // 3. 默认地址（中控机固定 IP）
  return DEFAULT_API_URL;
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
  async registerDevice(uuid, displayName, deviceInfo = {}, oldUuid = null) {
    return this.post('/api/devices/register', {
      uuid,
      display_name: displayName,
      device_info: deviceInfo,
      // APK 升级时传入旧随机 UUID，后端自动合并重复记录
      ...(oldUuid ? { old_uuid: oldUuid } : {}),
    });
  }

  async getDevices(options = {}) {
    // options.group: 按分组筛选，为空则返回全部分组
    // options.includeOffline: 包含离线设备
    const params = new URLSearchParams();
    if (options.group) params.set('group', options.group);
    if (options.includeOffline) params.set('include_offline', '1');
    const qs = params.toString();
    return this.get(`/api/devices${qs ? '?' + qs : ''}`);
  }

  async getDeviceGroups() {
    return this.get('/api/devices/groups');
  }

  async updateDevice(deviceId, data) {
    return this.put(`/api/devices/${deviceId}`, data);
  }

  async deleteDevice(deviceId) {
    return this.del(`/api/devices/${deviceId}`);
  }

  // 迁移设备UUID（旧UUID -> 新原生ID）
  async migrateDeviceUuid(oldUuid, newUuid) {
    return this.post('/api/devices/migrate-uuid', { old_uuid: oldUuid, new_uuid: newUuid });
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
