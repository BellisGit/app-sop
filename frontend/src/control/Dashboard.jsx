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

// SVG 图标
const IconDevice = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <rect x="2" y="2" width="12" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" fill="none" />
    <path d="M5 14h6M8 11v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);
const IconPush = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <path d="M8 2l4 5H4l4-5z" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinejoin="round" />
    <path d="M8 7v6M5 10l3 3 3-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconRefresh = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M11.5 6.5a5 5 0 1 1-1.18-3.18" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M9.5 1.5v2h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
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
const IconSun = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
    <circle cx="7" cy="7" r="2.5" />
    <path d="M7 1v1.5M7 11.5V13M1 7h1.5M11.5 7H13M2.93 2.93l1.06 1.06M10.01 10.01l1.06 1.06M2.93 11.07l1.06-1.06M10.01 3.99l1.06-1.06" strokeLinecap="round" />
  </svg>
);
const IconMoon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
    <path d="M12 8.5A5.5 5.5 0 0 1 5.5 2a5 5 0 1 0 6.5 6.5z" strokeLinecap="round" strokeLinejoin="round" />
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
function JobAutocomplete({ value, onChange, placeholder }) {
  const [suggestions, setSuggestions] = useState([]);
  const [show, setShow] = useState(false);
  const timerRef = useRef(null);

  const handleChange = (v) => {
    onChange(v);
    clearTimeout(timerRef.current);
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
  const { devices, loading: devLoading, fetchDevices, getDeviceStatus } = useDevices();
  const { sending, sendCommand, sendToAll } = useDeviceCommands();

  // 设备多选
  const [selectedDevices, setSelectedDevices] = useState(new Set());
  const [showEdit, setShowEdit] = useState(null);
  const [editForm, setEditForm] = useState({});

  // 推送相关
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [tab, setTab] = useState('devices');
  const [pushTarget, setPushTarget] = useState('all'); // 'all' | 'selected'
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [jobInput, setJobInput] = useState('');
  const suggestTimerRef = useRef(null);
  const searchTimerRef = useRef(null);

  const getStatus = (d) => getDeviceStatus(d.uuid);

  // 搜索
  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    setSearchLoading(true);
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(async () => {
      try {
        const data = await apiClient.searchHybrid(query);
        setResults(data || []);
      } catch { setResults([]); }
      setSearchLoading(false);
    }, 500);
  }, [query]);

  // 联想
  useEffect(() => {
    if (query.length < 1) { setSuggestions([]); setShowSuggestions(false); return; }
    clearTimeout(suggestTimerRef.current);
    suggestTimerRef.current = setTimeout(async () => {
      try {
        const data = await apiClient.suggest(query, 10);
        setSuggestions(data || []);
        setShowSuggestions((data || []).length > 0);
      } catch { setSuggestions([]); }
    }, 200);
  }, [query]);

  const toggleDevice = (uuid) => {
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

  const handlePushImage = async () => {
    if (!selectedImage) return;
    const payload = {
      image_path: selectedImage.image_path,
      job_name: selectedImage.job_name || '',
      page_num: selectedImage.page_num || 0,
    };
    if (pushTarget === 'all') {
      await sendToAll('show_image', payload);
      alert('已推送到所有在线设备');
    } else {
      const uuids = [...selectedDevices];
      await Promise.all(uuids.map(uuid => sendCommand(uuid, 'show_image', payload)));
      alert(`已推送到 ${uuids.length} 台设备`);
    }
    fetchDevices();
  };

  const handlePushJob = async (jobName) => {
    if (!jobName) return;
    const payload = { job_name: jobName };
    if (pushTarget === 'all') {
      await sendToAll('show_job', payload);
      alert('已推送到所有在线设备');
    } else {
      const uuids = [...selectedDevices];
      await Promise.all(uuids.map(uuid => sendCommand(uuid, 'show_job', payload)));
      alert(`已推送到 ${uuids.length} 台设备`);
    }
    fetchDevices();
  };

  const handleClear = async () => {
    const uuids = pushTarget === 'all' ? devices.map(d => d.uuid) : [...selectedDevices];
    await Promise.all(uuids.map(uuid => sendCommand(uuid, 'clear', {})));
    alert('已清除所有设备显示');
    fetchDevices();
  };

  const isDark = theme === 'dark';

  return (
    <div style={{ display: 'flex', height: '100%', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', overflow: 'hidden', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      {/* 侧边栏 */}
      <aside style={{ width: 220, background: 'var(--sidebar-bg)', color: 'var(--sidebar-text)', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
        <div style={{ padding: '20px 16px', borderBottom: '1px solid var(--sidebar-border)', display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src={`${process.env.PUBLIC_URL || ''}/assets/logo-48x48.png`} alt="avatar"
            style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'contain', background: 'var(--bg-tertiary)', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sidebar-text)' }}>{user?.username}</div>
            <div style={{ fontSize: 12, color: 'var(--sidebar-text-muted)', marginTop: 2 }}>管理员</div>
          </div>
        </div>
        <nav style={{ flex: 1, padding: '12px 0' }} role="tablist">
          {['devices', 'push'].map(t => (
            <button
              type="button"
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              style={{
                padding: '10px 16px', cursor: 'pointer',
                background: tab === t ? 'rgba(255,255,255,0.12)' : 'transparent',
                fontSize: 14, border: 'none', width: '100%', textAlign: 'left',
                color: tab === t ? 'var(--sidebar-text)' : 'var(--sidebar-text-muted)',
                display: 'flex', alignItems: 'center', gap: 8, transition: 'background 0.15s',
              }}>
              {t === 'devices' ? <><IconDevice />设备管理</> : <><IconPush />命令推送</>}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={logout}
          style={{
            padding: '12px 16px', cursor: 'pointer', borderTop: '1px solid var(--sidebar-border)',
            fontSize: 13, color: 'var(--sidebar-text-muted)', textAlign: 'center',
            background: 'transparent', border: 'none', width: '100%',
          }}>
          退出登录
        </button>
      </aside>

      {/* 主内容 */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <header style={{ padding: '14px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-secondary)', flexShrink: 0 }}>
          <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0, color: 'var(--text-primary)' }}>
            {tab === 'devices' ? '设备管理' : '命令推送'}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={toggleTheme} title={`切换到${isDark ? '亮色' : '暗色'}模式`}
              style={{ padding: '6px 12px', cursor: 'pointer', fontSize: 13, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
              {isDark ? <><IconSun />亮色</> : <><IconMoon />暗色</>}
            </button>
            <button onClick={fetchDevices}
              style={{ padding: '6px 14px', cursor: 'pointer', fontSize: 13, background: 'var(--accent)', border: 'none', borderRadius: 6, color: 'white', display: 'flex', alignItems: 'center', gap: 6 }}>
              <IconRefresh /> 刷新
            </button>
          </div>
        </header>

        <div style={{ flex: 1, overflow: 'auto', padding: 24, background: 'var(--bg-primary)' }}>
          {tab === 'devices' && (
            <div>
              {selectedDevices.size > 0 && (
                <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    已选 {selectedDevices.size} 台（在线 {selectedOnlineCount} 台）
                  </span>
                  <button onClick={() => { setSelectedDevices(new Set()); setTab('push'); }}
                    style={{ padding: '4px 12px', cursor: 'pointer', fontSize: 12, background: 'var(--accent)', border: 'none', borderRadius: 6, color: 'white' }}>
                    <IconPush /> 推送内容
                  </button>
                  <button onClick={() => setSelectedDevices(new Set())}
                    style={{ padding: '4px 12px', cursor: 'pointer', fontSize: 12, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)' }}>
                    取消选择
                  </button>
                </div>
              )}
              <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, border: '1px solid var(--border)', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: isDark ? '#2a2a2a' : '#f8fafc' }}>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'center', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500, width: 40 }}>
                        <input type="checkbox" checked={selectedDevices.size === devices.length && devices.length > 0}
                          onChange={toggleAll} style={{ cursor: 'pointer', width: 16, height: 16 }} />
                      </th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>状态</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>名称</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>序号</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>当前显示</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>UUID</th>
                      <th scope="col" style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devices.map(d => (
                      <tr key={d.id} style={{ borderBottom: '1px solid var(--border)', background: selectedDevices.has(d.uuid) ? (isDark ? 'rgba(23,125,220,0.12)' : '#f0f7ff') : 'transparent' }}>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <input type="checkbox" checked={selectedDevices.has(d.uuid)}
                            onChange={() => toggleDevice(d.uuid)} style={{ cursor: 'pointer', width: 16, height: 16 }} />
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: getStatus(d) === 'online' ? '#22c55e' : '#94a3b8', marginRight: 8 }} />
                          {getStatus(d) === 'online' ? '在线' : '离线'}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-primary)' }}>{d.display_name || '-'}</td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-primary)' }}>{d.sequence_num || '-'}</td>
                        <td style={{ padding: '10px 12px' }}>
                          {d.current_job ? (
                            <span style={{ display: 'inline-block', padding: '2px 8px', background: 'var(--accent)', color: 'white', borderRadius: 4, fontSize: 12 }}>
                              {d.current_job}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)' }}>{d.uuid}</td>
                        <td style={{ padding: '10px 12px' }}>
                          <button onClick={() => { setShowEdit(d); setEditForm({ display_name: d.display_name || '', sequence_num: d.sequence_num || '', assigned_job: d.assigned_jobs || '' }); }}
                            style={{ padding: '4px 10px', cursor: 'pointer', fontSize: 12, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)' }}>
                            编辑
                          </button>
                        </td>
                      </tr>
                    ))}
                    {devices.length === 0 && (
                      <tr><td colSpan={7} style={{ padding: '40px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>暂无设备</td></tr>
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

                {/* 推送目标 */}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', marginBottom: 6, fontSize: 13, color: 'var(--text-secondary)' }}>推送目标</label>
                  <select value={pushTarget} onChange={e => setPushTarget(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: 13, border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-secondary)', color: 'var(--text-primary)', boxSizing: 'border-box' }}>
                    <option value="all">所有设备</option>
                    <option value="selected">已选择的设备</option>
                  </select>
                  {pushTarget === 'selected' && (
                    <div style={{ marginTop: 6, fontSize: 12, color: selectedOnlineCount > 0 ? 'var(--accent)' : 'var(--text-secondary)' }}>
                      {selectedDevices.size > 0
                        ? `已选 ${selectedDevices.size} 台（在线 ${selectedOnlineCount} 台）`
                        : '请在设备管理中勾选设备'}
                    </div>
                  )}
                </div>

                {/* 已选图片 */}
                {selectedImage && (
                  <div style={{ marginBottom: 16, padding: 12, background: isDark ? 'rgba(23,125,220,0.15)' : '#f0f9ff', borderRadius: 8, border: `1px solid ${isDark ? 'rgba(23,125,220,0.3)' : '#e0f2fe'}` }}>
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

                {/* 推送作业名 */}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', marginBottom: 6, fontSize: 13, color: 'var(--text-secondary)' }}>推送作业名</label>
                  <JobAutocomplete value={jobInput} onChange={setJobInput} placeholder="输入或选择作业名称" />
                  {jobInput && (
                    <button onClick={() => { handlePushJob(jobInput); }}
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

                {/* 清除按钮 */}
                <button onClick={handleClear}
                  style={{
                    width: '100%', padding: '8px', background: 'transparent',
                    border: '1px solid var(--border)', borderRadius: 6,
                    color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  }}>
                  <IconClear /> 清除显示
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* 编辑设备弹窗 */}
      {showEdit && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }} onClick={() => setShowEdit(null)}>
          <div style={{ background: 'var(--bg-secondary)', borderRadius: 12, padding: 28, width: 440, boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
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
                });
                setShowEdit(null);
                fetchDevices();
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
