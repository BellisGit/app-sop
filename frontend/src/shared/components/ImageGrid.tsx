/**
 * 图片网格组件 - 显示 SOP 卡片（按 PDF 分组）
 * - 合辑标题使用 pdf_name（完整文件名，不含 .pdf）
 * - 显示"共N页"而非"第X页"
 * - 双击预览大图
 */
import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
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

// 将 SearchResult[]（已按 pdf_path 分组）转换为带 allPages 的扩展类型
export type SopCardResult = SearchResult & {
  page_range?: string;   // "1" 或 "3-8"
  total_pages?: number;  // 该 PDF 总页数
  allPages?: SearchResult[]; // 所有页面
};

export default function ImageGrid({ results, onSelect, selectable, selected }: ImageGridProps) {
  const [viewer, setViewer] = useState<string | null>(null);

  useEffect(() => {
    if (!viewer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setViewer(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [!!viewer]);

  const getImgSrc = (path: string) => {
    if (!path) return '';
    return apiClient.getImageUrl(path);
  };

  // 按 pdf_path 分组，每组显示为一个 SOP 卡片
  const pdfGroups = useMemo<SopCardResult[]>(() => {
    const map = new Map<string, SearchResult[]>();
    for (const r of results || []) {
      const key = r.pdf_path || r.image_path || String(r.id);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return [...map.values()].map(group => {
      const sorted = [...group].sort((a, b) => (a.page_num || 0) - (b.page_num || 0));
      const startPage = sorted[0];
      const lastPage = sorted[sorted.length - 1];
      const rep: SopCardResult = {
        ...startPage,
        page_num: startPage.page_num,
        page_range: `${startPage.page_num}${lastPage !== startPage ? `-${lastPage.page_num}` : ''}`,
        total_pages: sorted.length,
        allPages: sorted,
      };
      return rep;
    });
  }, [results]);

  const overlayStyle = 'position:fixed;top:0;left:0;width:100vw;height:100vh;background:rgba(0,0,0,0.85);z-index:99999;display:flex;align-items:center;justify-content:center;';
  const btnStyle = 'position:fixed;top:16px;right:20px;background:rgba(255,255,255,0.9);color:#333;border:none;cursor:pointer;padding:8px 10px;border-radius:6px;z-index:100000;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:bold;box-shadow:0 2px 8px rgba(0,0,0,0.3);';
  const imgStyle = 'position:fixed;top:0;left:0;width:100vw;height:100vh;object-fit:fill;';

  const viewerContent = viewer ? (
    <div
      style={{ cssText: overlayStyle } as React.CSSProperties}
      onClick={() => setViewer(null)}>
      <button
        style={{ cssText: btnStyle } as React.CSSProperties}
        onClick={(e) => { e.stopPropagation(); setViewer(null); }}>
        <IconClose />
      </button>
      <img
        style={{ cssText: imgStyle } as React.CSSProperties}
        src={getImgSrc(viewer)}
        alt=""
        onClick={() => setViewer(null)}
      />
    </div>
  ) : null;

  return (
    <>
      <div
        onClick={e => e.stopPropagation()}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: 14, padding: '8px 0',
        }}>
        {pdfGroups.map((r, i) => {
          const isSelected = selected?.pdf_path === r.pdf_path || selected?.id === r.id;
          return (
            <div key={i} onClick={() => onSelect?.(r)}
              style={{
                border: selectable && isSelected ? '3px solid var(--accent)' : '2px solid var(--border)',
                borderRadius: 10, overflow: 'hidden', cursor: onSelect ? 'pointer' : 'default',
                position: 'relative', transition: 'all 0.2s',
                background: 'var(--bg-tertiary)',
                boxShadow: isSelected ? '0 4px 16px rgba(59,130,246,0.25)' : 'none',
              }}>
              {/* 缩略图（使用当前页面的图） */}
              <img
                src={getImgSrc(r.image_path || r.image_url || '')}
                alt={r.job_name || r.pdf_name || ''}
                style={{ width: '100%', aspectRatio: '3/4', objectFit: 'cover', display: 'block' }}
                onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                onDoubleClick={() => setViewer(r.image_path || r.image_url || null)}
              />
              {/* 信息区域 */}
              <div style={{ padding: '10px 12px' }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r.job_name || r.pdf_name || '未知作业'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {r.total_pages !== undefined ? `共 ${r.total_pages} 页` : r.page_num ? `第 ${r.page_num} 页` : ''}
                  </span>
                  {r.similarity !== undefined && (
                    <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600 }}>
                      {(r.similarity * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
                {r.category && (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.category}{r.machine ? ` · ${r.machine}` : (r.process ? ` · ${r.process}` : '')}
                  </div>
                )}
              </div>
              {/* 已选标记 */}
              {isSelected && (
                <div style={{
                  position: 'absolute', top: 8, right: 8,
                  background: 'var(--accent)', color: 'white',
                  borderRadius: '50%', width: 22, height: 22,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 12, fontWeight: 700,
                }}>
                  ✓
                </div>
              )}
            </div>
          );
        })}
      </div>

      {viewerContent && createPortal(viewerContent, document.body)}
    </>
  );
}
