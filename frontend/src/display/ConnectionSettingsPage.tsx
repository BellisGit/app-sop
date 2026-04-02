import React, { useEffect, useMemo, useState } from 'react';
import apiClient from '../shared/api/client';
import { useDisplay } from '../shared/context/DisplayContext';
import {
  clearLastSuccessfulApiBaseURL,
  clearUserDefinedApiBaseURL,
  getLastSuccessfulApiBaseURL,
  getUserDefinedApiBaseURL,
  markManualBackendResolved,
  normalizeApiBaseURL,
  setUserDefinedApiBaseURL,
  type BackendDiscoverySource,
} from '../shared/api/discovery';

interface ConnectionSettingsPageProps {
  onBack: () => void;
}

interface ProbeResult {
  canonicalBaseURL: string;
  service?: string;
}

async function probeBackend(baseURL: string): Promise<ProbeResult> {
  const normalized = normalizeApiBaseURL(baseURL);
  if (!normalized) {
    throw new Error('请输入有效的后端地址');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${normalized}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`连接失败: HTTP ${response.status}`);
    }

    const payload = await response.json().catch(() => null) as
      | { service?: string; base_urls?: string[] }
      | null;

    if (payload?.service && payload.service !== 'sop-server') {
      throw new Error('目标地址不是 SOP 后端');
    }

    return {
      canonicalBaseURL: normalizeApiBaseURL(
        Array.isArray(payload?.base_urls) && payload.base_urls[0]
          ? payload.base_urls[0]
          : normalized,
      ),
      service: payload?.service,
    };
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new Error('连接超时，请检查地址或网络');
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function getSourceLabel(source: BackendDiscoverySource): string {
  switch (source) {
    case 'auto_hostname':
      return '自动握手 · dxu';
    case 'auto_fixed_ip':
      return '自动握手 · 固定 IP';
    case 'auto_scan':
      return '自动握手 · 网段扫描';
    case 'manual':
      return '手动兜底地址';
    default:
      return '尚未握手';
  }
}

