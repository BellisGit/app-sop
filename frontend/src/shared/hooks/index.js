/**
 * 共享 hooks
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import apiClient from '../api/client';

/**
 * 搜索 hook
 */
export function useSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const timerRef = useRef(null);
  const suggestTimerRef = useRef(null);

  // 搜索
  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    setLoading(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        const data = await apiClient.searchHybrid(query);
        setResults(data || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 500);
    return () => clearTimeout(timerRef.current);
  }, [query]);

  // 联想
  useEffect(() => {
    if (query.length < 1) { setSuggestions([]); setShowSuggestions(false); return; }
    clearTimeout(suggestTimerRef.current);
    suggestTimerRef.current = setTimeout(async () => {
      try {
        const data = await apiClient.suggest(query, 10);
        setSuggestions(data || []);
        setShowSuggestions((data || []).length > 1);
      } catch {
        setSuggestions([]);
      }
    }, 200);
    return () => clearTimeout(suggestTimerRef.current);
  }, [query]);

  const selectSuggestion = useCallback((suggestion) => {
    setQuery(suggestion);
    setShowSuggestions(false);
  }, []);

  return { query, setQuery, results, loading, suggestions, showSuggestions, setShowSuggestions, selectSuggestion };
}

/**
 * 设备列表 hook
 */
export function useDevices() {
  const [devices, setDevices] = useState([]);
  const [online, setOnline] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchDevices = useCallback(async () => {
    setLoading(true);
    try {
      const [devs, onl] = await Promise.all([
        apiClient.getDevices(),
        apiClient.getOnlineDevices(),
      ]);
      setDevices(devs || []);
      setOnline(onl?.online_uuids || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const getDeviceStatus = useCallback((uuid) => {
    return online.includes(uuid) ? 'online' : 'offline';
  }, [online]);

  useEffect(() => { fetchDevices(); }, [fetchDevices]);

  return { devices, loading, error, fetchDevices, getDeviceStatus, online };
}

/**
 * 设备命令 hook
 */
export function useDeviceCommands() {
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState([]);
  const [stats, setStats] = useState(null);

  const sendCommand = useCallback(async (deviceUuid, commandType, payload) => {
    setSending(true);
    try {
      const result = await apiClient.sendCommand(deviceUuid, commandType, payload);
      return result;
    } finally {
      setSending(false);
    }
  }, []);

  const sendToAll = useCallback(async (commandType, payload) => {
    setSending(true);
    try {
      return await apiClient.broadcastCommand(commandType, payload);
    } finally {
      setSending(false);
    }
  }, []);

  const fetchHistory = useCallback(async (deviceId = null) => {
    const data = await apiClient.getCommandHistory(deviceId);
    setHistory(data || []);
    return data;
  }, []);

  const fetchStats = useCallback(async () => {
    const data = await apiClient.getCommandStats();
    setStats(data);
    return data;
  }, []);

  return { sending, history, stats, sendCommand, sendToAll, fetchHistory, fetchStats };
}
