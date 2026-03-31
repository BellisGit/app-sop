/**
 * 展示端 - 自动登录 + 全屏展示 + PDF 浏览
 */
import React, { useState, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { DisplayProvider, useDisplay } from '../shared/context/DisplayContext';
import LoginPage from './LoginPage';
import { useSearch } from '../shared/hooks';
import apiClient from '../shared/api/client';
import { downloadAndInstall, formatSize } from '../services/ota.service';
import SearchBox from '../shared/components/SearchBox';
import DisplayImageGrid from '../shared/components/DisplayImageGrid';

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
const IconPrev = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <path d="M12 4l-6 6 6 6" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);
const IconNext = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <path d="M8 4l6 6-6 6" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);
const IconClipboard = ({ size = 48 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="8" y="6" width="32" height="36" rx="4"/>
    <path d="M16 6V12a8 8 0 0116 0V6"/>
    <path d="M24 22v10M19 27h10" strokeLinecap="round"/>
  </svg>
);
const IconPdf = () => (
  <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#94a3b8" strokeWidth="1.5">
    <rect x="6" y="2" width="22" height="30" rx="3"/>
    <path d="M6 8h22M12 14h10M12 20h8" strokeLinecap="round"/>
    <path d="M28 24l6 6v8a2 2 0 01-2 2H10a2 2 0 01-2-2V8a2 2 0 012-2h16" strokeLinecap="round"/>
  </svg>
);

// 从 PDF URL 下载并返回第一页图片的 dataURL
async function fetchPdfPreview(pdfUrl: string, apiBaseUrl: string): Promise<string | null> {
  try {
    // 如果是相对路径，拼上 API 基础地址
    const fullUrl = pdfUrl.startsWith('http') ? pdfUrl : `${apiBaseUrl}${pdfUrl.startsWith('/') ? '' : '/'}${pdfUrl}`;
    const resp = await fetch(fullUrl);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    // 返回 blob URL（WebView 会直接渲染 PDF）
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

function DisplayContent() {
  const { connected, currentImage, currentJob, isFullscreen, showImage, exitFullscreen, uuid, pendingUpdate, setPendingUpdate, apiError, isLoggedIn, loginData, onLogin, logout } = useDisplay();
  const { query, setQuery, results, loading, suggestions, showSuggestions, selectSuggestion } = useSearch();
  const [mode, setMode] = useState<'idle' | 'browse'>('idle');
  const [pdfViewerSrc, setPdfViewerSrc] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  // 多页浏览状态
  const [browseAllPages, setBrowseAllPages] = useState<SearchResult[]>([]);
  const [browsePageIndex, setBrowsePageIndex] = useState(0);

  // 触摸滑动翻页
  const touchStartY = useRef<number | null>(null);
  const SWIPE_THRESHOLD = 50;

  // 退出全屏浏览（同时清理多页状态）
  const exitBrowseFullscreen = () => {
    console.log('[Display] 退出全屏, currentImage:', currentImage);
    setBrowseAllPages([]);
    setBrowsePageIndex(0);
    exitFullscreen();
  };

  // 键盘翻页支持（仅在全屏浏览模式有效）
  useEffect(() => {
    if (!isFullscreen || !currentImage || browseAllPages.length === 0) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setBrowsePageIndex(i => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        setBrowsePageIndex(i => Math.min(browseAllPages.length - 1, i + 1));
      } else if (e.key === 'Escape') {
        exitBrowseFullscreen();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isFullscreen, currentImage, browseAllPages]);

  // 监听来自 DisplayContext 的 PDF 推送事件（带超时和重试）
  useEffect(() => {
    const handler = async (e: Event) => {
      const { pdfUrl, jobName } = (e as CustomEvent<{ pdfUrl: string; jobName: string }>).detail;
      setPdfLoading(true);
      setPdfViewerSrc(null);

      // 带 10 秒超时的 fetch
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 10000);

      let srcToSet: string | null = null;
      try {
        const resp = await fetch(pdfUrl, { signal: ctrl.signal as AbortSignal });
        clearTimeout(timeout);
        if (resp.ok) {
          const blob = await resp.blob();
          srcToSet = URL.createObjectURL(blob);
        } else {
          console.error('[PDF] 下载失败 HTTP', resp.status, pdfUrl);
        }
      } catch (err) {
        clearTimeout(timeout);
        console.error('[PDF] 下载异常', (err as Error).message, pdfUrl);
      }

      if (srcToSet) {
        setPdfViewerSrc(srcToSet);
      } else {
        // 下载失败：降级为直接用 URL 加载（由 iframe 自己处理网络请求）
        setPdfViewerSrc(pdfUrl);
      }
      setPdfLoading(false);
    };
    window.addEventListener('sop:showPdf', handler);
    return () => window.removeEventListener('sop:showPdf', handler);
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      const { pages } = (e as CustomEvent<{ pages: SearchResult[] }>).detail;
      const normalizedPages = (pages || []).slice().sort((a, b) => (a.page_num || 0) - (b.page_num || 0));
      setPdfViewerSrc(null);
      setBrowseAllPages(normalizedPages);
      setBrowsePageIndex(0);
    };
    window.addEventListener('sop:showPages', handler);
    return () => window.removeEventListener('sop:showPages', handler);
  }, []);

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

  // PDF 全屏展示（推送的 SOP）
  if (isFullscreen && pdfViewerSrc) {
    return (
      <div
        style={{
          position: 'fixed', top: 0, left: 0,
          width: '100vw', height: '100vh',
          background: '#000',
          cursor: 'pointer', zIndex: 9999,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
        onClick={() => {
          if (pdfViewerSrc.startsWith('blob:')) URL.revokeObjectURL(pdfViewerSrc);
          setPdfViewerSrc(null);
          exitFullscreen();
        }}
      >
        {/* 加载遮罩：fetch 期间显示 */}
        {pdfLoading && (
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.7)', zIndex: 10, flexDirection: 'column', gap: 12,
          }}>
            <div style={{ color: 'white', fontSize: 18 }}>正在加载 SOP...</div>
            <div style={{ color: '#64748b', fontSize: 13 }}>{currentJob}</div>
          </div>
        )}
        <iframe
          src={pdfViewerSrc}
          title={currentJob || 'SOP'}
          style={{ width: '100%', height: '100%', border: 'none', zIndex: 1 }}
          onLoad={() => setPdfLoading(false)}
          onError={() => { setPdfLoading(false); console.error('[PDF] iframe 加载失败'); }}
        />
        <div style={{
          position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(0,0,0,0.6)', color: 'white', padding: '8px 20px', borderRadius: 20,
          fontSize: 14, pointerEvents: 'none',
        }}>
          {currentJob || 'SOP 展示端'} · 点击或按 ESC 退出
        </div>
      </div>
    );
  }

  // 图片全屏展示（浏览模式预览，支持多页翻页）
  if (isFullscreen && currentImage) {
    const isMultiPage = browseAllPages.length > 1;
    const currentPage = browseAllPages[browsePageIndex] || null;
    const imgSrc = apiClient.getImageUrl(
      currentPage?.image_url || currentPage?.image_path || currentImage
    );

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="SOP 预览"
        style={{
          position: 'fixed', top: 0, left: 0,
          width: '100vw', height: '100vh',
          background: '#000', cursor: 'pointer', zIndex: 9999,
          userSelect: 'none',
        }}
        onClick={isMultiPage ? undefined : exitBrowseFullscreen}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          if (touchStartY.current === null) return;
          const deltaY = touchStartY.current - e.changedTouches[0].clientY;
          touchStartY.current = null;
          if (!isMultiPage) return;
          if (deltaY > SWIPE_THRESHOLD) {
            // 向上滑 → 下一页
            e.stopPropagation();
            setBrowsePageIndex(i => Math.min(browseAllPages.length - 1, i + 1));
          } else if (deltaY < -SWIPE_THRESHOLD) {
            // 向下滑 → 上一页
            e.stopPropagation();
            setBrowsePageIndex(i => Math.max(0, i - 1));
          }
        }}
      >
        {/* 图片区域：点击边缘区域翻页 */}
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={exitBrowseFullscreen}
        >
          <img
            src={imgSrc}
            alt={currentJob || 'SOP 预览'}
            draggable={false}
            onClick={() => { console.log('[Display] img onClick'); exitBrowseFullscreen(); }}
            style={{
              width: '100vw',
              height: '100vh',
              objectFit: 'fill',
              cursor: 'pointer',
            }}
          />
        </div>

        {/* 左侧翻页区 */}
        {isMultiPage && browsePageIndex > 0 && (
          <div
            style={{
              position: 'fixed', top: 0, left: 0, width: '25%', height: '100%',
              display: 'flex', alignItems: 'center', justifyContent: 'flex-start',
              paddingLeft: 16, zIndex: 10001, cursor: 'pointer',
            }}
            onClick={(e) => { e.stopPropagation(); setBrowsePageIndex(i => i - 1); }}
          >
            <button style={{
              background: 'rgba(0,0,0,0.55)', color: 'white',
              border: 'none', borderRadius: '50%', width: 48, height: 48,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', fontSize: 18,
            }}>
              <IconPrev />
            </button>
          </div>
        )}

        {/* 右侧翻页区 */}
        {isMultiPage && browsePageIndex < browseAllPages.length - 1 && (
          <div
            style={{
              position: 'fixed', top: 0, right: 0, width: '25%', height: '100%',
              display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
              paddingRight: 16, zIndex: 10001, cursor: 'pointer',
            }}
            onClick={(e) => { e.stopPropagation(); setBrowsePageIndex(i => i + 1); }}
          >
            <button style={{
              background: 'rgba(0,0,0,0.55)', color: 'white',
              border: 'none', borderRadius: '50%', width: 48, height: 48,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', fontSize: 18,
            }}>
              <IconNext />
            </button>
          </div>
        )}

        {/* 页码指示器 */}
        {isMultiPage && (
          <div style={{
            position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
            background: 'rgba(0,0,0,0.6)', color: 'white',
            padding: '6px 20px', borderRadius: 20,
            fontSize: 14, zIndex: 10001,
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <button
              onClick={(e) => { e.stopPropagation(); setBrowsePageIndex(i => i - 1); }}
              disabled={browsePageIndex === 0}
              style={{
                background: 'rgba(255,255,255,0.15)', color: 'white',
                border: 'none', borderRadius: '50%', width: 32, height: 32,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: browsePageIndex === 0 ? 'default' : 'pointer', opacity: browsePageIndex === 0 ? 0.3 : 1,
              }}
            >
              <IconPrev />
            </button>
            <span style={{ minWidth: 80, textAlign: 'center' }}>
              {browsePageIndex + 1} / {browseAllPages.length}
            </span>
            <button
              onClick={(e) => { e.stopPropagation(); setBrowsePageIndex(i => i + 1); }}
              disabled={browsePageIndex === browseAllPages.length - 1}
              style={{
                background: 'rgba(255,255,255,0.15)', color: 'white',
                border: 'none', borderRadius: '50%', width: 32, height: 32,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: browsePageIndex === browseAllPages.length - 1 ? 'default' : 'pointer', opacity: browsePageIndex === browseAllPages.length - 1 ? 0.3 : 1,
              }}
            >
              <IconNext />
            </button>
          </div>
        )}

        {/* 底部提示 */}
        <div style={{
          position: 'fixed', bottom: isMultiPage ? 72 : 20, left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(0,0,0,0.6)', color: 'white', padding: '8px 20px', borderRadius: 20,
          fontSize: 14, pointerEvents: 'none',
        }}>
          {currentJob || 'SOP 预览'}
          {currentPage && currentPage.page_num && (
            <span style={{ marginLeft: 8, opacity: 0.7 }}>第{currentPage.page_num}页</span>
          )}
          {!isMultiPage ? ' · 点击或按 ESC 退出' : ' · 上滑/下滑翻页'}
        </div>
      </div>
    );
  }

  if (mode === 'browse') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'system-ui, sans-serif', background: '#0d1117' }}>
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
              onSelectSuggestion={async (s) => {
                  const searchResults = await selectSuggestion(s);
                  if (searchResults && searchResults.length > 0) {
                    // 取第一页作为预览
                    const sorted = [...searchResults].sort((a, b) => (a.page_num || 0) - (b.page_num || 0));
                    const first = sorted.find(r => r.job_name) || sorted[0];
                    showImage(first.image_url || first.image_path || '', first.job_name);
                    setBrowseAllPages(sorted);
                    setBrowsePageIndex(sorted.indexOf(first));
                  }
              }}
              onClearSuggestions={() => {}}
              onShowSuggestionsChange={() => {}}
              loading={loading}
              enableVoice={true}
              asrPort={8766}
              showClear={true}
            />
          </div>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px' }}>
          {results.length > 0 ? (
            <>
              <div style={{ color: '#64748b', marginBottom: 20, fontSize: 14 }}>
                找到 <strong style={{ color: '#94a3b8' }}>{results.length}</strong> 个页面，
                按 PDF 合并为 <strong style={{ color: '#94a3b8' }}>
                  {[...new Set(results.map(r => r.pdf_path || r.image_path))].length}
                </strong> 个 SOP
              </div>
              <DisplayImageGrid
                results={results}
                onSelect={(r) => {
                  const firstPage = r.allPages?.[0] || r;
                  showImage(firstPage.image_url || firstPage.image_path || '', r.job_name);
                  setBrowseAllPages(r.allPages || []);
                  setBrowsePageIndex(0);
                }}
              />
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

  // 未登录 → 显示登录页
  if (!isLoggedIn) {
    return <LoginPage onLogin={onLogin} />;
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
          {isLoggedIn && loginData ? (
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4,
              padding: '6px 14px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 8, fontSize: 12, color: '#94a3b8',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontFamily: 'monospace', color: '#fbbf24' }}>{loginData.deviceNumber}</span>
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
          ) : null}
          {isLoggedIn ? (
            <button
              type="button"
              onClick={logout}
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                padding: '4px 12px',
                background: 'rgba(239,68,68,0.2)', color: '#fca5a5',
                border: '1px solid rgba(239,68,68,0.4)', borderRadius: 6,
                fontSize: 12, cursor: 'pointer',
              }}
              title="退出登录"
            >
              <IconExit /> 退出登录
            </button>
          ) : (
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
          )}
        </div>
      </div>

      {pendingUpdate && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '8px 24px', flexShrink: 0,
          background: 'rgba(34,197,94,0.15)',
          borderBottom: '1px solid rgba(34,197,94,0.3)',
          color: '#86efac', fontSize: 13,
        }}>
          <span style={{ flex: 1 }}>
            发现新版本 <strong>{pendingUpdate.displayVersion || pendingUpdate.version}</strong>
            {pendingUpdate.size ? ` (${formatSize(pendingUpdate.size)})` : ''}
            {pendingUpdate.note ? ` — ${pendingUpdate.note}` : ''}
          </span>
          <button
            type="button"
            onClick={async () => {
              // 立即清除 pendingUpdate，避免重复弹窗
              setPendingUpdate(null);
              try {
                // 传入服务器版本号，downloadAndInstall 会保存到 localStorage
                await downloadAndInstall(pendingUpdate.downloadUrl, pendingUpdate.version);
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