export default function ConnectionSettingsPage({ onBack }: ConnectionSettingsPageProps) {
  const { backendBaseURL, backendDiscovery, refreshBackendConnection } = useDisplay();
  const [inputValue, setInputValue] = useState(() => getUserDefinedApiBaseURL());
  const [savedManualUrl, setSavedManualUrl] = useState(() => getUserDefinedApiBaseURL());
  const [lastSuccessfulUrl, setLastSuccessfulUrl] = useState(() => getLastSuccessfulApiBaseURL());
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'neutral' | 'success' | 'error'>('neutral');

  const normalizedInput = useMemo(() => normalizeApiBaseURL(inputValue), [inputValue]);
  const manualEditEnabled = backendDiscovery.manualAllowed;
  const backendAddress = backendBaseURL || backendDiscovery.baseURL || lastSuccessfulUrl || '';

  useEffect(() => {
    setSavedManualUrl(getUserDefinedApiBaseURL());
    setLastSuccessfulUrl(getLastSuccessfulApiBaseURL());
  }, [backendAddress, backendDiscovery.phase, backendDiscovery.source]);

  const setFeedbackState = (message: string, tone: 'neutral' | 'success' | 'error') => {
    setFeedback(message);
    setFeedbackTone(tone);
  };

  const refreshStoredUrls = () => {
    setSavedManualUrl(getUserDefinedApiBaseURL());
    setLastSuccessfulUrl(getLastSuccessfulApiBaseURL());
  };

  const handleTest = async () => {
    if (!manualEditEnabled) {
      setFeedbackState('自动握手已命中，当前页面只读。', 'neutral');
      return;
    }

    const candidate = normalizedInput || savedManualUrl;
    if (!candidate) {
      setFeedbackState('请输入后端地址后再测试', 'error');
      return;
    }

    setTesting(true);
    setFeedbackState('', 'neutral');
    try {
      const result = await probeBackend(candidate);
      setFeedbackState(`连接成功: ${result.canonicalBaseURL}`, 'success');
      setLastSuccessfulUrl(result.canonicalBaseURL);
    } catch (error) {
      setFeedbackState((error as Error).message || '连接测试失败', 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!manualEditEnabled) {
      setFeedbackState('自动握手已命中，当前页面只读。', 'neutral');
      return;
    }

    if (!normalizedInput) {
      setFeedbackState('请输入有效的后端地址', 'error');
      return;
    }

    setSaving(true);
    setFeedbackState('', 'neutral');
    try {
      const result = await probeBackend(normalizedInput);
      setUserDefinedApiBaseURL(result.canonicalBaseURL);
      markManualBackendResolved(result.canonicalBaseURL);
      apiClient.applyResolvedBaseURL(result.canonicalBaseURL);
      setInputValue(result.canonicalBaseURL);
      refreshStoredUrls();
      setFeedbackState(`已保存手动地址: ${result.canonicalBaseURL}`, 'success');
    } catch (error) {
      setFeedbackState((error as Error).message || '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!manualEditEnabled) {
      setFeedbackState('自动握手已命中，当前页面只读。', 'neutral');
      return;
    }

    setSaving(true);
    setFeedbackState('', 'neutral');
    clearUserDefinedApiBaseURL();
    clearLastSuccessfulApiBaseURL();
    apiClient.reloadConfig();
    setInputValue('');
    refreshStoredUrls();

    try {
      const resolvedBaseURL = await refreshBackendConnection(true);
      setFeedbackState(`已清除手动地址，自动握手恢复成功: ${resolvedBaseURL}`, 'success');
    } catch {
      setFeedbackState('已清除手动地址，三轮自动回退仍未命中。', 'neutral');
    } finally {
      setSaving(false);
    }
  };

  const statusMessage = backendDiscovery.autoResolved
    ? '三轮自动回退已命中，当前后端可访问，手动配置已锁定。'
    : backendDiscovery.phase === 'probing'
      ? '正在执行三轮自动回退，请稍候。'
      : backendDiscovery.source === 'manual' && backendAddress
        ? '三轮自动回退未命中，当前使用手动兜底地址。'
        : '三轮自动回退未命中，可在下方手动输入后端地址。';

  return (
    <div style={{
      minHeight: '100vh',
      background: '#0d1117',
      color: 'white',
      fontFamily: 'system-ui, sans-serif',
      padding: '32px 24px',
      boxSizing: 'border-box',
    }}>
      <div style={{
        maxWidth: 720,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <div style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>后端设置</div>
            <div style={{ color: '#94a3b8', fontSize: 14, lineHeight: 1.6 }}>
              系统会先依次尝试 `dxu`、`10.80.8.207` 和固定网段扫描。只有三轮自动回退都未命中时，才开放手动输入。
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            style={{
              padding: '10px 16px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.18)',
              background: 'rgba(255,255,255,0.08)',
              color: 'white',
              cursor: 'pointer',
              fontSize: 14,
              flexShrink: 0,
            }}
          >
            返回
          </button>
        </div>

        <div style={{
          padding: 20,
          borderRadius: 16,
          background: 'rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'grid',
          gap: 12,
        }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>当前握手状态</div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>
            当前后端: <span style={{ color: backendAddress ? '#f8fafc' : '#64748b', fontFamily: 'monospace' }}>
              {backendAddress || '未握手'}
            </span>
          </div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>
            连接来源: <span style={{ color: '#f8fafc' }}>{getSourceLabel(backendDiscovery.source)}</span>
          </div>
          <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.7 }}>
            {statusMessage}
          </div>
        </div>

        <div style={{
          padding: 20,
          borderRadius: 16,
          background: 'rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          opacity: manualEditEnabled ? 1 : 0.72,
        }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>手动地址</div>
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="如 10.80.8.207:8765"
            disabled={!manualEditEnabled}
            style={{
              width: '100%',
              padding: '14px 16px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.14)',
              background: manualEditEnabled ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)',
              color: 'white',
              fontSize: 15,
              boxSizing: 'border-box',
            }}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button
              type="button"
              onClick={handleTest}
              disabled={!manualEditEnabled || testing}
              style={{
                padding: '12px 18px',
                borderRadius: 10,
                border: '1px solid rgba(59,130,246,0.5)',
                background: !manualEditEnabled ? 'rgba(59,130,246,0.08)' : testing ? 'rgba(59,130,246,0.35)' : 'rgba(59,130,246,0.2)',
                color: 'white',
                cursor: !manualEditEnabled || testing ? 'not-allowed' : 'pointer',
                fontSize: 14,
              }}
            >
              {testing ? '测试中...' : '测试地址'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!manualEditEnabled || saving}
              style={{
                padding: '12px 18px',
                borderRadius: 10,
                border: '1px solid rgba(34,197,94,0.5)',
                background: !manualEditEnabled ? 'rgba(34,197,94,0.08)' : saving ? 'rgba(34,197,94,0.35)' : 'rgba(34,197,94,0.2)',
                color: 'white',
                cursor: !manualEditEnabled || saving ? 'not-allowed' : 'pointer',
                fontSize: 14,
              }}
            >
              {saving ? '保存中...' : '保存地址'}
            </button>
            <button
              type="button"
              onClick={() => { void handleClear(); }}
              disabled={!manualEditEnabled || saving}
              style={{
                padding: '12px 18px',
                borderRadius: 10,
                border: '1px solid rgba(248,113,113,0.45)',
                background: !manualEditEnabled ? 'rgba(248,113,113,0.08)' : 'rgba(248,113,113,0.14)',
                color: '#fecaca',
                cursor: !manualEditEnabled || saving ? 'not-allowed' : 'pointer',
                fontSize: 14,
              }}
            >
              恢复自动
            </button>
          </div>

          {!manualEditEnabled && (
            <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.7 }}>
              当前已完成自动握手，手动输入已禁用。只有三轮自动回退全部失败时，才允许手动兜底。
            </div>
          )}

          {feedback && (
            <div style={{
              padding: '12px 14px',
              borderRadius: 10,
              fontSize: 13,
              lineHeight: 1.6,
              background:
                feedbackTone === 'success' ? 'rgba(34,197,94,0.16)'
                  : feedbackTone === 'error' ? 'rgba(239,68,68,0.16)'
                    : 'rgba(255,255,255,0.08)',
              border:
                feedbackTone === 'success' ? '1px solid rgba(34,197,94,0.35)'
                  : feedbackTone === 'error' ? '1px solid rgba(239,68,68,0.35)'
                    : '1px solid rgba(255,255,255,0.08)',
              color:
                feedbackTone === 'success' ? '#bbf7d0'
                  : feedbackTone === 'error' ? '#fecaca'
                    : '#e2e8f0',
            }}>
              {feedback}
            </div>
          )}
        </div>

        <div style={{
          padding: 20,
          borderRadius: 16,
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'grid',
          gap: 12,
        }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>记录</div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>
            手动地址: <span style={{ color: savedManualUrl ? '#f8fafc' : '#64748b', fontFamily: 'monospace' }}>
              {savedManualUrl || '未设置'}
            </span>
          </div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>
            最近成功地址: <span style={{ color: lastSuccessfulUrl ? '#f8fafc' : '#64748b', fontFamily: 'monospace' }}>
              {lastSuccessfulUrl || '暂无记录'}
            </span>
          </div>
        </div>

        <div style={{
          padding: 20,
          borderRadius: 16,
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'grid',
          gap: 10,
        }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>自动回退顺序</div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>1. `http://dxu:8765`</div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>2. `http://10.80.8.207:8765`</div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>3. 扫描 `10.80.8.1-253` 与 `10.80.9.1-253`</div>
        </div>
      </div>
    </div>
  );
}
