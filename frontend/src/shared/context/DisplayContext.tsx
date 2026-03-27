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
  const locationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const commandSourceRef = useRef<{ stop: () => void } | null>(null);

  /**
   * activeUuidRef：保存实际使用的 UUID（同步更新，不受 React state 批处理延迟影响）
   *
   * 问题背景：init() 中异步获取 ANDROID_ID 后，调用 setUuid(nativeId) 更新 React state，
   * 但 state 更新是批处理的，下一行代码读到的 uuid 仍然是旧值。
   * 如果 connectSSE() 依赖 React state 中的 uuid，就会用旧的随机 UUID 建立 SSE 连接，
   * 而数据库里注册的是 ANDROID_ID，导致推送找不到设备，重连时 404 死循环。
   *
   * 解决：用 ref 保存实际 UUID，connectSSE 接受显式参数而非从 state 读取。
   */
  const activeUuidRef = useRef<string>(getDeviceUUID());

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
        setApiError(error.message);
        if (i < retries - 1) {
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
          uuid: activeUuidRef.current,
          is_fullscreen: isFullscreen,
          current_image: imagePath,
          current_job: jobName,
        }),
      });
    } catch (err) {
      console.warn('[Display] 通知后端失败:', err);
    }
  }, []);

  // 获取 GPS 坐标（优先自定义原生插件，调用 Android LocationManager）
  async function getLocation(): Promise<{ lat: number; lng: number } | null> {
    const { getCurrentPosition } = await import('../../native/getCurrentPosition');
    const pos = await getCurrentPosition();
    if (pos) {
      console.log('[GPS] 获取成功:', pos.latitude, pos.longitude);
      return { lat: pos.latitude, lng: pos.longitude };
    }
    console.warn('[GPS] 所有 GPS 方式均不可用');
    return null;
  }

  // 上报 GPS 坐标到后端
  async function reportLocation(lat: number, lng: number) {
    try {
      const baseURL = apiClient.baseURL;
      console.log(`[GPS] 上报坐标到 ${baseURL}/api/devices/location`);
      const resp = await fetch(`${baseURL}/api/devices/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid: activeUuidRef.current, latitude: lat, longitude: lng }),
      });
      const result = await resp.json();
      console.log('[GPS] 上报结果:', resp.status, result);
    } catch (err) {
      console.warn('[GPS] 上报失败:', err);
    }
  }

  const handleCommand = useCallback((cmd: SSECommand) => {
    switch (cmd.type) {
      case 'show_image':
        if (cmd.payload?.pdf_url) {
          // PDF 推送：下载后用 blob URL 在 iframe 中全屏展示
          const pdfUrl: string = cmd.payload.pdf_url;
          const jobName: string = cmd.payload.job_name || '';
          const baseURL = apiClient.baseURL;
          const fullUrl = pdfUrl.startsWith('http')
            ? pdfUrl
            : `${baseURL}${pdfUrl.startsWith('/') ? '' : '/'}${pdfUrl}`;
          setCurrentJob(jobName);
          setCurrentImage(null);
          setIsFullscreen(true);
          document.documentElement.requestFullscreen?.().catch(() => {});
          reportStatus(true, '', jobName);
          // 通知 DisplayApp 显示 PDF 全屏（通过自定义事件传递 blob URL）
          window.dispatchEvent(new CustomEvent('sop:showPdf', { detail: { pdfUrl: fullUrl, jobName } }));
        } else if (cmd.payload?.image_path) {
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
          reportStatus(true, '', cmd.payload.job_name);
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

/**
   * connectSSE - 建立 SSE 命令订阅
   *
   * @param targetUuid 明确传入要使用的 UUID，不从 React state 读取，
   *                   避免 state 异步更新时序导致 UUID 不一致的问题。
   */
  const connectSSE = useCallback((targetUuid: string) => {
    if (commandSourceRef.current) {
      commandSourceRef.current.stop();
      commandSourceRef.current = null;
    }

    console.log('[Display] 建立 SSE 连接, uuid:', targetUuid);
    const src = apiClient.createCommandSource(targetUuid, {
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
      onDisconnect: () => {
        // SSE 断开时立即更新连接状态，让 UI 如实反映
        setConnected(false);
        console.log('[Display] SSE连接断开，等待重连...');
      },
    });
    commandSourceRef.current = src;
  }, [handleCommand]);

  useEffect(() => {
    let cancelled = false;
    let stopUpdate: (() => void) | undefined;

    async function init() {
      console.log('[Display] 开始初始化...');
      console.log('[Display] 当前API地址:', apiClient.baseURL);

      // 重新加载API配置（Capacitor 启动时 URL 参数已注入）
      apiClient.reloadConfig();
      console.log('[Display] 重新加载后API地址:', apiClient.baseURL);

      const fallbackUuid = getDeviceUUID();

      try {
        const nativeId = await getNativeDeviceId();
        console.log('[Display] nativeId:', nativeId);

        let resolvedUuid = fallbackUuid;
        if (nativeId && nativeId !== fallbackUuid) {
          resolvedUuid = nativeId;
          // 立即更新 ref（同步），state 更新是异步的只用于 UI 展示
          activeUuidRef.current = nativeId;
          setUuid(nativeId);
          localStorage.setItem('sop_device_uuid', nativeId);
          console.log('[Display] 使用原生设备ID:', nativeId, '（旧随机UUID:', fallbackUuid, '）');
        } else {
          activeUuidRef.current = resolvedUuid;
          console.log('[Display] 使用UUID:', resolvedUuid);
        }

        if (!cancelled) {
          // 注册时若 nativeId != fallbackUuid，传入 old_uuid 触发服务端 UUID 迁移
          const oldUuid = (nativeId && nativeId !== fallbackUuid) ? fallbackUuid : null;
          const d = await register(resolvedUuid, oldUuid);
          console.log('[Display] 注册结果:', d);

          if (!cancelled) {
            console.log('[Display] 开始连接SSE...');
            console.log('[Display] SSE URL:', `${apiClient.baseURL}/api/command/subscribe?uuid=${resolvedUuid}`);
            // 直接传入 resolvedUuid，确保 SSE 和数据库使用相同的 UUID
            // 不从 React state 读取 uuid，避免异步批处理导致的旧值问题
            connectSSE(resolvedUuid);

            // 获取并上报 GPS 坐标
            getLocation().then(loc => {
              if (loc) {
                console.log('[Display] GPS 坐标:', loc);
                reportLocation(loc.lat, loc.lng);
              }
            });

            // 每 10 分钟重新获取并上报 GPS
            locationIntervalRef.current = setInterval(async () => {
              const loc = await getLocation();
              if (loc) reportLocation(loc.lat, loc.lng);
            }, 10 * 60 * 1000);
          }
        }
      } catch (err) {
        console.error('[Display] 初始化失败:', err);
        // 即使失败也尝试连接 SSE（EventSource 有自动重试）
        if (!cancelled) {
          connectSSE(activeUuidRef.current);
        }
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
      if (locationIntervalRef.current) {
        clearInterval(locationIntervalRef.current);
        locationIntervalRef.current = null;
      }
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
