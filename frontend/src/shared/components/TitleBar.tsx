/**
 * 自定义标题栏组件（用于 frameless Electron 窗口）
 * 使用 CSS -webkit-app-region: drag 使整个栏可拖动
 */
import React, { useState, useEffect } from 'react';
import { useTheme } from '../context/ThemeContext';

// Extended CSS properties to include webkit app region
type ExtendedCSSProps = React.CSSProperties & { webkitAppRegion?: 'drag' | 'no-drag' };

const styles: Record<string, ExtendedCSSProps> = {
  bar: {
    height: 36,
    background: 'var(--bg-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0',
    webkitAppRegion: 'drag',
    userSelect: 'none',
    flexShrink: 0,
    borderBottom: '1px solid var(--border)',
  },
  logoArea: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 4,
  },
  logo: {
    width: 20,
    height: 20,
    borderRadius: 4,
    objectFit: 'contain' as const,
  },
  controls: {
    display: 'flex',
    alignItems: 'center',
    gap: 2,
    webkitAppRegion: 'no-drag',
    paddingRight: 0,
  },
  windowControls: {
    display: 'flex',
    alignItems: 'center',
    gap: 2,
  },
  btn: {
    width: 46,
    height: 36,
    border: 'none',
    borderRadius: 4,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 14,
    transition: 'background 0.15s',
    background: 'transparent',
    color: 'var(--text-primary)',
    padding: 0,
  },
  themeBtn: {
    width: 46,
    height: 36,
    border: 'none',
    borderRadius: 4,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 14,
    transition: 'background 0.15s',
    background: 'transparent',
    color: 'var(--text-primary)',
    padding: 0,
    marginRight: 2,
  },
};

interface TitleBarProps {
  title?: string;
}

export default function TitleBar({ title = 'SOP 中控端' }: TitleBarProps) {
  const [maximized, setMaximized] = useState(false);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    const check = async () => {
      if (window.electronAPI?.isMaximized) {
        setMaximized(await window.electronAPI.isMaximized());
      }
    };
    check();
    const interval = setInterval(check, 500);

    const removeListener = window.electronAPI?.onMaximizeChange?.((isMax: boolean) => {
      setMaximized(isMax);
    });

    return () => {
      clearInterval(interval);
      removeListener?.();
    };
  }, []);

  const minimize = () => window.electronAPI?.minimizeWindow?.();
  const toggleMax = async () => {
    await window.electronAPI?.maximizeWindow?.();
    if (window.electronAPI?.isMaximized) {
      setMaximized(await window.electronAPI.isMaximized());
    }
  };
  const close = () => window.electronAPI?.closeWindow?.();

  return (
    <div style={styles.bar}>
      <div style={styles.logoArea}>
        <img
          src={`${process.env.PUBLIC_URL || ''}/assets/logo-24x24.png`}
          alt="SOP"
          style={styles.logo}
        />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--title-text)', letterSpacing: '0.5px' }}>{title}</span>
      </div>
      <div style={styles.controls}>
        <button
          type="button"
          className="title-bar-btn"
          onClick={toggleTheme}
          title={`切换到${theme === 'dark' ? '亮色' : '暗色'}模式`}
        >
          {theme === 'dark' ? (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
              <circle cx="7" cy="7" r="2.5" />
              <path d="M7 1v1.5M7 11.5V13M1 7h1.5M11.5 7H13M2.93 2.93l1.06 1.06M10.01 10.01l1.06 1.06M2.93 11.07l1.06-1.06M10.01 3.99l1.06-1.06" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M12 8.5A5.5 5.5 0 0 1 5.5 2a5 5 0 1 0 6.5 6.5z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        <div style={styles.windowControls}>
          <button type="button" className="title-bar-btn" onClick={minimize} title="最小化">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
              <rect x="1" y="5.5" width="10" height="1" />
            </svg>
          </button>
          <button type="button" className="title-bar-btn" onClick={toggleMax} title={maximized ? '还原' : '最大化'}>
            {maximized ? (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
                <path d="M3 1h8v8h-2v2H1V3h2V1zm1 1v1h5v5h1V2H4zm-2 3v5h5V5H2z" />
              </svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
                <rect x="1.5" y="1.5" width="9" height="9" stroke="currentColor" strokeWidth="1" fill="none" />
              </svg>
            )}
          </button>
          <button
            type="button"
            className="title-bar-btn title-bar-btn-close"
            onClick={close}
            title="关闭"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
              <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" fill="none" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
