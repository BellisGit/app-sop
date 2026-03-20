/**
 * 展示端 Context - 管理设备UUID、当前显示内容
 */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import apiClient from '../api/client';
import { startUpdateChecker } from '../../services/ota.service';

// 生成或读取设备 UUID
function getDeviceUUID() {
  // Android: 优先使用 ANDROID_ID（原生稳定标识，不随清数据丢失）
  // iOS/其他: 使用 localStorage 兜底
  let uuid = localStorage.getItem('sop_device_uuid');
  if (!uuid) {
    uuid = 'device-' + Math.random().toString(36).substr(2, 9) + '-' + Date.now().toString(36);
    localStorage.setItem('sop_device_uuid', uuid);
  }
  return uuid;
}

// 获取原生设备标识（Android ANDROID_ID / iOS identifierForVendor）
async function getNativeDeviceId() {
  try {
    // Device.getId() 返回各平台稳定设备 ID
    // Android: Settings.Secure.ANDROID_ID（64位十六进制，重装不变）
    // iOS: identifierForVendor（重装会变）
    const { Device } = await import('@capacitor/device');
    const deviceId = await Device.getId();
    return deviceId.identifier || null;
  } catch (err) {
    console.warn('[Display] 获取原生设备ID失败，使用备用方案:', err.message);
    return null;
  }
}

const DisplayContext = createContext(null);

export function DisplayProvider({ children }) {
  // 初始值从 localStorage 读取（同步），随后会被原生 ID 替换
  const [uuid, setUuid] = useState(getDeviceUUID);
  const [device, setDevice] = useState(null);
  const [connected, setConnected] = useState(false);
  const [currentImage, setCurrentImage] = useState(null);
  const [currentJob, setCurrentJob] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [pendingUpdate, setPendingUpdate] = useState(null);

  // 用 ref 存储 commandSource，避免 stale closure 问题
  const commandSourceRef = useRef(null);

  // 注册设备到服务器，失败时自动重试
  const register = useCallback(async (deviceUuid, oldUuid = null, retries = 5, delay = 2000) => {
    const info = {
      userAgent: navigator.userAgent,
      screen: `${window.screen.width}x${window.screen.height}`,
      platform: navigator.platform,
    };
    for (let i = 0; i < retries; i++) {
      try {
        const d = await apiClient.registerDevice(deviceUuid, '', info, oldUuid);
        setDevice(d);
        setApiError(null);
        return d;
      } catch (err) {
        console.error(`[Display] 注册失败 (${i + 1}/${retries})`, err);
        setApiError(err.message);
        if (i < retries - 1) {
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    return null;
  }, []);

  // 处理收到的命令
  const handleCommand = useCallback((cmd) => {
    switch (cmd.type) {
      case 'show_image':
        if (cmd.payload.image_path) {
          setCurrentImage(cmd.payload.image_path);
          setCurrentJob(cmd.payload.job_name || '');
          // 自动进入全屏展示
          setIsFullscreen(true);
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
        break;
      case 'show_job':
        if (cmd.payload.job_name) {
          setCurrentJob(cmd.payload.job_name);
          setCurrentImage(null);
        }
        break;
      case 'set_fullscreen':
        setIsFullscreen(true);
        document.documentElement.requestFullscreen?.().catch(() => {});
        break;
      case 'exit_fullscreen':
        setIsFullscreen(false);
        document.exitFullscreen?.().catch(() => {});
        break;
      case 'clear':
        setCurrentImage(null);
        setCurrentJob(null);
        setIsFullscreen(false);
        break;
      default:
        break;
    }
  }, []);

  // 连接 SSE 命令流
  const connectSSE = useCallback(() => {
    // 关闭已有连接
    if (commandSourceRef.current) {
      commandSourceRef.current.stop();
      commandSourceRef.current = null;
    }

    const src = apiClient.createCommandSource(uuid, {
      onConnect: (data) => {
        setConnected(true);
        setApiError(null);
        console.log('[Display] SSE已连接', data);
      },
      onCommand: (data) => {
        console.log('[Display] 收到命令', data);
        handleCommand(data);
      },
      onHeartbeat: () => {
        // 心跳
      },
    });
    commandSourceRef.current = src;
  }, [uuid, handleCommand]);

  // 初始化：解析原生设备ID → 注册 → 建立SSE
  useEffect(() => {
    let cancelled = false;
    let stopUpdate = null;

    async function init() {
      const fallbackUuid = getDeviceUUID(); // 当前 localStorage 里的 UUID

      // 尝试获取原生稳定设备ID
      const nativeId = await getNativeDeviceId();

      let resolvedUuid = fallbackUuid;
      if (nativeId) {
        resolvedUuid = nativeId;
        setUuid(nativeId);
        localStorage.setItem('sop_device_uuid', nativeId);
      }

      // 注册时传入旧 UUID（fallbackUuid）：
      // - 若新 APK：后端注册接口会先调用 migrate_device_uuid 自动合并旧记录
      // - 若 nativeId == fallbackUuid（Web 端无变化）：oldUuid 为空，后端正常注册
      if (!cancelled) {
        const d = await register(resolvedUuid, fallbackUuid !== resolvedUuid ? fallbackUuid : null);
        if (!cancelled && d) {
          connectSSE();
        }
      }
    }

    // 启动 OTA 更新检查（仅 Android/Capacitor）
    stopUpdate = startUpdateChecker(apiClient.baseURL, (update) => {
      console.log('[OTA] 发现新版本:', update);
      setPendingUpdate(update);
    });

    init();

    return () => {
      cancelled = true;
      // 使用 ref 确保 cleanup 拿到最新的 commandSource
      if (commandSourceRef.current) {
        commandSourceRef.current.stop();
        commandSourceRef.current = null;
      }
      stopUpdate?.();
    };
  }, []);

  const showImage = useCallback((imagePath, jobName = '') => {
    setCurrentImage(imagePath);
    setCurrentJob(jobName);
    setIsFullscreen(true);
    if (document.fullscreenElement) return;
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  const exitFullscreen = useCallback(() => {
    document.exitFullscreen?.().catch(() => {});
    setIsFullscreen(false);
  }, []);

  return (
    <DisplayContext.Provider value={{
      uuid,
      device,
      connected,
      currentImage,
      currentJob,
      isFullscreen,
      apiError,
      showImage,
      exitFullscreen,
      register,
      pendingUpdate,
      setPendingUpdate,
    }}>
      {children}
    </DisplayContext.Provider>
  );
}

export function useDisplay() {
  const ctx = useContext(DisplayContext);
  if (!ctx) throw new Error('useDisplay must be used within DisplayProvider');
  return ctx;
}
