/**
 * 中控端 - 登录页
 */
import React, { useState } from 'react';
import { useAuth } from '../shared/context/AuthContext';

export default function LoginPage({ onSuccess }) {
  const { login, loading, error } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username || !password) { setMsg('请输入用户名和密码'); return; }
    try {
      const result = await login(username, password);
      if (result.user?.must_change_password) {
        setMsg('首次登录，请修改密码');
      }
      onSuccess?.(result);
    } catch (err) {
      setMsg(err.message || '登录失败');
    }
  };

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    }}>
      <div style={{
        background: 'white', borderRadius: 16, padding: '40px 36px',
        width: 360, boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}>
        <h2 style={{ textAlign: 'center', marginBottom: 8, color: '#333' }}>SOP 中控端</h2>
        <p style={{ textAlign: 'center', color: '#888', marginBottom: 28, fontSize: 14 }}>请登录以管理展示设备</p>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', marginBottom: 6, fontSize: 14, color: '#555' }}>用户名</label>
            <input value={username} onChange={e => setUsername(e.target.value)}
              style={{ width: '100%', padding: '10px 12px', fontSize: 15, border: '1px solid #ddd', borderRadius: 6, boxSizing: 'border-box' }}
              autoFocus />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', marginBottom: 6, fontSize: 14, color: '#555' }}>密码</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)}
              style={{ width: '100%', padding: '10px 12px', fontSize: 15, border: '1px solid #ddd', borderRadius: 6, boxSizing: 'border-box' }}
              onKeyDown={e => e.key === 'Enter' && handleSubmit(e)} />
          </div>
          {(msg || error) && (
            <div style={{ padding: '10px 12px', background: '#fee', color: '#c33', borderRadius: 6, marginBottom: 16, fontSize: 14 }}>
              {msg || error}
            </div>
          )}
          <button type="submit" disabled={loading}
            style={{
              width: '100%', padding: '12px', background: '#667eea', color: 'white',
              border: 'none', borderRadius: 6, fontSize: 16, cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}>
            {loading ? '登录中...' : '登录'}
          </button>
        </form>
        <div style={{ textAlign: 'center', marginTop: 16, fontSize: 12, color: '#aaa' }}>
          默认账号: admin / admin123
        </div>
      </div>
    </div>
  );
}
