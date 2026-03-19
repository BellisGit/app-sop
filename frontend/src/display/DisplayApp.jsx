/**
 * 展示端 - 自动登录 + 全屏展示
 */
import React, { useEffect, useState, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { DisplayProvider, useDisplay } from '../shared/context/DisplayContext';
import { useSearch } from '../shared/hooks';
import apiClient from '../shared/api/client';
import { downloadAndInstall, formatSize } from '../services/ota.service';
import SearchBox from '../shared/components/SearchBox';
import ImageGrid from '../shared/components/ImageGrid';

// SVG 图标组件
const IconBack = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);
const IconSearch = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
    <circle cx="7.5" cy="7.5" r="5.5" stroke="currentColor" strokeWidth="1.5" fill="none"/>
    <path d="M11.5 11.5L16 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);
const IconExit = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
    <path d="M7 3H4a1 1 0 00-1 1v10a1 1 0 001 1h3M13 5l4 4-4 4M9 9h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </svg>
);
const IconClipboard = () => (
  <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="8" y="6" width="32" height="36" rx="4"/>
    <path d="M16 6V12a8 8 0 0116 0V6"/>
    <path d="M24 22v10M19 27h10" strokeLinecap="round"/>
  </svg>
);

function DisplayContent() {
  const { connected, currentImage, currentJob, isFullscreen, showImage, exitFullscreen, apiError, uuid, pendingUpdate, setPendingUpdate } = useDisplay();
  const { query, setQuery, results, loading, suggestions, showSuggestions, selectSuggestion } = useSearch();
  const [mode, setMode] = useState('idle'); // idle | browse
  const previousFocusRef = useRef(null);
  const closeBtnRef = useRef(null);

  const handleQuit = () => {
    // Android Capacitor
    if (window.Capacitor?.Plugins?.App?.exitApp) {
      window.Capacitor.Plugins.App.exitApp();
    }
    // Android Cordova
    else if (window.cordova?.plugins?.backbutton?.exitApp) {
      window.cordova.plugins.backbutton.exitApp();
    }
    // Electron
    else if (window.electronAPI?.closeWindow) {
      window.electronAPI.closeWindow();
    }
    // 兜底：尝试全屏退出
    else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // 监听全屏变化 & 管理焦点
  useEffect(() => {
    if (isFullscreen && currentImage) {
      // 进入全屏：保存当前焦点，移到 overlay
      previousFocusRef.current = document.activeElement;
      const timer = setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    } else {
      // 退出全屏：恢复焦点
      const timer = setTimeout(() => {
        previousFocusRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isFullscreen, currentImage]);

  useEffect(() => {
    const handler = () => {
      if (!document.fullscreenElement && isFullscreen) {
        // 用户按 ESC 退出全屏
      }
    };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, [isFullscreen]);

  // 显示当前推送的图片（全屏模式）
  if (isFullscreen && currentImage) {
    const imgSrc = apiClient.getImageUrl(currentImage);
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="SOP 展示"
        style={{
          position: 'fixed', inset: 0, background: '#000',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', zIndex: 9999,
        }}
        onClick={exitFullscreen}
      >
        <img src={imgSrc} alt={currentJob}
          style={{ maxWidth: '100vw', maxHeight: '100vh', objectFit: 'contain' }} />
        <button
          ref={closeBtnRef}
          type="button"
          aria-label="关闭全屏"
          onClick={(e) => { e.stopPropagation(); exitFullscreen(); }}
          style={{
            position: 'absolute', top: 20, right: 20,
            width: 44, height: 44,
            background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: '50%',
            color: 'white', fontSize: 24, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          ✕
        </button>
        <div style={{
          position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(0,0,0,0.6)', color: 'white', padding: '8px 20px', borderRadius: 20,
          fontSize: 14, pointerEvents: 'none',
        }}>
          {currentJob || '展示模式'} · 点击或按 ESC 退出
        </div>
      </div>
    );
  }

  // 浏览模式
  if (mode === 'browse') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'system-ui, sans-serif', background: 'var(--bg-primary, #f5f5f5)' }}>
        {/* 顶部操作栏 */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '12px 24px',
          background: '#1e293b', flexShrink: 0,
        }}>
          <button
            onClick={() => setMode('idle')}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              height: 40, padding: '0 16px', cursor: 'pointer',
              border: '1px solid rgba(255,255,255,0.2)', borderRadius: 8,
              background: 'rgba(255,255,255,0.1)', color: 'white', fontSize: 14,
              flexShrink: 0,
            }}
          >
            <IconBack /> 返回
          </button>
          <div style={{ flex: 1 }}>
            <SearchBox
              query={query}
              onChange={setQuery}
              suggestions={suggestions}
              showSuggestions={showSuggestions}
              onSelectSuggestion={(s) => { selectSuggestion(s); setMode('idle'); }}
              onClearSuggestions={() => {}}
              onShowSuggestionsChange={() => {}}
              loading={loading}
            />
          </div>
        </div>
        {/* 结果 */}
        <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px' }}>
          {results.length > 0 ? (
            <>
              <div style={{ color: '#666', marginBottom: 16, fontSize: 14 }}>
                找到 <strong>{results.length}</strong> 个结果
              </div>
              <ImageGrid results={results} onSelect={(r) => showImage(r.image_path, r.job_name)} />
            </>
          ) : !loading && query ? (
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              height: '60vh', color: '#94a3b8', textAlign: 'center',
            }}>
              <div style={{ opacity: 0.4, marginBottom: 16 }}><IconClipboard /></div>
              <p style={{ fontSize: 16 }}>未找到匹配结果</p>
              <p style={{ fontSize: 13, marginTop: 8 }}>尝试其他关键词</p>
            </div>
          ) : (
            /* 初始空状态 - 刚进入浏览模式时显示 */
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              height: '60vh', color: '#94a3b8', textAlign: 'center',
            }}>
              <div style={{ opacity: 0.4, marginBottom: 16 }}><IconClipboard /></div>
              <p style={{ fontSize: 16 }}>输入关键词搜索 SOP</p>
              <p style={{ fontSize: 13, marginTop: 8 }}>支持作业名、序号等关键词</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 待机/空闲模式
  return (
    <div style={{
      display: 'flex', flexDirection: 'column',
      height: '100vh',
      background: '#0d1117',
      color: 'white', fontFamily: 'system-ui, sans-serif',
    }}>
      {/* 顶部状态栏 */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 24px', flexShrink: 0,
      }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.7)' }}>SOP 展示端</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {/* 信息卡片 */}
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4,
            padding: '6px 14px',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 8, fontSize: 12, color: '#94a3b8',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontFamily: 'monospace' }}>{uuid?.slice(0, 8) || '未知'}</span>
              <span style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.15)' }} />
              <span style={{
                display: 'inline-block', width: 6, height: 6, borderRadius: '50%',
                background: connected ? '#22c55e' : '#ef4444', marginRight: 4,
              }} />
              {connected ? '已连接' : '离线'}
              <span style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.15)' }} />
              v{Capacitor.appInfo?.version || '1.0.0'}
            </div>
            {apiError && (
              <div style={{ color: '#fca5a5', fontSize: 11, fontFamily: 'monospace' }}>
                API: {apiClient.baseURL} | 错误: {apiError}
              </div>
            )}
            {!apiError && (
              <div style={{ fontSize: 11, fontFamily: 'monospace', opacity: 0.6 }}>
                API: {apiClient.baseURL}
              </div>
            )}
          </div>
          <button
            type="button"
            className="quit-btn"
            onClick={handleQuit}
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '4px 12px',
              background: 'rgba(239,68,68,0.2)', color: '#fca5a5',
              border: '1px solid rgba(239,68,68,0.4)', borderRadius: 6,
              fontSize: 12, cursor: 'pointer',
            }}
            title="退出应用"
          >
            <IconExit /> 退出
          </button>
        </div>
      </div>

      {/* OTA 更新提示条 */}
      {pendingUpdate && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '8px 24px', flexShrink: 0,
          background: 'rgba(34,197,94,0.15)',
          borderBottom: '1px solid rgba(34,197,94,0.3)',
          color: '#86efac', fontSize: 13,
        }}>
          <span style={{ flex: 1 }}>
            发现新版本 <strong>v{pendingUpdate.version}</strong>
            {pendingUpdate.size ? ` (${formatSize(pendingUpdate.size)})` : ''}
            {pendingUpdate.note ? ` — ${pendingUpdate.note}` : ''}
          </span>
          <button
            type="button"
            onClick={async () => {
              try {
                await downloadAndInstall(pendingUpdate.downloadUrl);
              } catch (e) {
                console.error('[OTA] 安装失败', e);
              }
            }}
            style={{
              padding: '4px 16px',
              background: '#22c55e', color: 'white',
              border: 'none', borderRadius: 6, fontSize: 12, cursor: 'pointer',
            }}
          >
            更新
          </button>
          <button
            type="button"
            onClick={() => setPendingUpdate(null)}
            style={{
              padding: '4px 8px',
              background: 'transparent', color: '#86efac',
              border: '1px solid rgba(134,239,172,0.4)', borderRadius: 6,
              fontSize: 12, cursor: 'pointer',
            }}
          >
            忽略
          </button>
        </div>
      )}

      {/* 中心内容 */}
      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}>
        {/* Logo */}
        <div style={{ opacity: 0.3, marginBottom: 24 }}>
          <IconClipboard />
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: '0 0 8px', color: 'white' }}>SOP 展示端</h1>
        <p style={{ color: '#94a3b8', marginBottom: 40, fontSize: 15 }}>
          等待中控端推送指令，或手动搜索浏览
        </p>

        {/* 浏览按钮 */}
        <button
          type="button"
          className="browse-btn"
          onClick={() => setMode('browse')}
          style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '14px 40px',
            background: 'rgba(255,255,255,0.08)',
            color: 'white',
            border: '1px solid rgba(255,255,255,0.2)',
            borderRadius: 12, fontSize: 16, cursor: 'pointer',
            marginBottom: 16,
            transition: 'background 0.2s',
          }}
        >
          <IconSearch /> 浏览 SOP
        </button>
      </div>
    </div>
  );
}

export default function DisplayApp() {
  return (
    <DisplayProvider>
      <DisplayContent />
    </DisplayProvider>
  );
}
