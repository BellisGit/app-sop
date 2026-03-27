/**
 * 设备管理页面 - 设备元数据管理
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import apiClient from '../shared/api/client';

interface EditForm {
  device_group: string;
  sequence_num: string;
  assigned_job: string;
}

interface Props {
  maximized?: boolean;
}

export default function DeviceManagement({ maximized = false }: Props) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ device_group: '', sequence_num: '', assigned_job: '' });
  const [groupFilter, setGroupFilter] = useState('');
  const [groups, setGroups] = useState<string[]>([]);
  const [showOffline, setShowOffline] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (text: string, type: 'success' | 'error') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const devs = await apiClient.getDevices({ includeOffline: true }) as Device[];
      // 按产线分组排序（相同产线的设备排在一起）
      devs.sort((a, b) => {
        if (a.device_group !== b.device_group) {
          if (!a.device_group) return 1;
          if (!b.device_group) return -1;
          return a.device_group.localeCompare(b.device_group);
        }
        return a.id - b.id;
      });
      setDevices(devs || []);
      const gs = await apiClient.getDeviceGroups() as string[];
      setGroups(gs || []);
    } catch (e) {
      showToast('加载失败: ' + (e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void fetchAll(); }, [fetchAll]);

  // 过滤后的设备列表
  const filtered = devices.filter(d => {
    if (!showOffline && d.status !== 'online') return false;
    if (groupFilter && d.device_group !== groupFilter) return false;
    return true;
  });

  const toggleSelect = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map(d => d.id)));
    }
  };

  const startEdit = (d: Device) => {
    setEditingId(d.id);
    setEditForm({
      device_group: d.device_group || '',
      sequence_num: d.sequence_num || '',
      assigned_job: d.assigned_jobs || '',
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    try {
      await apiClient.updateDevice(editingId, {
        device_group: editForm.device_group,
        sequence_num: editForm.sequence_num,
        assigned_job: editForm.assigned_job,
      });
      setEditingId(null);
      showToast('保存成功', 'success');
      void fetchAll();
    } catch (e) {
      showToast('保存失败: ' + (e as Error).message, 'error');
    }
  };

  // 设备名称映射（按注册顺序自动编号）
  const handleExport = () => {
    const headers = ['uuid', '产线', '设备编号', '状态', 'IP', '安卓编码', '最近在线', '固定显示作业'];
    const rows = filtered.map(d => {
      const info = (d.device_info || {}) as Record<string, string>;
      const androidId = info.android_id || info.model || info.device || '';
      return [
        d.uuid,
        d.device_group || '',
        d.sequence_num || '',
        d.status === 'online' ? '在线' : '离线',
        d.ip_address || '',
        androidId,
        d.last_seen || '',
        d.assigned_jobs || '',
      ];
    });

    const escape = (v: string) => {
      if (v.includes(',') || v.includes('"') || v.includes('\n')) {
        return '"' + v.replace(/"/g, '""') + '"';
      }
      return v;
    };

    const csv = [headers.join(','), ...rows.map(r => r.map(escape).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `设备管理_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已导出 ${rows.length} 条记录`, 'success');
  };

  // ========== 导入 CSV ==========
  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);

    try {
      const text = await file.text();
      const lines = text.split('\n').filter(l => l.trim());
      if (lines.length < 2) {
        showToast('CSV 文件内容为空或格式不正确', 'error');
        return;
      }

      // 跳过标题行
      const dataLines = lines.slice(1);
      let success = 0;
      let fail = 0;
      const errors: string[] = [];

      for (let i = 0; i < dataLines.length; i++) {
        const line = dataLines[i].trim();
        if (!line) continue;

        // 简单 CSV 解析
        const cols: string[] = [];
        let inQuote = false;
        let cur = '';
        for (let j = 0; j < line.length; j++) {
          const ch = line[j];
          if (ch === '"') {
            if (inQuote && line[j + 1] === '"') { cols.push(cur + '"'); cur += '"'; j++; }
            else inQuote = !inQuote;
          } else if (ch === ',' && !inQuote) {
            cols.push(cur);
            cur = '';
          } else {
            cur += ch;
          }
        }
        cols.push(cur);

        // 只替换 uuid、ip_address、device_group
        const [uuid, device_group, , ip_address] = cols;
        if (!uuid) { fail++; errors.push(`第 ${i + 2} 行：UUID 为空`); continue; }

        // 找到对应设备
        const dev = devices.find(d => d.uuid === uuid.trim());
        if (!dev) { fail++; errors.push(`第 ${i + 2} 行：未找到 UUID ${uuid}`); continue; }

        try {
          await apiClient.updateDevice(dev.id, {
            device_group: (device_group || '').trim(),
            ip_address: (ip_address || '').trim(),
          });
          success++;
        } catch {
          fail++;
          errors.push(`第 ${i + 2} 行：更新失败`);
        }
      }

      void fetchAll();
      if (fail === 0) {
        showToast(`导入成功：${success} 条记录`, 'success');
      } else {
        showToast(`导入完成：成功 ${success} 条，失败 ${fail} 条`, fail > success ? 'error' : 'success');
        if (errors.length > 0) console.warn('导入错误:', errors);
      }
    } catch (e) {
      showToast('导入失败: ' + (e as Error).message, 'error');
    } finally {
      setImporting(false);
      // 清空 input，允许重复选择同一文件
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const formatTime = (ts: string) => {
    if (!ts) return '—';
    try {
      const d = new Date(ts);
      const now = new Date();
      const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
      if (diff < 60) return `${diff}秒前`;
      if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
      return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch { return ts; }
  };

  const selectedOnline = filtered.filter(d => selected.has(d.id) && d.status === 'online').length;

  // 按注册顺序自动编号
  const deviceNames = new Map<number, string>();
  for (const group of [...new Set(devices.map(d => d.device_group).filter(Boolean))]) {
    const groupDevs = devices.filter(d => d.device_group === group).sort((a, b) => a.id - b.id);
    let seq = 1;
    for (const d of groupDevs) {
      if (d.sequence_num) deviceNames.set(d.id, d.sequence_num);
      else { deviceNames.set(d.id, `${group}-${seq}`); seq++; }
    }
  }

  const th = (label: string, last?: boolean) => (
    <th style={{
      padding: '8px 10px', textAlign: 'center',
      borderTop: '1px solid var(--border)',
      borderLeft: '1px solid var(--border)',
      borderRight: '1px solid var(--border)',
      borderBottom: 'none',
      color: 'var(--text-secondary)', fontWeight: 500, fontSize: 13,
      background: 'var(--bg-tertiary)', whiteSpace: 'nowrap',
    }}>
      {label}
    </th>
  );

  const td = (children: React.ReactNode, opts?: { bold?: boolean; color?: string; monospace?: boolean; first?: boolean; last?: boolean }) => (
    <td style={{
      padding: '6px 10px', textAlign: 'center',
      border: opts?.first ? '1px solid var(--border)' : opts?.last ? '1px solid var(--border)' : '1px solid var(--border)',
      borderTop: 'none',
      color: opts?.color || 'var(--text-primary)',
      fontSize: 13, fontWeight: opts?.bold ? 600 : 400,
      fontFamily: opts?.monospace ? 'monospace' : undefined,
      whiteSpace: 'nowrap',
    }}>
      {children}
    </td>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Toast */}
      {toastMsg && (
        <div style={{
          position: 'fixed', top: 60, right: 24, zIndex: 9999,
          padding: '10px 20px', borderRadius: 8, fontSize: 14, fontWeight: 500,
          color: 'white', maxWidth: 360,
          background: toastMsg.type === 'success' ? '#22c55e' : '#ef4444',
          boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
        }}>
          {toastMsg.text}
        </div>
      )}

      {/* 工具栏 */}
      <div style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: 'var(--bg-secondary)' }}>
        <span style={{ fontSize: 13, color: 'var(--text-secondary)', flexShrink: 0, whiteSpace: 'nowrap' }}>
          已选 {selected.size} 台（在线 {selectedOnline} 台 / 共 {filtered.length} 台）
        </span>

        {/* 产线筛选 */}
        <select value={groupFilter} onChange={e => setGroupFilter(e.target.value)}
          style={{ padding: '4px 8px', fontSize: 12, border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-tertiary)', color: 'var(--text-primary)' }}>
          <option value="">全部产线</option>
          {groups.map(g => <option key={g} value={g}>{g}</option>)}
        </select>

        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
          <input type="checkbox" checked={showOffline} onChange={e => setShowOffline(e.target.checked)} />
          显示离线设备
        </label>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button onClick={handleImportClick} disabled={importing}
            style={{ padding: '4px 12px', fontSize: 12, cursor: importing ? 'not-allowed' : 'pointer', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', opacity: importing ? 0.6 : 1 }}>
            {importing ? '导入中...' : '导入'}
          </button>
          <button onClick={handleExport}
            style={{ padding: '4px 12px', fontSize: 12, cursor: 'pointer', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)' }}>
            导出
          </button>
          <button onClick={() => void fetchAll()}
            style={{ padding: '4px 12px', fontSize: 12, cursor: 'pointer', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)' }}>
            刷新
          </button>
        </div>
      </div>

      {/* 隐藏的文件输入 */}
      <input ref={fileInputRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={handleFileChange} />

      {/* 表格 */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 12px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'auto' }}>
          <colgroup>
            <col />
            {maximized && <col />}
            <col />
            <col />
            <col />
            <col />
            {maximized && <col />}
            {!maximized && <col />}
            <col />
          </colgroup>
          <thead>
            <tr style={{ background: 'var(--bg-tertiary)', borderBottom: 'none' }}>
              {th('勾选')}
              {maximized && th('最近在线')}
              {th('产线')}
              {th('设备编号')}
              {th('状态')}
              {th('IP')}
              {maximized && th('安卓编码')}
              {th('操作', true)}
            </tr>
          </thead>
          <tbody>
            {filtered.map(d => {
              const isOnline = d.status === 'online';
              return (
                <tr key={d.id} style={{ background: selected.has(d.id) ? 'var(--accent-light)' : 'transparent' }}>
                  <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                    <input type="checkbox" checked={selected.has(d.id)}
                      onChange={() => toggleSelect(d.id)} style={{ cursor: 'pointer', width: 16, height: 16 }} />
                  </td>
                  {maximized && (
                    <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)' }}>{formatTime(d.last_seen || '')}</span>
                    </td>
                  )}
                  <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                    {editingId === d.id ? (
                      <input value={editForm.device_group}
                        onChange={e => setEditForm(f => ({ ...f, device_group: e.target.value }))}
                        style={{ width: '100%', padding: '2px 4px', fontSize: 13, border: '1px solid var(--border)', borderRadius: 4, background: 'var(--bg-primary)', color: 'var(--text-primary)', boxSizing: 'border-box' }} />
                    ) : d.device_group ? (
                      <span style={{ display: 'inline-block', padding: '1px 8px', background: 'var(--accent)', color: 'white', borderRadius: 4, fontSize: 12, fontWeight: 500 }}>{d.device_group}</span>
                    ) : (
                      <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                    {editingId === d.id ? (
                      <input value={editForm.sequence_num}
                        onChange={e => setEditForm(f => ({ ...f, sequence_num: e.target.value }))}
                        style={{ width: '100%', padding: '2px 4px', fontSize: 13, border: '1px solid var(--border)', borderRadius: 4, background: 'var(--bg-primary)', color: 'var(--text-primary)', boxSizing: 'border-box' }} />
                    ) : (
                      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{deviceNames.get(d.id) || '—'}</span>
                    )}
                  </td>
                  <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: isOnline ? '#22c55e' : '#94a3b8', flexShrink: 0 }} />
                      <span style={{ color: isOnline ? '#22c55e' : '#94a3b8', fontWeight: 600 }}>{isOnline ? '在线' : '离线'}</span>
                    </span>
                  </td>
                  <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 12, color: d.ip_address ? '#3b82f6' : 'var(--text-secondary)', fontWeight: d.ip_address ? 600 : 400 }}>{d.ip_address || '—'}</span>
                  </td>
                  {maximized && (
                    <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)' }}>
                        {(() => { const info = (d.device_info || {}) as Record<string, string>; return info.android_id || info.model || info.device || '—'; })()}
                      </span>
                    </td>
                  )}
                  <td style={{ padding: '6px 10px', textAlign: 'center', borderTop: 'none', border: '1px solid var(--border)' }}>
                    {editingId === d.id ? (
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                        <button onClick={saveEdit} style={{ padding: '2px 8px', fontSize: 12, background: 'var(--accent)', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}>保存</button>
                        <button onClick={cancelEdit} style={{ padding: '2px 8px', fontSize: 12, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer', color: 'var(--text-primary)' }}>取消</button>
                      </div>
                    ) : (
                      <button onClick={() => startEdit(d)} style={{ padding: '2px 8px', fontSize: 12, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer', color: 'var(--text-primary)' }}>编辑</button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={maximized ? 8 : 7} style={{ padding: '40px 12px', textAlign: 'center', color: 'var(--text-secondary)', border: '1px solid var(--border)', borderTop: 'none' }}>
                  暂无设备
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
