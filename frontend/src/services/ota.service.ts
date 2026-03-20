/**
 * OTA 更新服务 - 展示端
 * 使用自定义 ApkInstaller 原生插件实现 APK 下载安装
 */
import { Capacitor } from '@capacitor/core';
import { downloadAndInstallApk } from './apkInstaller';

const UPDATE_CHECK_INTERVAL = 5 * 60 * 1000; // 每 5 分钟检查一次
const MIN_UPDATE_INTERVAL = 30 * 60 * 1000; // 同版本最小更新间隔（30分钟）

let updateCheckTimer: ReturnType<typeof setInterval> | null = null;
let lastCheckTime = 0;

/**
 * 获取当前应用版本
 */
function getCurrentVersion() {
  return (Capacitor as unknown as { appInfo?: { version?: string } }).appInfo?.version || '1.0.0';
}

/**
 * 检测更新（Capacitor Android 环境）
 * 调用后端 /api/update/check 接口
 */
export async function checkForUpdates(apiBaseUrl: string): Promise<OtaUpdate | null> {
  if (!Capacitor.isNativePlatform()) {
    return null; // Electron/Web 环境不做检查
  }

  try {
    const res = await fetch(`${apiBaseUrl}/api/update/check?app=display`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return null;
    const data = await res.json() as { hasUpdate?: boolean; version?: string; filename?: string; size?: number; note?: string; downloadUrl?: string };

    if (data.hasUpdate) {
      const currentVersion = getCurrentVersion();
      // 比较版本：简单字符串比较，假设格式为 "1.0.0"
      if (data.version && data.version !== currentVersion) {
        return {
          version: data.version,
          filename: data.filename,
          size: data.size,
          note: data.note || '',
          downloadUrl: `${apiBaseUrl}${data.downloadUrl}`,
        };
      }
    }
    return null;
  } catch (e) {
    console.warn('[OTA] 检查更新失败:', e);
    return null;
  }
}

/**
 * 下载并安装更新（使用自定义 ApkInstaller 插件）
 */
export async function downloadAndInstall(downloadUrl: string) {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await downloadAndInstallApk(downloadUrl);
  } catch (e) {
    console.error('[OTA] 更新安装失败:', e);
    throw e;
  }
}

/**
 * 启动定期更新检查（仅 Android）
 */
export function startUpdateChecker(apiBaseUrl: string, onUpdateAvailable: (update: OtaUpdate) => void): (() => void) | undefined {
  if (!Capacitor.isNativePlatform()) return undefined;

  const doCheck = async () => {
    const now = Date.now();
    if (now - lastCheckTime < MIN_UPDATE_INTERVAL) return;
    lastCheckTime = now;

    try {
      const update = await checkForUpdates(apiBaseUrl);
      if (update && onUpdateAvailable) {
        onUpdateAvailable(update);
      }
    } catch (e) {
      // 静默失败
    }
  };

  // 首次检查（延迟 10 秒，等网络稳定）
  setTimeout(doCheck, 10000);

  // 定时检查
  if (updateCheckTimer) clearInterval(updateCheckTimer);
  updateCheckTimer = setInterval(doCheck, UPDATE_CHECK_INTERVAL);
}

/**
 * 停止定期更新检查
 */
export function stopUpdateChecker() {
  if (updateCheckTimer) {
    clearInterval(updateCheckTimer);
    updateCheckTimer = null;
  }
}

/**
 * 格式化文件大小
 */
export function formatSize(bytes?: number) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
