/**
 * 自定义标题栏组件（用于 frameless Electron 窗口）
 * 使用 CSS -webkit-app-region: drag 使整个栏可拖动
 */
import React, { useState, useEffect } from 'react';

const styles = {
  bar: {
    height: 36,
    background: 'var(--bg-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 8px',
    WebkitAppRegion: 'drag',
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
    objectFit: 'contain',
  },
  controls: {
    display: 'flex',
    alignItems: 'center',
    gap: 2,
    WebkitAppRegion: 'no-drag',
  },
  btn: {
    width: 44,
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
};

export default function TitleBar({ title = 'SOP 中控端' }) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const check = async () => {
      if (window.electronAPI?.isMaximized) {
        setMaximized(await window.electronAPI.isMaximized());
      }
    };
    check();
    const interval = setInterval(check, 500);

    // 监听窗口最大化状态变化，立即更新图标
    const removeListener = window.electronAPI?.onMaximizeChange?.((isMax) => {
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
        <button type="button" style={styles.btn} onClick={minimize} title="最小化">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
            <rect x="1" y="5.5" width="10" height="1" />
          </svg>
        </button>
        <button type="button" style={styles.btn} onClick={toggleMax} title={maximized ? '还原' : '最大化'}>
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
          className="title-bar-btn-close"
          style={styles.btn}
          onClick={close}
          title="关闭"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
            <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" fill="none" />
          </svg>
        </button>
      </div>
    </div>
  );
}