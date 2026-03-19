/**
 * 展示端 Context - 管理设备UUID、当前显示内容
 */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import apiClient from '../api/client';
import { startUpdateChecker } from '../../services/ota.service';

const DisplayContext = createContext(null);

// 生成或读取设备 UUID（存储在 localStorage）
function getDeviceUUID() {
  let uuid = localStorage.getItem('sop_device_uuid');
  if (!uuid) {
    uuid = 'device-' + Math.random().toString(36).substr(2, 9) + '-' + Date.now().toString(36);
    localStorage.setItem('sop_device_uuid', uuid);
  }
  return uuid;
}

export function DisplayProvider({ children }) {
  const [uuid] = useState(getDeviceUUID);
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
  const register = useCallback(async (retries = 5, delay = 2000) => {
    const info = {
      userAgent: navigator.userAgent,
      screen: `${window.screen.width}x${window.screen.height}`,
      platform: navigator.platform,
    };
    for (let i = 0; i < retries; i++) {
      try {
        const d = await apiClient.registerDevice(uuid, '', info);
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
  }, [uuid]);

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

  // 初始化：注册设备 → 建立 SSE
  useEffect(() => {
    let cancelled = false;

    register().then((d) => {
      if (!cancelled) {
        connectSSE();
      }
    });

    // 启动 OTA 更新检查（仅 Android/Capacitor）
    const stopUpdate = startUpdateChecker(apiClient.baseURL, (update) => {
      console.log('[OTA] 发现新版本:', update);
      setPendingUpdate(update);
    });

    return () => {
      cancelled = true;
      // 使用 ref 确保 cleanup 拿到最新的 commandSource
      if (commandSourceRef.current) {
        commandSourceRef.current.stop();
        commandSourceRef.current = null;
      }
      stopUpdate?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
