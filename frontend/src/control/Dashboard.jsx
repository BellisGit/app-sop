/**
 * 中控端 - 仪表盘主页
 */
import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../shared/context/AuthContext';
import { useDevices, useDeviceCommands } from '../shared/hooks';
import SearchBox from '../shared/components/SearchBox';
import ImageGrid from '../shared/components/ImageGrid';

// SVG 图标
const IconDevice = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="2" width="12" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" fill="none"/><path d="M5 14h6M8 11v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>;
const IconPush = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 2l4 5H4l4-5z" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinejoin="round"/><path d="M8 7v6M5 10l3 3 3-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const IconRefresh = () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 7A5 5 0 112 7M2 7V4M2 7H5"/></svg>;
const IconSend = () => <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M7 1l12 6-12 6V9L2 7l5-6V1z" stroke="currentColor" strokeWidth="1.2" fill="none"/></svg>;
const IconDoc = () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3"><rect x="2" y="1" width="8" height="12" rx="1"/><path d="M6 1V4h4"/></svg>;

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { devices, loading: devLoading, fetchDevices, getDeviceStatus } = useDevices();
  const { sending, sendCommand, sendToAll } = useDeviceCommands();

  const [selectedDevice, setSelectedDevice] = useState(null);
  const [showEdit, setShowEdit] = useState(null); // 要编辑的设备
  const [editForm, setEditForm] = useState({});
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [tab, setTab] = useState('devices'); // devices | push
  const [pushTarget, setPushTarget] = useState('all'); // 'all' | uuid

  // 设备加载状态映射
  const getStatus = (d) => getDeviceStatus(d.uuid);

  // 推送图片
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

  // 推送作业名
  const handlePushJob = async (jobName) => {
    const payload = { job_name: jobName };
    if (pushTarget === 'all') {
      await sendToAll('show_job', payload);
    } else {
      await sendCommand(pushTarget, 'show_job', payload);
    }
  };

  return (
    <div style={{ display: 'flex', height: '100%', fontFamily: 'system-ui, sans-serif', overflow: 'hidden' }}>
      {/* 侧边栏 */}
      <aside style={{ width: 220, background: '#1e293b', color: 'white', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '20px 16px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>SOP 中控端</div>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{user?.username}</div>
        </div>
        <nav style={{ flex: 1, padding: '12px 0' }}>
          {['devices', 'push'].map(t => (
            <div key={t} onClick={() => setTab(t)}
              style={{
                padding: '10px 16px', cursor: 'pointer', background: tab === t ? 'rgba(255,255,255,0.1)' : 'transparent',
                fontSize: 14,
              }}>
              {t === 'devices' ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><IconDevice />设备管理</span>
              ) : (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><IconPush />命令推送</span>
              )}
            </div>
          ))}
        </nav>
        <div onClick={logout} style={{ padding: '12px 16px', cursor: 'pointer', borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 13, color: '#94a3b8' }}>
          退出登录
        </div>
      </aside>

      {/* 主内容 */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* 顶部 */}
        <header style={{ padding: '16px 24px', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>
            {tab === 'devices' ? '设备管理' : '命令推送'}
          </h1>
          <button onClick={fetchDevices} style={{ padding: '6px 14px', cursor: 'pointer', fontSize: 13 }}>
            <IconRefresh /> 刷新
          </button>
        </header>

        <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
          {tab === 'devices' && (
            <div>
              <div style={{ marginBottom: 16, color: '#666', fontSize: 14 }}>
                共 {devices.length} 台设备 | 在线 {devices.filter(d => getStatus(d) === 'online').length} 台
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ background: '#f8fafc' }}>
                    <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>状态</th>
                    <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>名称</th>
                    <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>序号</th>
                    <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>UUID</th>
                    <th style={{ padding: '10px 12px', textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map(d => (
                    <tr key={d.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                          background: getStatus(d) === 'online' ? '#22c55e' : '#94a3b8', marginRight: 8,
                        }} />
                        {getStatus(d) === 'online' ? '在线' : '离线'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>{d.display_name || '-'}</td>
                      <td style={{ padding: '10px 12px' }}>{d.sequence_num || '-'}</td>
                      <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12, color: '#888' }}>{d.uuid}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <button onClick={() => { setShowEdit(d); setEditForm({ display_name: d.display_name || '', sequence_num: d.sequence_num || '', assigned_jobs: d.assigned_jobs?.join(', ') || '' }); }}
                          style={{ marginRight: 8, padding: '4px 10px', cursor: 'pointer', fontSize: 12 }}>
                          编辑
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
                  <div style={{ marginBottom: 12, color: '#666', fontSize: 13 }}>
                    搜索 "{query}" 的结果
                    <button onClick={() => { setQuery(''); setSelectedImage(null); }} style={{ marginLeft: 12, padding: '2px 8px' }}>清除</button>
                  </div>
                )}
                <ImageGrid results={results} onSelect={setSelectedImage} selectable selected={selectedImage} />
              </div>

              {/* 右侧：推送控制 */}
              <div style={{ width: 280, borderLeft: '1px solid #e5e7eb', paddingLeft: 24 }}>
                <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>推送设置</h3>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', marginBottom: 6, fontSize: 13, color: '#555' }}>推送目标</label>
                  <select value={pushTarget} onChange={e => setPushTarget(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: 13, border: '1px solid #ddd', borderRadius: 6 }}>
                    <option value="all">所有设备</option>
                    {devices.map(d => (
                      <option key={d.uuid} value={d.uuid}>
                        {d.display_name || d.sequence_num || d.uuid.slice(0, 12)} ({getStatus(d) === 'online' ? '在线' : '离线'})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedImage && (
                  <div style={{ marginBottom: 16, padding: 12, background: '#f0f9ff', borderRadius: 8, border: '1px solid #e0f2fe' }}>
                    <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>
                      已选: {selectedImage.job_name} 第{selectedImage.page_num}页
                    </div>
                    <button onClick={handlePushImage} disabled={sending}
                      style={{
                        width: '100%', padding: '10px', background: '#3b82f6', color: 'white',
                        border: 'none', borderRadius: 6, cursor: sending ? 'not-allowed' : 'pointer', fontSize: 14,
                      }}>
                      {sending ? '推送中...' : <><IconSend /> 推送图片</>}
                    </button>
                  </div>
                )}

                {query && (
                  <button onClick={() => handlePushJob(query)}
                    style={{ width: '100%', padding: '10px', background: '#8b5cf6', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 14 }}>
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
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
        }} onClick={() => setShowEdit(null)}>
          <div style={{ background: 'white', borderRadius: 12, padding: 28, width: 400 }}
            onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 20px', fontSize: 17 }}>编辑设备</h3>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>显示名称</label>
              <input value={editForm.display_name} onChange={e => setEditForm(f => ({ ...f, display_name: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid #ddd', borderRadius: 6, boxSizing: 'border-box' }} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>序号</label>
              <input value={editForm.sequence_num} onChange={e => setEditForm(f => ({ ...f, sequence_num: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid #ddd', borderRadius: 6, boxSizing: 'border-box' }} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>分配作业（逗号分隔）</label>
              <input value={editForm.assigned_jobs} onChange={e => setEditForm(f => ({ ...f, assigned_jobs: e.target.value }))}
                placeholder="PA2720, PA03296"
                style={{ width: '100%', padding: '8px 10px', fontSize: 14, border: '1px solid #ddd', borderRadius: 6, boxSizing: 'border-box' }} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setShowEdit(null)} style={{ padding: '8px 16px', cursor: 'pointer' }}>取消</button>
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
                style={{ padding: '8px 16px', background: '#3b82f6', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
