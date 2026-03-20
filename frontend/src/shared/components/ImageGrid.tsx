/**
 * 图片网格组件
 */
import React, { useState } from 'react';
import apiClient from '../api/client';

const IconClose = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
  </svg>
);

interface ImageGridProps {
  results?: SearchResult[];
  onSelect?: (result: SearchResult) => void;
  selectable?: boolean;
  selected?: SearchResult | null;
}

export default function ImageGrid({ results, onSelect, selectable, selected }: ImageGridProps) {
  const [viewer, setViewer] = useState<string | null>(null);

  const getImgSrc = (path: string) => {
    if (!path) return '';
    return apiClient.getImageUrl(path);
  };

  return (
    <>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
        gap: 12, padding: '8px 0',
      }}>
        {(results || []).map((r, i) => (
          <div key={i} onClick={() => onSelect?.(r)}
            style={{
              border: selectable && selected?.id === r.id ? '3px solid var(--accent)' : '2px solid var(--border)',
              borderRadius: 8, overflow: 'hidden', cursor: onSelect ? 'pointer' : 'default',
              position: 'relative', transition: 'all 0.2s',
              background: 'var(--bg-tertiary)',
            }}>
            <img
              src={getImgSrc(r.image_path || r.imageUrl || '')}
              alt={r.job_name || ''}
              style={{ width: '100%', aspectRatio: '3/4', objectFit: 'cover', display: 'block' }}
              onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
              onDoubleClick={() => setViewer(r.image_path || r.imageUrl || null)}
            />
            <div style={{ padding: '8px 10px', fontSize: 13 }}>
              <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.job_name || '未知'}
              </div>
              <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 2 }}>
                {r.page_num ? `第 ${r.page_num} 页` : ''}
                {r.similarity !== undefined ? ` · ${(r.similarity * 100).toFixed(0)}%` : ''}
              </div>
            </div>
          </div>
        ))}
      </div>

      {viewer && (
        <div style={{
          position: 'fixed',
          width: '100vw',
          height: '100vh',
          background: '#000',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          overflow: 'hidden',
        }} onClick={() => setViewer(null)}>
          <button style={{
            position: 'absolute', top: 16, right: 20,
            background: 'rgba(255,255,255,0.1)', border: 'none',
            color: 'white', cursor: 'pointer', padding: 8,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            borderRadius: '50%',
            zIndex: 10000,
          }} onClick={(e) => { e.stopPropagation(); setViewer(null); }}>
            <IconClose />
          </button>
          <img
            src={getImgSrc(viewer)}
            alt=""
            style={{
              width: '100vw',
              height: '100vh',
              objectFit: 'cover',
              objectPosition: 'center center',
            }}
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
