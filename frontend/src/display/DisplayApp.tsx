/**
 * 展示端 - 自动登录 + 全屏展示
 */
import React, { useEffect, useState, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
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
const IconClipboard = ({ size = 48 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="8" y="6" width="32" height="36" rx="4"/>
    <path d="M16 6V12a8 8 0 0116 0V6"/>
    <path d="M24 22v10M19 27h10" strokeLinecap="round"/>
  </svg>
);

function DisplayContent() {
  const { connected, currentImage, currentJob, isFullscreen, showImage, exitFullscreen, uuid, pendingUpdate, setPendingUpdate, apiError } = useDisplay();
  const { query, setQuery, results, loading, suggestions, showSuggestions, selectSuggestion } = useSearch();
  const [mode, setMode] = useState<'idle' | 'browse'>('idle');
  const [showConfig, setShowConfig] = useState(false);
  const [apiUrl, setApiUrl] = useState(localStorage.getItem('api_url') || '10.80.8.199:8765');
  const [connectionTestResult, setConnectionTestResult] = useState<string>('');
  const [debugInfo, setDebugInfo] = useState<string>('');
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // 添加调试信息收集
  useEffect(() => {
    const collectDebugInfo = () => {
      const stored = localStorage.getItem('api_url');
      const uuid = localStorage.getItem('sop_device_uuid');

      // 测试fetch能力
      fetch('http://10.80.8.199:8765/api/stats', { signal: AbortSignal.timeout(3000) })
        .then(r => r.text())
        .then(text => {
          setDebugInfo(prev => `✅ fetch测试成功: ${text.substring(0, 50)}`);
        })
        .catch(err => {
          setDebugInfo(prev => `❌ fetch失败: ${err.message}\n配置: ${stored || '默认'}\nUUID: ${uuid?.slice(0, 8) || '无'}`);
        });
    };

    collectDebugInfo();
    const interval = setInterval(collectDebugInfo, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleTestConnection = async () => {
    setConnectionTestResult('测试中...');
    try {
      // 自动添加 http:// 前缀
      let testUrl = apiUrl.trim();
      if (!testUrl.startsWith('http://') && !testUrl.startsWith('https://')) {
        testUrl = 'http://' + testUrl;
      }

      console.log('[Config] 测试连接:', testUrl);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        console.error('[Config] 连接测试超时');
        controller.abort();
      }, 5000);

      // 使用健康检查端点
      const response = await fetch(`${testUrl}/health`, {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        console.log('[Config] 健康检查成功:', data);
        setConnectionTestResult(`✅ 连接成功！\n服务: ${data.service || 'SOP Server'}\n状态: ${data.status || 'ok'}`);
      } else {
        const errorText = await response.text();
        console.error('[Config] HTTP错误:', response.status, errorText);
        setConnectionTestResult(`❌ 连接失败: HTTP ${response.status}\n${errorText}`);
      }
    } catch (error) {
      const errMsg = (error as Error).message;
      const errName = (error as Error).name;
      console.error('[Config] 连接测试失败:', errName, errMsg);
      setConnectionTestResult(`❌ 连接失败: ${errName === 'AbortError' ? '超时' : errMsg}`);
    }
  };

  const handleSaveConfig = () => {
    let trimmed = apiUrl.trim();

    // 自动添加 http:// 前缀
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      trimmed = 'http://' + trimmed;
    }

    // 验证格式
    try {
      new URL(trimmed);
    } catch {
      alert('请输入有效的地址，例如：10.80.8.199:8765 或 http://10.80.8.199:8765');
      return;
    }

    localStorage.setItem('api_url', trimmed);
    alert('配置已保存，应用将重新加载');
    window.location.reload();
  };

  const handleQuit = () => {
    if (Capacitor.isNativePlatform()) {
      void App.exitApp();
    } else if ((window as unknown as { cordova?: { plugins?: { backbutton?: { exitApp?: () => void } } } }).cordova?.plugins?.backbutton?.exitApp) {
      void ((window as unknown as { cordova: { plugins: { backbutton: { exitApp: () => void } } } }).cordova.plugins.backbutton.exitApp());
    } else if (window.electronAPI?.closeWindow) {
      window.electronAPI.closeWindow();
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    if (isFullscreen && currentImage) {
      previousFocusRef.current = document.activeElement as HTMLElement;
      const timer = setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => {
        previousFocusRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isFullscreen, currentImage]);

  useEffect(() => {
    const handler = () => {};
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, [isFullscreen]);

  if (isFullscreen && currentImage) {
    const imgSrc = apiClient.getImageUrl(currentImage);
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="SOP 展示"
        style={{
          position: 'fixed',
          width: '100vw',
          height: '100vh',
          background: '#000',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          zIndex: 9999,
          overflow: 'hidden',
        }}
        onClick={exitFullscreen}
      >
        <img
          src={imgSrc}
          alt={currentJob || ''}
          style={{
            width: '100vw',
            height: '100vh',
            objectFit: 'cover',
            objectPosition: 'center center',
          }}
        />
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

  if (mode === 'browse') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'system-ui, sans-serif', background: 'var(--bg-primary, #f5f5f5)' }}>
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
        <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px' }}>
          {results.length > 0 ? (
            <>
              <div style={{ color: '#666', marginBottom: 16, fontSize: 14 }}>
                找到 <strong>{results.length}</strong> 个结果
              </div>
              <ImageGrid results={results} onSelect={(r) => showImage(r.image_path || '', r.job_name)} />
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

  return (
    <div style={{
      display: 'flex', flexDirection: 'column',
      height: '100vh',
      background: '#0d1117',
      color: 'white', fontFamily: 'system-ui, sans-serif',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 24px', flexShrink: 0,
      }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.7)' }}>SOP 展示端</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4,
            padding: '6px 14px',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 8, fontSize: 12, color: '#94a3b8',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontFamily: 'monospace', color: '#fbbf24' }}>{uuid?.slice(0, 8) || '未知'}</span>
              <span style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.15)' }} />
              <span style={{ fontFamily: 'monospace', color: connected ? '#22c55e' : '#ef4444' }}>
                {connected ? '已连接' : '离线'}
              </span>
            </div>
            {apiError && !connected && (
              <div style={{ marginTop: 4, fontSize: 11, color: '#fca5a5' }}>
                {apiError}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowConfig(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '4px 12px',
              background: 'rgba(59,130,246,0.2)', color: '#93c5fd',
              border: '1px solid rgba(59,130,246,0.4)', borderRadius: 6,
              fontSize: 12, cursor: 'pointer',
            }}
            title="配置后端地址"
          >
            ⚙️ 配置
          </button>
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

      {showConfig && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000,
        }}>
          <div style={{
            background: '#1e293b', padding: 24, borderRadius: 12,
            width: 400, maxWidth: '90vw',
          }}>
            <h3 style={{ margin: '0 0 8px', color: 'white', fontSize: 18 }}>后端地址配置</h3>
            <p style={{ margin: '0 0 16px', color: '#94a3b8', fontSize: 13 }}>
              格式：IP:端口 或 完整URL
            </p>
            <input
              type="text"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="10.80.8.199:8765"
              style={{
                width: '100%', padding: '10px 12px',
                background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: 6, color: 'white', fontSize: 14,
                fontFamily: 'monospace', marginBottom: 12,
              }}
            />
            {connectionTestResult && (
              <div style={{
                padding: '8px 12px',
                background: 'rgba(255,255,255,0.05)',
                borderRadius: 6,
                marginBottom: 12,
                fontSize: 13,
                color: connectionTestResult.startsWith('✅') ? '#86efac' : '#fca5a5',
                whiteSpace: 'pre-wrap',
                fontFamily: 'monospace',
              }}>
                {connectionTestResult}
              </div>
            )}
            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={handleTestConnection}
                style={{
                  padding: '8px 16px',
                  background: 'rgba(59,130,246,0.2)', color: '#93c5fd',
                  border: '1px solid rgba(59,130,246,0.4)', borderRadius: 6,
                  fontSize: 13, cursor: 'pointer',
                }}
              >
                测试连接
              </button>
              <button
                type="button"
                onClick={() => setShowConfig(false)}
                style={{
                  padding: '8px 16px',
                  background: 'rgba(255,255,255,0.1)', color: 'white',
                  border: '1px solid rgba(255,255,255,0.2)', borderRadius: 6,
                  fontSize: 13, cursor: 'pointer',
                }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveConfig}
                style={{
                  padding: '8px 16px',
                  background: '#22c55e', color: 'white',
                  border: 'none', borderRadius: 6,
                  fontSize: 13, cursor: 'pointer', fontWeight: 600,
                }}
              >
                保存并重启
              </button>
            </div>
          </div>
        </div>
      )}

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

      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}>
        {/* 调试信息面板 */}
        {!connected && (
          <div style={{
            width: '100%', maxWidth: 500,
            padding: 16,
            background: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.3)',
            borderRadius: 8,
            marginBottom: 24,
            fontFamily: 'monospace',
            fontSize: 12,
            color: '#fca5a5',
            whiteSpace: 'pre-wrap',
          }}>
{debugInfo}
          </div>
        )}

        <img
          src={`${process.env.PUBLIC_URL || ''}/assets/hero-display.png`}
          alt=""
          style={{ width: 400, height: 'auto', marginBottom: 28, opacity: 0.9 }}
        />
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: '0 0 12px', color: 'white' }}>SOP 展示端</h1>
        <p style={{ color: '#94a3b8', marginBottom: 28, fontSize: 15 }}>
          等待中控端推送指令，或手动搜索浏览
        </p>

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
