/**
 * 展示端 Context - 管理设备UUID、当前显示内容
 */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import apiClient from '../api/client';
import { startBundleChecker, downloadAndApplyBundle } from '../../services/ota.service';

// 生成或读取设备 UUID
function getDeviceUUID() {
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
    const { Device } = await import('@capacitor/device');
    const deviceId = await Device.getId();
    console.log('[Display] 原生设备ID获取成功:', deviceId.identifier);
    return deviceId.identifier || null;
  } catch (err) {
    console.warn('[Display] 获取原生设备ID失败，使用备用方案:', (err as Error).message);
    return null;
  }
}

interface DisplayValue {
  uuid: string;
  device: unknown;
  connected: boolean;
  currentImage: string | null;
  currentJob: string | null;
  isFullscreen: boolean;
  apiError: string | null;
  showImage: (imagePath: string, jobName?: string) => void;
  exitFullscreen: () => void;
  register: (deviceUuid: string, oldUuid?: string | null, retries?: number, delay?: number) => Promise<unknown>;
  pendingUpdate: OtaUpdate | null;
  setPendingUpdate: (update: OtaUpdate | null) => void;
}

const DisplayContext = createContext<DisplayValue | null>(null);

interface DisplayProviderProps {
  children: ReactNode;
}

export function DisplayProvider({ children }: DisplayProviderProps) {
  const [uuid, setUuid] = useState(getDeviceUUID);
  const [device, setDevice] = useState<unknown>(null);
  const [connected, setConnected] = useState(false);
  const [currentImage, setCurrentImage] = useState<string | null>(null);
  const [currentJob, setCurrentJob] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<OtaUpdate | null>(null);

  const commandSourceRef = useRef<{ stop: () => void } | null>(null);

  const register = useCallback(async (deviceUuid: string, oldUuid: string | null = null, retries = 5, delay = 2000) => {
    const info = {
      userAgent: navigator.userAgent,
      screen: `${window.screen.width}x${window.screen.height}`,
      platform: navigator.platform,
    };

    console.log('[Display] 开始注册设备');
    console.log('[Display] UUID:', deviceUuid);
    console.log('[Display] Old UUID:', oldUuid);
    console.log('[Display] API Base URL:', apiClient.baseURL);
    console.log('[Display] Register URL:', `${apiClient.baseURL}/api/devices/register`);

    for (let i = 0; i < retries; i++) {
      try {
        console.log(`[Display] 注册尝试 ${i + 1}/${retries}`);
        const d = await apiClient.registerDevice(deviceUuid, '', info, oldUuid);
        setDevice(d);
        setApiError(null);
        console.log('[Display] 注册成功:', d);
        return d;
      } catch (err) {
        const error = err as Error;
        console.error(`[Display] 注册失败 (${i + 1}/${retries})`, error.message);
        console.error('[Display] 错误堆栈:', error.stack);
        setApiError(error.message);
        if (i < retries - 1) {
          console.log(`[Display] ${delay}ms后重试...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    console.error('[Display] 所有重试均失败');
    return null;
  }, []);

  // 通知后端设备状态变化
  const reportStatus = useCallback(async (isFullscreen: boolean, imagePath = '', jobName = '') => {
    try {
      const baseURL = apiClient.baseURL;
      await fetch(`${baseURL}/api/devices/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uuid: uuid,
          is_fullscreen: isFullscreen,
          current_image: imagePath,
          current_job: jobName,
        }),
      });
      console.log('[Display] 已通知后端状态:', { isFullscreen, jobName });
    } catch (err) {
      console.warn('[Display] 通知后端失败:', err);
    }
  }, [uuid]);

  const handleCommand = useCallback((cmd: SSECommand) => {
    switch (cmd.type) {
      case 'show_image':
        if (cmd.payload?.image_path) {
          setCurrentImage(cmd.payload.image_path);
          setCurrentJob(cmd.payload.job_name || '');
          setIsFullscreen(true);
          document.documentElement.requestFullscreen?.().catch(() => {});
          reportStatus(true, cmd.payload.image_path, cmd.payload.job_name || '');
        }
        break;
      case 'show_job':
        if (cmd.payload?.job_name) {
          setCurrentJob(cmd.payload.job_name);
          setCurrentImage(null);
          reportStatus(false, '', cmd.payload.job_name);
        }
        break;
      case 'set_fullscreen':
        setIsFullscreen(true);
        document.documentElement.requestFullscreen?.().catch(() => {});
        reportStatus(true, currentImage || '', currentJob || '');
        break;
      case 'exit_fullscreen':
        setIsFullscreen(false);
        setCurrentImage(null);
        setCurrentJob(null);
        document.exitFullscreen?.().catch(() => {});
        reportStatus(false, '', '');
        break;
      case 'clear':
        setCurrentImage(null);
        setCurrentJob(null);
        setIsFullscreen(false);
        reportStatus(false, '', '');
        break;

      case 'bundle_update': {
        // 收到服务器广播的热更新命令：自动下载并应用新 bundle，无需用户确认
        const bundlePayload = cmd.payload as { version?: string; downloadUrl?: string } | undefined;
        if (bundlePayload?.version && bundlePayload?.downloadUrl) {
          const fullUrl = bundlePayload.downloadUrl.startsWith('http')
            ? bundlePayload.downloadUrl
            : `${apiClient.baseURL}${bundlePayload.downloadUrl}`;
          console.log(`[BundleOTA] 收到 bundle_update 命令，版本: ${bundlePayload.version}`);
          // 异步下载应用，不阻塞当前渲染
          downloadAndApplyBundle(fullUrl, bundlePayload.version).catch(e => {
            console.error('[BundleOTA] 自动应用失败:', e);
          });
        }
        break;
      }

      default:
        break;
    }
  }, [reportStatus, currentImage, currentJob]);

  const connectSSE = useCallback((targetUuid?: string) => {
    // 优先使用传入的 targetUuid，避免 React 状态异步更新导致闭包捕获旧值
    const effectiveUuid = targetUuid ?? uuid;
    if (commandSourceRef.current) {
      commandSourceRef.current.stop();
      commandSourceRef.current = null;
    }

    const src = apiClient.createCommandSource(effectiveUuid, {
      onConnect: (data) => {
        setConnected(true);
        setApiError(null);
        console.log('[Display] SSE已连接', data);
      },
      onCommand: (data) => {
        console.log('[Display] 收到命令', data);
        handleCommand(data);
      },
      onHeartbeat: () => {},
    });
    commandSourceRef.current = src;
  }, [uuid, handleCommand]);

  useEffect(() => {
    let cancelled = false;
    let stopUpdate: (() => void) | undefined;

    async function init() {
      console.log('[Display] 开始初始化...');
      console.log('[Display] 当前API地址:', apiClient.baseURL);
      console.log('[Display] localStorage api_url:', localStorage.getItem('api_url'));
      console.log('[Display] URL参数:', window.location.search);

      // 重新加载API配置
      apiClient.reloadConfig();
      console.log('[Display] 重新加载后API地址:', apiClient.baseURL);

      const fallbackUuid = getDeviceUUID();
      console.log('[Display] fallbackUuid:', fallbackUuid);

      try {
        const nativeId = await getNativeDeviceId();
        console.log('[Display] nativeId:', nativeId);

        let resolvedUuid = fallbackUuid;
        if (nativeId) {
          resolvedUuid = nativeId;
          setUuid(nativeId);
          localStorage.setItem('sop_device_uuid', nativeId);
        }

        console.log('[Display] 准备注册, resolvedUuid:', resolvedUuid);
        console.log('[Display] 注册URL:', `${apiClient.baseURL}/api/devices/register`);

        if (!cancelled) {
          const d = await register(resolvedUuid, fallbackUuid !== resolvedUuid ? fallbackUuid : null);
          console.log('[Display] 注册结果:', d);
          // 即使注册失败也尝试连接 SSE（EventSource 有自己的 5s 重试机制）
          if (!cancelled) {
            console.log('[Display] 开始连接SSE...');
            console.log('[Display] SSE URL:', `${apiClient.baseURL}/api/command/subscribe?uuid=${resolvedUuid}`);
            // 显式传入 resolvedUuid，避免因 setUuid 是异步更新导致闭包使用旧的 fallbackUuid
            connectSSE(resolvedUuid);
          }
        }
      } catch (err) {
        console.error('[Display] 初始化失败:', err);
        console.error('[Display] 错误详情:', (err as Error).stack);
      }
    }

    // 启动 bundle 版本轮询（autoApply=true：有新版本自动下载应用，无需用户点击）
    // SSE bundle_update 命令由 handleCommand 直接处理，这里是保底轮询
    stopUpdate = startBundleChecker(apiClient.baseURL, (update) => {
      // autoApply=true 时此回调不会被触发，仅在 autoApply=false 时有用
      console.log('[BundleOTA] 发现新版本（轮询）:', update);
      setPendingUpdate(update);
    }, true /* autoApply */);

    init();

    return () => {
      cancelled = true;
      if (commandSourceRef.current) {
        commandSourceRef.current.stop();
        commandSourceRef.current = null;
      }
      stopUpdate?.();
    };
  }, []);

  const showImage = useCallback((imagePath: string, jobName = '') => {
    setCurrentImage(imagePath);
    setCurrentJob(jobName);
    setIsFullscreen(true);
    if (document.fullscreenElement) return;
    document.documentElement.requestFullscreen?.().catch(() => {});
    reportStatus(true, imagePath, jobName);
  }, [reportStatus]);

  const exitFullscreen = useCallback(() => {
    document.exitFullscreen?.().catch(() => {});
    setIsFullscreen(false);
    setCurrentImage(null);
    setCurrentJob(null);
    reportStatus(false, '', '');
  }, [reportStatus]);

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
