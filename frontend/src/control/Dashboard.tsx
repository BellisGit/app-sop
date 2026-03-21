/**
 * 中控端 - 仪表盘主页
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../shared/context/AuthContext';
import { useTheme } from '../shared/context/ThemeContext';
import { useDevices, useDeviceCommands } from '../shared/hooks';
import SearchBox from '../shared/components/SearchBox';
import ImageGrid from '../shared/components/ImageGrid';
import apiClient from '../shared/api/client';

// ========== Toast 通知系统 ==========
interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

let _toastId = 0;
type ToastSetter = React.Dispatch<React.SetStateAction<ToastItem[]>>;
let _setToasts: ToastSetter | null = null;

function toast(message: string, type: ToastItem['type'] = 'info') {
  if (!_setToasts) return;
  const id = ++_toastId;
  _setToasts(prev => [...prev, { id, message, type }]);
  setTimeout(() => {
    _setToasts?.(prev => prev.filter(t => t.id !== id));
  }, 3000);
}

function ToastContainer() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  useEffect(() => { _setToasts = setToasts; return () => { _setToasts = null; }; }, []);

  if (toasts.length === 0) return null;
  return (
    <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {toasts.map(t => (
        <div key={t.id} style={{
          padding: '10px 18px', borderRadius: 8, fontSize: 14, fontWeight: 500,
          color: 'white', boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
          background: t.type === 'success' ? '#22c55e' : t.type === 'error' ? '#ef4444' : '#3b82f6',
          animation: 'slideInRight 0.2s ease',
        }}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ========== 推送日志 ==========
interface PushLogEntry {
  id: number;
  time: string;
  action: string;
  target: string;
  result: string;
  ok: boolean;
}
let _pushLogId = 0;

// SVG 图标
const IconDevice = () => (
  <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor">
    <rect x="2" y="2" width="12" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" fill="none" />
    <path d="M5 14h6M8 11v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);
const IconPush = () => (
  <img
    src={`${process.env.PUBLIC_URL || ''}/assets/push.svg`}
    alt=""
    style={{ width: 18, height: 18 }}
  />
);
const IconRefresh = () => (
  <img
    src={`${process.env.PUBLIC_URL || ''}/assets/refresh.svg`}
    alt="刷新"
    style={{ width: 14, height: 14 }}
  />
);
const IconSend = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
    <path d="M7 1l12 6-12 6V9L2 7l5-6V1z" stroke="currentColor" strokeWidth="1.2" fill="none" />
  </svg>
);
const IconDoc = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3">
    <rect x="2" y="1" width="8" height="12" rx="1" />
    <path d="M6 1V4h4" />
  </svg>
);
const IconCheck = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M2 6l3 3 5-5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconClear = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
    <path d="M3 3l8 8M11 3L3 11" strokeLinecap="round" />
  </svg>
);

// 作业联想输入组件
interface JobAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

function JobAutocomplete({ value, onChange, placeholder }: JobAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [show, setShow] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleChange = (v: string) => {
    onChange(v);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (v.length < 1) { setSuggestions([]); setShow(false); return; }
    timerRef.current = setTimeout(async () => {
      try {
        const data = await apiClient.suggest(v, 10);
        setSuggestions(data || []);
        setShow((data || []).length > 0);
      } catch { setSuggestions([]); }
    }, 200);
  };

  return (
    <div style={{ position: 'relative' }}>
      <label htmlFor="job-autocomplete-input" style={{ display: 'none' }}>作业名称</label>
      <input
        id="job-autocomplete-input"
        value={value}
        onChange={e => handleChange(e.target.value)}
        onFocus={() => { if (suggestions.length > 0) setShow(true); }}
        onBlur={() => setTimeout(() => setShow(false), 150)}
        placeholder={placeholder || '输入作业名称'}
        aria-label="作业名称"
        style={{
          width: '100%', padding: '8px 10px', fontSize: 14,
          border: '1px solid var(--border)', borderRadius: 6,
          background: 'var(--bg-primary)', color: 'var(--text-primary)',
          boxSizing: 'border-box', outline: 'none',
        }}
      />
      {show && suggestions.length > 0 && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4,
          background: 'var(--bg-secondary)', border: '1px solid var(--border)',
          borderRadius: 8, boxShadow: '0 8px 24px var(--shadow)',
          zIndex: 100, overflow: 'hidden',
        }}>
          {suggestions.map(s => (
            <div
              key={s}
              onMouseDown={() => { onChange(s); setShow(false); }}
              className="job-suggest-item"
              style={{
                padding: '8px 12px', cursor: 'pointer', fontSize: 13,
                color: 'var(--text-primary)', borderBottom: '1px solid var(--border)',
              }}
            >
              {s}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { devices, groups, loading: devLoading, fetchDevices, getDeviceStatus, groupFilter, setGroupFilter } = useDevices();
  const { sending, sendCommand, sendToAll } = useDeviceCommands();

  const [selectedDevices, setSelectedDevices] = useState<Set<string>>(new Set());
  const [showEdit, setShowEdit] = useState<Device | null>(null);
  const [editForm, setEditForm] = useState({ display_name: '', sequence_num: '', assigned_job: '', device_group: '' });

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState<SearchResult | null>(null);
  const [tab, setTab] = useState<'devices' | 'push'>('devices');
  const [pushTarget, setPushTarget] = useState<'all' | 'selected'>('all');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [jobInput, setJobInput] = useState('');
  const suggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pushLog, setPushLog] = useState<PushLogEntry[]>([]);
  const [confirmAction, setConfirmAction] = useState<null | { label: string; onConfirm: () => void }>(null);

  const addPushLog = useCallback((action: string, target: string, result: string, ok: boolean) => {
    const entry: PushLogEntry = {
      id: ++_pushLogId,
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      action, target, result, ok,
    };
    setPushLog(prev => [entry, ...prev].slice(0, 15));
  }, []);

  const getStatus = (d: Device) => getDeviceStatus(d.uuid);

  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    setSearchLoading(true);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(async () => {
      try {
        const data = await apiClient.searchHybrid(query);
        setResults(data || []);
      } catch { setResults([]); }
      setSearchLoading(false);
    }, 500);
  }, [query]);

  useEffect(() => {
    if (query.length < 1) { setSuggestions([]); setShowSuggestions(false); return; }
    if (suggestTimerRef.current) clearTimeout(suggestTimerRef.current);
    suggestTimerRef.current = setTimeout(async () => {
      try {
        const data = await apiClient.suggest(query, 10);
        setSuggestions(data || []);
        setShowSuggestions((data || []).length > 0);
      } catch { setSuggestions([]); }
    }, 200);
  }, [query]);

  const toggleDevice = (uuid: string) => {
    setSelectedDevices(prev => {
      const next = new Set(prev);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedDevices.size === devices.length) {
      setSelectedDevices(new Set());
    } else {
      setSelectedDevices(new Set(devices.map(d => d.uuid)));
    }
  };

  const selectedOnlineCount = devices.filter(d => selectedDevices.has(d.uuid) && getStatus(d) === 'online').length;

  const doPushImage = useCallback(async () => {
    if (!selectedImage) return;
    const payload = {
      image_path: selectedImage.image_path,
      job_name: selectedImage.job_name || '',
      page_num: selectedImage.page_num || 0,
    };
    try {
      if (pushTarget === 'all') {
        const res = await sendToAll('show_image', payload) as { online_count?: number; sent_count?: number };
        const msg = `已推送图片到 ${res?.sent_count ?? '?'}/${res?.online_count ?? '?'} 台在线设备`;
        toast(msg, 'success');
        addPushLog('推送图片', '所有设备', msg, true);
      } else {
        const uuids = [...selectedDevices];
        await Promise.all(uuids.map(uuid => sendCommand(uuid, 'show_image', payload)));
        const msg = `已推送图片到 ${uuids.length} 台设备`;
        toast(msg, 'success');
        addPushLog('推送图片', `已选 ${uuids.length} 台`, msg, true);
      }
    } catch (e) {
      const msg = `推送失败: ${(e as Error).message}`;
      toast(msg, 'error');
      addPushLog('推送图片', pushTarget === 'all' ? '所有设备' : `已选设备`, msg, false);
    }
    void fetchDevices();
  }, [selectedImage, pushTarget, selectedDevices, sendToAll, sendCommand, fetchDevices, addPushLog]);

  const handlePushImage = useCallback(() => {
    if (!selectedImage) return;
    if (pushTarget === 'all') {
      setConfirmAction({ label: `推送图片「${selectedImage.job_name} 第${selectedImage.page_num}页」到所有设备？`, onConfirm: () => void doPushImage() });
    } else {
      void doPushImage();
    }
  }, [selectedImage, pushTarget, doPushImage]);

  const doPushJob = useCallback(async (jobName: string) => {
    if (!jobName) return;
    const payload: Record<string, unknown> = { job_name: jobName };
    try {
      if (pushTarget === 'all') {
        const res = await sendToAll('show_job', payload) as { online_count?: number; sent_count?: number };
        const msg = `已推送「${jobName}」到 ${res?.sent_count ?? '?'}/${res?.online_count ?? '?'} 台在线设备`;
        toast(msg, 'success');
        addPushLog('推送作业', '所有设备', msg, true);
      } else {
        const uuids = [...selectedDevices];
        await Promise.all(uuids.map(uuid => sendCommand(uuid, 'show_job', payload)));
        const msg = `已推送「${jobName}」到 ${uuids.length} 台设备`;
        toast(msg, 'success');
        addPushLog('推送作业', `已选 ${uuids.length} 台`, msg, true);
      }
    } catch (e) {
      const msg = `推送失败: ${(e as Error).message}`;
      toast(msg, 'error');
      addPushLog('推送作业', pushTarget === 'all' ? '所有设备' : `已选设备`, msg, false);
    }
    void fetchDevices();
  }, [pushTarget, selectedDevices, sendToAll, sendCommand, fetchDevices, addPushLog]);

  const handlePushJob = useCallback((jobName: string) => {
    if (!jobName) return;
    if (pushTarget === 'all') {
      setConfirmAction({ label: `推送作业「${jobName}」到所有设备？`, onConfirm: () => void doPushJob(jobName) });
    } else {
      void doPushJob(jobName);
    }
  }, [pushTarget, doPushJob]);

  const doHandleClear = useCallback(async () => {
    try {
      if (pushTarget === 'all') {
        const res = await sendToAll('clear', {}) as { online_count?: number; sent_count?: number };
        const msg = `已清除 ${res?.sent_count ?? '?'}/${res?.online_count ?? '?'} 台在线设备的显示`;
        toast(msg, 'info');
        addPushLog('清除显示', '所有设备', msg, true);
      } else {
        const uuids = [...selectedDevices];
        await Promise.all(uuids.map(uuid => sendCommand(uuid, 'clear', {})));
        const msg = `已清除 ${uuids.length} 台设备的显示`;
        toast(msg, 'info');
        addPushLog('清除显示', `已选 ${uuids.length} 台`, msg, true);
      }
    } catch (e) {
      const msg = `清除失败: ${(e as Error).message}`;
      toast(msg, 'error');
      addPushLog('清除显示', pushTarget === 'all' ? '所有设备' : `已选设备`, msg, false);
    }
    void fetchDevices();
  }, [pushTarget, selectedDevices, sendToAll, sendCommand, fetchDevices, addPushLog]);

  const handleClear = useCallback(() => {
    if (pushTarget === 'all') {
      setConfirmAction({ label: '清除所有设备的显示内容？', onConfirm: () => void doHandleClear() });
    } else {
      void doHandleClear();
    }
  }, [pushTarget, doHandleClear]);

  return (
    <div style={{ display: 'flex', height: '100%', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', overflow: 'hidden', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      <ToastContainer />

      {/* 确认对话框 */}
      {confirmAction && (
        <div style={{ position: 'fixed', inset: 0, background: 'var(--overlay-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000 }}
          onClick={() => setConfirmAction(null)}>
          <div style={{ background: 'var(--bg-secondary)', borderRadius: 12, padding: '24px 28px', width: 360, boxShadow: '0 20px 40px var(--shadow-md)' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 20, color: 'var(--text-primary)' }}>{confirmAction.label}</div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setConfirmAction(null)}
                style={{ padding: '7px 16px', cursor: 'pointer', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 14 }}>
                取消
              </button>
              <button onClick={() => { confirmAction.onConfirm(); setConfirmAction(null); }}
                style={{ padding: '7px 16px', background: 'var(--accent)', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 14 }}>
                确认
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 侧边栏 */}
      <aside style={{ width: 220, background: 'var(--bg-secondary)', color: 'var(--text-primary)', display: 'flex', flexDirection: 'column', flexShrink: 0, borderRight: '1px solid var(--border)' }}>
        <div style={{ height: 48, padding: '0 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <img src={`${process.env.PUBLIC_URL || ''}/assets/logo-48x48.png`} alt="avatar"
            style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'contain', background: 'var(--bg-tertiary)', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{user?.username}</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>管理员</div>
          </div>
        </div>
        <nav style={{ flex: 1, padding: 0 }} role="tablist">
          {(['devices', 'push'] as const).map(t => (
            <button
              type="button"
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className="sidebar-nav-btn"
              style={{
                padding: '10px 16px', cursor: 'pointer',
                background: tab === t ? 'var(--accent)' : 'transparent',
                fontSize: 14, border: 'none', width: '100%',
                color: tab === t ? 'var(--text-inverse)' : 'var(--text-secondary)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14,
              }}>
              {t === 'devices' ? <><IconDevice />设备管理</> : <><IconPush />命令推送</>}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={logout}
          style={{
            padding: '12px 16px', cursor: 'pointer',
            borderTop: '1px solid var(--border)', borderBottom: 'none', borderLeft: 'none', borderRight: 'none',
            fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center',
            background: 'transparent', width: '100%', display: 'block',
          }}>
          退出登录
        </button>
      </aside>

      {/* 主内容 */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <header style={{ height: 48, padding: '0 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-secondary)', flexShrink: 0 }}>
          <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0, color: 'var(--text-primary)' }}>
            {tab === 'devices' ? '设备管理' : '命令推送'}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={() => void fetchDevices()} className="title-bar-btn" title="刷新"
              style={{ background: 'transparent', color: 'var(--text-primary)', width: 46, height: 48 }}>
              <IconRefresh />
            </button>
          </div>
        </header>

        <div style={{ flex: 1, overflow: 'auto', padding: 10, background: 'var(--bg-primary)' }}>
          {tab === 'devices' && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12, justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  已选 {selectedDevices.size} 台（在线 {selectedOnlineCount} 台）
                </span>
                <button onClick={() => { setTab('push'); }}
                  disabled={selectedDevices.size === 0}
                  style={{ padding: '4px 12px', cursor: selectedDevices.size === 0 ? 'not-allowed' : 'pointer', fontSize: 12, background: selectedDevices.size === 0 ? 'var(--bg-tertiary)' : 'var(--accent)', border: 'none', borderRadius: 6, color: selectedDevices.size === 0 ? 'var(--text-secondary)' : 'white', opacity: selectedDevices.size === 0 ? 0.6 : 1 }}>
                  <IconPush /> 推送内容
                </button>
              </div>

              {/* 分组筛选 */}
              {groups.length > 0 && (
                <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>分组:</span>
                  <button
                    onClick={() => setGroupFilter('')}
                    style={{
                      padding: '3px 10px', cursor: 'pointer', fontSize: 12,
                      background: groupFilter === '' ? 'var(--accent)' : 'var(--bg-tertiary)',
                      border: '1px solid ' + (groupFilter === '' ? 'var(--accent)' : 'var(--border)'),
                      borderRadius: 20, color: groupFilter === '' ? 'white' : 'var(--text-primary)',
                    }}>
                    全部
                  </button>
                  {groups.map(g => (
                    <button
                      key={g}
                      onClick={() => setGroupFilter(g)}
                      style={{
                        padding: '3px 10px', cursor: 'pointer', fontSize: 12,
                        background: groupFilter === g ? 'var(--accent)' : 'var(--bg-tertiary)',
                        border: '1px solid ' + (groupFilter === g ? 'var(--accent)' : 'var(--border)'),
                        borderRadius: 20, color: groupFilter === g ? 'white' : 'var(--text-primary)',
                      }}>
                      {g}
                    </button>
                  ))}
                </div>
              )}
              <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, border: '1px solid var(--border)', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-tertiary)' }}>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500, width: 48 }}>
                        <input type="checkbox" checked={selectedDevices.size === devices.length && devices.length > 0}
                          onChange={toggleAll} style={{ cursor: 'pointer', width: 16, height: 16 }} />
                      </th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>UUID</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>状态</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>名称</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>分组</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>序号</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>当前显示</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devices.map(d => (
                      <tr key={d.id} style={{ borderBottom: '1px solid var(--border)', background: selectedDevices.has(d.uuid) ? 'var(--accent-light)' : 'transparent' }}>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <input type="checkbox" checked={selectedDevices.has(d.uuid)}
                            onChange={() => toggleDevice(d.uuid)} style={{ cursor: 'pointer', width: 16, height: 16 }} />
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center', fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)' }}>{d.uuid.slice(0, 8)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: getStatus(d) === 'online' ? '#22c55e' : '#94a3b8', marginRight: 8 }} />
                          {getStatus(d) === 'online' ? '在线' : '离线'}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center', color: 'var(--text-primary)' }}>{d.display_name || '-'}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          {d.device_group ? (
                            <span style={{ display: 'inline-block', padding: '2px 8px', background: 'var(--accent)', color: 'white', borderRadius: 4, fontSize: 12 }}>
                              {d.device_group}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center', color: 'var(--text-primary)' }}>{d.sequence_num || '-'}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          {d.current_job ? (
                            <span style={{ display: 'inline-block', padding: '2px 8px', background: 'var(--accent)', color: 'white', borderRadius: 4, fontSize: 12 }}>
                              {d.current_job}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <button onClick={() => { setShowEdit(d); setEditForm({ display_name: d.display_name || '', sequence_num: d.sequence_num || '', assigned_job: d.assigned_jobs || '', device_group: d.device_group || '' }); }}
                            style={{ padding: '4px 10px', cursor: 'pointer', fontSize: 12, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)' }}>
                            编辑
                          </button>
                        </td>
                      </tr>
                    ))}
                    {devices.length === 0 && (
                      <tr><td colSpan={8} style={{ padding: '40px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>该分组暂无设备</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'push' && (
            <div style={{ display: 'flex', gap: 24 }}>
              {/* 左侧：搜索 */}
              <div style={{ flex: 1 }}>
                <div style={{ marginBottom: 16 }}>
                  <SearchBox query={query} onChange={setQuery}
                    suggestions={suggestions} showSuggestions={showSuggestions}
                    onSelectSuggestion={(s) => { setQuery(s); setShowSuggestions(false); }}
                    onClearSuggestions={() => { setSuggestions([]); setShowSuggestions(false); }}
                    onShowSuggestionsChange={setShowSuggestions}
                    loading={searchLoading} />
                </div>
                {query && (
                  <div style={{ marginBottom: 12, color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 12 }}>
                    搜索 "{query}" 的结果
                    <button onClick={() => { setQuery(''); setSelectedImage(null); }}
                      style={{ padding: '2px 8px', cursor: 'pointer', fontSize: 12, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text-secondary)' }}>
                      清除
                    </button>
                  </div>
                )}
                <ImageGrid results={results} onSelect={setSelectedImage} selectable selected={selectedImage} />
              </div>

              {/* 右侧：推送控制 */}
              <div style={{ width: 300, borderLeft: '1px solid var(--border)', paddingLeft: 24 }}>
                <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 16, color: 'var(--text-primary)' }}>推送设置</h3>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', marginBottom: 6, fontSize: 13, color: 'var(--text-secondary)' }}>推送目标</label>
                  <select value={pushTarget} onChange={e => setPushTarget(e.target.value as 'all' | 'selected')}
                    style={{ width: '100%', padding: '8px 10px', fontSize: 13, border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-secondary)', color: 'var(--text-primary)', boxSizing: 'border-box' }}>
                    <option value="all">所有设备</option>
                    <option value="selected" disabled={selectedDevices.size === 0}>已选择的设备</option>
                  </select>
                  {pushTarget === 'selected' && (
                    <div style={{ marginTop: 6, fontSize: 12, color: selectedOnlineCount > 0 ? 'var(--accent)' : 'var(--text-secondary)' }}>
                      已选 {selectedDevices.size} 台（在线 {selectedOnlineCount} 台）
                    </div>
                  )}
                </div>

                {selectedImage && (
                  <div style={{ marginBottom: 16, padding: 12, background: 'var(--accent-light)', borderRadius: 8, border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8, color: 'var(--text-primary)' }}>
                      已选: {selectedImage.job_name} 第{selectedImage.page_num}页
                    </div>
                    <button onClick={handlePushImage} disabled={sending || (pushTarget === 'selected' && selectedDevices.size === 0)}
                      style={{
                        width: '100%', padding: '10px', background: sending ? 'var(--text-secondary)' : 'var(--accent)',
                        color: 'white', border: 'none', borderRadius: 6, cursor: sending ? 'not-allowed' : 'pointer', fontSize: 14,
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                      }}>
                      <IconSend /> 推送图片
                    </button>
                  </div>
                )}

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', marginBottom: 6, fontSize: 13, color: 'var(--text-secondary)' }}>推送作业名</label>
                  <JobAutocomplete value={jobInput} onChange={setJobInput} placeholder="输入或选择作业名称" />
                  {jobInput && (
                    <button onClick={() => handlePushJob(jobInput)}
                      disabled={sending || (pushTarget === 'selected' && selectedDevices.size === 0)}
                      style={{
                        width: '100%', marginTop: 8, padding: '8px', background: 'var(--accent)', color: 'white',
                        border: 'none', borderRadius: 6, cursor: sending ? 'not-allowed' : 'pointer', fontSize: 14,
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                      }}>
                      <IconDoc /> 推送 "{jobInput}"
                    </button>
                  )}
                </div>

                <button onClick={handleClear} disabled={sending}
                  style={{
                    width: '100%', padding: '8px', background: 'transparent',
                    border: '1px solid var(--border)', borderRadius: 6,
                    color: 'var(--text-secondary)', cursor: sending ? 'not-allowed' : 'pointer', fontSize: 13,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    opacity: sending ? 0.5 : 1,
                  }}>
                  <IconClear /> 清除显示
                </button>

                {/* 推送日志 */}
                {pushLog.length > 0 && (
                  <div style={{ marginTop: 20 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                      <span>推送记录</span>
                      <button onClick={() => setPushLog([])}
                        style={{ fontSize: 11, color: 'var(--text-secondary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                        清空
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
                      {pushLog.map(entry => (
                        <div key={entry.id} style={{
                          padding: '6px 10px', borderRadius: 6, fontSize: 12,
                          background: entry.ok ? 'var(--accent-light)' : 'rgba(239,68,68,0.08)',
                          border: `1px solid ${entry.ok ? 'var(--border)' : 'rgba(239,68,68,0.2)'}`,
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                            <span style={{ fontWeight: 600, color: entry.ok ? 'var(--accent)' : '#ef4444' }}>{entry.action}</span>
                            <span style={{ color: 'var(--text-secondary)' }}>{entry.time}</span>
                          </div>
                          <div style={{ color: 'var(--text-secondary)' }}>{entry.result}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* 编辑设备弹窗 */}
      {showEdit && (
        <div style={{ position: 'fixed', inset: 0, background: 'var(--overlay-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }} onClick={() => setShowEdit(null)}>
          <div style={{ background: 'var(--bg-secondary)', borderRadius: 12, padding: 28, width: 440, boxShadow: '0 20px 40px var(--shadow-md)' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 20px', fontSize: 17, fontWeight: 600, color: 'var(--text-primary)' }}>编辑设备</h3>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13, color: 'var(--text-secondary)' }}>显示名称</label>
              <input value={editForm.display_name}
                onChange={e => setEditForm(f => ({ ...f, display_name: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid var(--border)', borderRadius: 6, boxSizing: 'border-box', background: 'var(--bg-primary)', color: 'var(--text-primary)' }} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13, color: 'var(--text-secondary)' }}>序号</label>
              <input value={editForm.sequence_num}
                onChange={e => setEditForm(f => ({ ...f, sequence_num: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid var(--border)', borderRadius: 6, boxSizing: 'border-box', background: 'var(--bg-primary)', color: 'var(--text-primary)' }} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13, color: 'var(--text-secondary)' }}>分组</label>
              <input value={editForm.device_group}
                onChange={e => setEditForm(f => ({ ...f, device_group: e.target.value }))}
                placeholder="如：二楼、三楼、四楼"
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid var(--border)', borderRadius: 6, boxSizing: 'border-box', background: 'var(--bg-primary)', color: 'var(--text-primary)' }} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13, color: 'var(--text-secondary)' }}>
                固定显示作业 <span style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 400 }}>（设备待机时默认显示）</span>
              </label>
              <JobAutocomplete value={editForm.assigned_job}
                onChange={v => setEditForm(f => ({ ...f, assigned_job: v }))} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setShowEdit(null)}
                style={{ padding: '8px 16px', cursor: 'pointer', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 14 }}>
                取消
              </button>
              <button onClick={async () => {
                await apiClient.updateDevice(showEdit.id, {
                  display_name: editForm.display_name,
                  sequence_num: editForm.sequence_num,
                  assigned_job: editForm.assigned_job,
                  device_group: editForm.device_group,
                });
                setShowEdit(null);
                void fetchDevices();
              }}
                style={{ padding: '8px 16px', background: 'var(--accent)', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 14 }}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
