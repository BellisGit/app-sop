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
  const [commandSource, setCommandSource] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [pendingUpdate, setPendingUpdate] = useState(null);

  // 注册设备到服务器
  const register = useCallback(async () => {
    const info = {
      userAgent: navigator.userAgent,
      screen: `${window.screen.width}x${window.screen.height}`,
      platform: navigator.platform,
    };
    try {
      const d = await apiClient.registerDevice(uuid, '', info);
      setDevice(d);
      setApiError(null);
      return d;
    } catch (err) {
      console.error('[Display] 注册失败', err);
      setApiError(err.message);
      return null;
    }
  }, [uuid]);

  // 连接 SSE 命令流
  const connectSSE = useCallback(() => {
    if (commandSource) commandSource.stop();

    const src = apiClient.createCommandSource(uuid, {
      onConnect: (data) => {
        setConnected(true);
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
    setCommandSource(src);
  }, [uuid]);

  // 处理收到的命令
  const handleCommand = useCallback((cmd) => {
    switch (cmd.type) {
      case 'show_image':
        if (cmd.payload.image_path) {
          setCurrentImage(cmd.payload.image_path);
          setCurrentJob(cmd.payload.job_name || '');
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
        break;
      case 'exit_fullscreen':
        setIsFullscreen(false);
        break;
      case 'clear':
        setCurrentImage(null);
        setCurrentJob(null);
        break;
      default:
        break;
    }
  }, []);

  // 初始化
  useEffect(() => {
    register().then(() => {
      connectSSE();
    });

    // 启动 OTA 更新检查（仅 Android/Capacitor）
    const stopUpdate = startUpdateChecker(apiClient.baseURL, (update) => {
      console.log('[OTA] 发现新版本:', update);
      setPendingUpdate(update);
    });

    return () => {
      commandSource?.stop();
      stopUpdate?.();
    };
  }, []);

  const showImage = useCallback((imagePath, jobName = '') => {
    setCurrentImage(imagePath);
    setCurrentJob(jobName);
    if (document.fullscreenElement) return;
    // 自动全屏
    document.documentElement.requestFullscreen?.().catch(() => {});
    setIsFullscreen(true);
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
      showImage,
      exitFullscreen,
      register,
      apiError,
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
