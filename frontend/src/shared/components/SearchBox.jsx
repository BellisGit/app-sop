/**
 * 搜索框组件
 */
import React, { useState, useRef } from 'react';

export default function SearchBox({ query, onChange, onSearch, suggestions, showSuggestions, onSelectSuggestion, onClearSuggestions, loading }) {
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') { onClearSuggestions(); setSelectedIndex(-1); }
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (showSuggestions && suggestions.length > 0)
        setSelectedIndex(prev => prev < suggestions.length - 1 ? prev + 1 : 0);
    }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (showSuggestions && suggestions.length > 0)
        setSelectedIndex(prev => prev > 0 ? prev - 1 : suggestions.length - 1);
    }
    else if (e.key === 'Enter') {
      if (showSuggestions && selectedIndex >= 0 && selectedIndex < suggestions.length) {
        e.preventDefault();
        onSelectSuggestion(suggestions[selectedIndex]);
        setSelectedIndex(-1);
      }
      onClearSuggestions();
    }
  };

  const highlight = (text) => {
    if (!query) return text;
    const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = text.split(regex);
    return parts.map((p, i) => regex.test(p)
      ? <mark key={i} style={{ background: 'rgba(255,200,0,0.3)', borderRadius: 2 }}>{p}</mark>
      : p);
  };

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <svg style={{ position: 'absolute', left: 12, top: 11, color: '#888' }} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          ref={inputRef}
          value={query}
          onChange={e => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => suggestions.length > 1 && onChange('')}
          placeholder="输入作业名、关键词..."
          style={{
            width: '100%', height: 40, padding: '0 40px 0 42px',
            fontSize: 15, border: '1px solid #ddd', borderRadius: 8,
            outline: 'none', boxSizing: 'border-box',
            lineHeight: '40px',
          }}
        />
        {loading && (
          <svg style={{ position: 'absolute', right: 12, top: 12, color: '#888', animation: 'spin 1s linear infinite' }}
            width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" strokeDasharray="31.4" strokeDashoffset="10"/>
          </svg>
        )}
      </div>
      {showSuggestions && suggestions.length > 0 && (
        <div ref={dropdownRef} style={{
          position: 'absolute', top: '100%', left: 0, right: 0,
          background: 'white', border: '1px solid #ddd', borderRadius: 8,
          boxShadow: '0 4px 12px rgba(0,0,0,0.1)', zIndex: 1000, maxHeight: 300, overflow: 'auto',
        }}>
          {suggestions.map((item, idx) => (
            <div key={idx} onClick={() => { onSelectSuggestion(item); setSelectedIndex(-1); }}
              style={{
                padding: '10px 16px', cursor: 'pointer',
                background: selectedIndex === idx ? '#f0f0f0' : 'transparent',
              }}>
              {highlight(item)}
            </div>
          ))}
        </div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
