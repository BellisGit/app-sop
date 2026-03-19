/**
 * 中控端 - 仪表盘主页
 */
import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../shared/context/AuthContext';
import { useTheme } from '../shared/context/ThemeContext';
import { useDevices, useDeviceCommands } from '../shared/hooks';
import SearchBox from '../shared/components/SearchBox';
import ImageGrid from '../shared/components/ImageGrid';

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

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { devices, loading: devLoading, fetchDevices, getDeviceStatus } = useDevices();
  const { sending, sendCommand, sendToAll } = useDeviceCommands();

  const [selectedDevice, setSelectedDevice] = useState(null);
  const [showEdit, setShowEdit] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [tab, setTab] = useState('devices');
  const [pushTarget, setPushTarget] = useState('all');

  const getStatus = (d) => getDeviceStatus(d.uuid);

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
      await sendCommand(pushTarget, 'show_image', payload);
      alert('已推送');
    }
  };

  const handlePushJob = async (jobName) => {
    const payload = { job_name: jobName };
    if (pushTarget === 'all') {
      await sendToAll('show_job', payload);
    } else {
      await sendCommand(pushTarget, 'show_job', payload);
    }
  };

  const isDark = theme === 'dark';

  return (
    <div style={{ display: 'flex', height: '100%', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', overflow: 'hidden', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      {/* 侧边栏 */}
      <aside style={{
        width: 220,
        background: 'var(--sidebar-bg)',
        color: 'var(--sidebar-text)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
      }}>
        {/* 头像区域 */}
        <div style={{ padding: '20px 16px', borderBottom: '1px solid var(--sidebar-border)', display: 'flex', alignItems: 'center', gap: 12 }}>
          <img
            src={`${process.env.PUBLIC_URL || ''}/assets/logo-48x48.png`}
            alt="avatar"
            style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'contain', background: 'var(--bg-tertiary)', flexShrink: 0 }}
          />
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sidebar-text)' }}>{user?.username}</div>
            <div style={{ fontSize: 12, color: 'var(--sidebar-text-muted)', marginTop: 2 }}>管理员</div>
          </div>
        </div>

        {/* 导航 */}
        <nav style={{ flex: 1, padding: '12px 0' }}>
          {['devices', 'push'].map(t => (
            <div key={t} onClick={() => setTab(t)}
              style={{
                padding: '10px 16px',
                cursor: 'pointer',
                background: tab === t ? 'rgba(255,255,255,0.12)' : 'transparent',
                fontSize: 14,
                color: tab === t ? 'var(--sidebar-text)' : 'var(--sidebar-text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                transition: 'background 0.15s',
              }}>
              {t === 'devices' ? <><IconDevice />设备管理</> : <><IconPush />命令推送</>}
            </div>
          ))}
        </nav>

        {/* 退出登录 */}
        <div
          onClick={logout}
          style={{
            padding: '12px 16px',
            cursor: 'pointer',
            borderTop: '1px solid var(--sidebar-border)',
            fontSize: 13,
            color: 'var(--sidebar-text-muted)',
            textAlign: 'center',
          }}
        >
          退出登录
        </div>
      </aside>

      {/* 主内容 */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* 顶部栏 */}
        <header style={{
          padding: '14px 24px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-secondary)',
          flexShrink: 0,
        }}>
          <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0, color: 'var(--text-primary)' }}>
            {tab === 'devices' ? '设备管理' : '命令推送'}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={toggleTheme} title={`切换到${isDark ? '亮色' : '暗色'}模式`}
              style={{
                padding: '6px 12px',
                cursor: 'pointer',
                fontSize: 13,
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                color: 'var(--text-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}>
              {isDark ? <><IconSun />亮色</> : <><IconMoon />暗色</>}
            </button>
            <button onClick={fetchDevices}
              style={{
                padding: '6px 14px',
                cursor: 'pointer',
                fontSize: 13,
                background: 'var(--accent)',
                border: 'none',
                borderRadius: 6,
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}>
              <IconRefresh />
              刷新
            </button>
          </div>
        </header>

        <div style={{ flex: 1, overflow: 'auto', padding: 24, background: 'var(--bg-primary)' }}>
          {tab === 'devices' && (
            <div>
              <div style={{ marginBottom: 16, color: 'var(--text-secondary)', fontSize: 14 }}>
                共 {devices.length} 台设备 | 在线 {devices.filter(d => getStatus(d) === 'online').length} 台
              </div>
              <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, border: '1px solid var(--border)', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: isDark ? '#2a2a2a' : '#f8fafc' }}>
                      <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>状态</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>名称</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>序号</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>UUID</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', color: 'var(--text-secondary)', fontWeight: 500 }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devices.map(d => (
                      <tr key={d.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '10px 12px' }}>
                          <span style={{
                            display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                            background: getStatus(d) === 'online' ? '#22c55e' : '#94a3b8', marginRight: 8,
                          }} />
                          {getStatus(d) === 'online' ? '在线' : '离线'}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-primary)' }}>{d.display_name || '-'}</td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-primary)' }}>{d.sequence_num || '-'}</td>
                        <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)' }}>{d.uuid}</td>
                        <td style={{ padding: '10px 12px' }}>
                          <button onClick={() => { setShowEdit(d); setEditForm({ display_name: d.display_name || '', sequence_num: d.sequence_num || '', assigned_jobs: d.assigned_jobs?.join(', ') || '' }); }}
                            style={{ marginRight: 8, padding: '4px 10px', cursor: 'pointer', fontSize: 12, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)' }}>
                            编辑
                          </button>
                        </td>
                      </tr>
                    ))}
                    {devices.length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ padding: '40px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                          暂无设备
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'push' && (
            <div style={{ display: 'flex', gap: 24, height: '100%' }}>
              {/* 左侧：搜索 */}
              <div style={{ flex: 1 }}>
                <div style={{ marginBottom: 16 }}>
                  <SearchBox query={query} onChange={setQuery} suggestions={[]} showSuggestions={false}
                    onSelectSuggestion={() => {}} onClearSuggestions={() => {}} loading={searchLoading} />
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
              <div style={{ width: 280, borderLeft: '1px solid var(--border)', paddingLeft: 24 }}>
                <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 16, color: 'var(--text-primary)' }}>推送设置</h3>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', marginBottom: 6, fontSize: 13, color: 'var(--text-secondary)' }}>推送目标</label>
                  <select value={pushTarget} onChange={e => setPushTarget(e.target.value)}
                    style={{
                      width: '100%', padding: '8px 10px', fontSize: 13,
                      border: '1px solid var(--border)', borderRadius: 6,
                      background: 'var(--bg-secondary)', color: 'var(--text-primary)',
                      boxSizing: 'border-box',
                    }}>
                    <option value="all">所有设备</option>
                    {devices.map(d => (
                      <option key={d.uuid} value={d.uuid}>
                        {d.display_name || d.sequence_num || d.uuid.slice(0, 12)} ({getStatus(d) === 'online' ? '在线' : '离线'})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedImage && (
                  <div style={{ marginBottom: 16, padding: 12, background: isDark ? 'rgba(23,125,220,0.15)' : '#f0f9ff', borderRadius: 8, border: `1px solid ${isDark ? 'rgba(23,125,220,0.3)' : '#e0f2fe'}` }}>
                    <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8, color: 'var(--text-primary)' }}>
                      已选: {selectedImage.job_name} 第{selectedImage.page_num}页
                    </div>
                    <button onClick={handlePushImage} disabled={sending}
                      style={{
                        width: '100%', padding: '10px', background: sending ? 'var(--text-secondary)' : 'var(--accent)',
                        color: 'white', border: 'none', borderRadius: 6, cursor: sending ? 'not-allowed' : 'pointer', fontSize: 14,
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                      }}>
                      <IconSend /> 推送图片
                    </button>
                  </div>
                )}

                {query && (
                  <button onClick={() => handlePushJob(query)}
                    style={{
                      width: '100%', padding: '10px', background: 'var(--accent)', color: 'white',
                      border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 14,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    }}>
                    <IconDoc /> 推送作业 "{query}"
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* 编辑设备弹窗 */}
      {showEdit && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
        }} onClick={() => setShowEdit(null)}>
          <div style={{
            background: 'var(--bg-secondary)', borderRadius: 12, padding: 28, width: 400,
            boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
          }}
            onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 20px', fontSize: 17, fontWeight: 600, color: 'var(--text-primary)' }}>编辑设备</h3>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13, color: 'var(--text-secondary)' }}>显示名称</label>
              <input value={editForm.display_name} onChange={e => setEditForm(f => ({ ...f, display_name: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid var(--border)', borderRadius: 6, boxSizing: 'border-box', background: 'var(--bg-primary)', color: 'var(--text-primary)' }} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13, color: 'var(--text-secondary)' }}>序号</label>
              <input value={editForm.sequence_num} onChange={e => setEditForm(f => ({ ...f, sequence_num: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid var(--border)', borderRadius: 6, boxSizing: 'border-box', background: 'var(--bg-primary)', color: 'var(--text-primary)' }} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13, color: 'var(--text-secondary)' }}>分配作业（逗号分隔）</label>
              <input value={editForm.assigned_jobs} onChange={e => setEditForm(f => ({ ...f, assigned_jobs: e.target.value }))}
                placeholder="PA2720, PA03296"
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid var(--border)', borderRadius: 6, boxSizing: 'border-box', background: 'var(--bg-primary)', color: 'var(--text-primary)' }} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setShowEdit(null)}
                style={{ padding: '8px 16px', cursor: 'pointer', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 14 }}>
                取消
              </button>
              <button onClick={async () => {
                const jobs = editForm.assigned_jobs.split(',').map(s => s.trim()).filter(Boolean);
                const apiClient = (await import('../shared/api/client')).default;
                await apiClient.updateDevice(showEdit.id, {
                  display_name: editForm.display_name,
                  sequence_num: editForm.sequence_num,
                  assigned_jobs: jobs,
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
