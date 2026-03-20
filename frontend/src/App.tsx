/**
 * SOP 应用入口
 * 通过 URL 参数 ?mode=control|display 决定渲染模式
 * - Electron 中控端: loadFile(build/index.html?mode=control)
 * - Electron 展示端: loadFile(build/index.html?mode=display)
 * - Capacitor APK: 使用本地存储的模式
 */
import React, { useState, useEffect } from 'react';
import { ThemeProvider } from './shared/context/ThemeContext';
import { AuthProvider, useAuth } from './shared/context/AuthContext';
import TitleBar from './shared/components/TitleBar';
import LoginPage from './control/LoginPage';
import Dashboard from './control/Dashboard';
import DisplayApp from './display/DisplayApp';

// 获取当前模式
function getAppMode(): 'control' | 'display' {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    if (urlMode === 'control' || urlMode === 'display') return urlMode;
    if (window.CAPACITOR !== undefined) return 'display';
    const stored = localStorage.getItem('sop_app_mode');
    if (stored === 'control' || stored === 'display') return stored;
  }
  return 'display';
}

function ControlApp() {
  const { user, loading } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  if (!mounted) return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>加载中...</div>;
  if (!user) return <LoginPage />;
  return <Dashboard />;
}

export default function App() {
  const [mode, setMode] = useState<'control' | 'display'>('display');

  useEffect(() => {
    const m = getAppMode();
    setMode(m);
    if (m !== 'display') localStorage.setItem('sop_app_mode', m);
  }, []);

  if (mode === 'control') {
    return (
      <ThemeProvider>
        <AuthProvider>
          <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
            <TitleBar title="SOP 中控端" />
            <div style={{ flex: 1, overflow: 'auto' }}>
              <ControlApp />
            </div>
          </div>
        </AuthProvider>
      </ThemeProvider>
    );
  }

  return <DisplayApp />;
}
