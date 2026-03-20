/**
 * 搜索框组件
 */
import React, { useState, useRef, ReactNode } from 'react';

const LISTBOX_ID = 'search-listbox';

interface SearchBoxProps {
  query: string;
  onChange: (value: string) => void;
  onSearch?: () => void;
  suggestions: string[];
  showSuggestions: boolean;
  onSelectSuggestion: (suggestion: string) => void;
  onClearSuggestions: () => void;
  loading: boolean;
  onShowSuggestionsChange?: (show: boolean) => void;
}

export default function SearchBox({
  query, onChange, onSearch, suggestions, showSuggestions,
  onSelectSuggestion, onClearSuggestions, loading,
  onShowSuggestionsChange,
}: SearchBoxProps) {
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { onClearSuggestions(); setSelectedIndex(-1); }
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (showSuggestions && suggestions.length > 0) {
        setSelectedIndex(prev => prev < suggestions.length - 1 ? prev + 1 : 0);
      }
    }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (showSuggestions && suggestions.length > 0) {
        setSelectedIndex(prev => prev > 0 ? prev - 1 : suggestions.length - 1);
      }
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

  const handleFocus = () => {
    if (suggestions.length > 1 && onShowSuggestionsChange) {
      onShowSuggestionsChange(true);
    }
  };

  const highlight = (text: string): ReactNode => {
    if (!query) return text;
    const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = text.split(regex);
    return parts.map((p, i) => regex.test(p)
      ? <mark key={i} style={{ background: 'var(--accent-light)', borderRadius: 2, color: 'inherit' }}>{p}</mark>
      : p);
  };

  const activeDescendantId = selectedIndex >= 0 ? `search-option-${selectedIndex}` : undefined;

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <svg style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          ref={inputRef}
          value={query}
          onChange={e => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          placeholder="输入作业名、关键词..."
          aria-label="搜索作业"
          aria-autocomplete="list"
          aria-controls={LISTBOX_ID}
          aria-activedescendant={activeDescendantId}
          style={{
            width: '100%', height: 40, padding: '0 40px 0 42px',
            fontSize: 15, border: '1px solid var(--border)', borderRadius: 8,
            outline: 'none', boxSizing: 'border-box', background: 'var(--bg-secondary)', color: 'var(--text-primary)',
            lineHeight: '40px',
          }}
        />
        {loading && (
          <svg
            className="searchbox-spinner"
            style={{ position: 'absolute', right: 12, top: 12, color: 'var(--text-muted)' }}
            width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          >
            <circle cx="12" cy="12" r="10" strokeDasharray="31.4" strokeDashoffset="10"/>
          </svg>
        )}
      </div>
      {showSuggestions && suggestions.length > 0 && (
        <div
          ref={dropdownRef}
          id={LISTBOX_ID}
          role="listbox"
          aria-label="搜索建议"
          style={{
            position: 'absolute', top: '100%', left: 0, right: 0,
            background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: 8,
            boxShadow: '0 4px 16px var(--shadow-md)', zIndex: 1000, maxHeight: 300, overflow: 'auto',
          }}
        >
          {suggestions.map((item, idx) => (
            <div
              key={idx}
              id={`search-option-${idx}`}
              role="option"
              aria-selected={selectedIndex === idx}
              onClick={() => { onSelectSuggestion(item); setSelectedIndex(-1); }}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-tertiary)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = selectedIndex === idx ? 'var(--bg-tertiary)' : 'transparent'; }}
              style={{
                padding: '10px 16px', cursor: 'pointer',
                background: selectedIndex === idx ? 'var(--bg-tertiary)' : 'transparent',
              }}
            >
              {highlight(item)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
