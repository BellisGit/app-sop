/**
 * 认证 Context
 */
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import apiClient from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('sop_token'));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // 检查现有登录状态
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    apiClient.getMe()
      .then(u => { setUser(u); setError(null); })
      .catch(() => { setUser(null); setToken(null); localStorage.removeItem('sop_token'); })
      .finally(() => setLoading(false));
  }, [token]);

  const login = useCallback(async (username, password) => {
    setError(null);
    setLoading(true);
    try {
      const result = await apiClient.login(username, password);
      setToken(result.token);
      setUser(result.user);
      localStorage.setItem('sop_token', result.token);
      return result;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('sop_token');
  }, []);

  const changePassword = useCallback(async (oldPassword, newPassword) => {
    return apiClient.changePassword(oldPassword, newPassword);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, error, login, logout, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
