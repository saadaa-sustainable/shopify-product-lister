'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { IconLayers } from '@/components/ui/icons';

interface VirtualTableProps {
  data: any[];
  columns: string[];
  rowHeight: number;
  visibleRows?: number;
}

function isNumeric(v: unknown): boolean {
  if (typeof v === 'number') return true;
  if (typeof v === 'string' && v.trim() !== '') return !Number.isNaN(Number(v));
  return false;
}

export default function VirtualTable({ data, columns, rowHeight = 40, visibleRows = 10 }: VirtualTableProps) {
  const [scrollOffset, setScrollOffset] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const totalHeight = data.length * rowHeight;
  const startIndex = useMemo(() => Math.max(0, Math.floor(scrollOffset / rowHeight)), [scrollOffset, rowHeight]);
  const endIndex = useMemo(() => Math.min(data.length, startIndex + visibleRows + 2), [startIndex, data.length, visibleRows]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollOffset(e.currentTarget.scrollTop);
  }, []);

  const visibleData = useMemo(() => data.slice(startIndex, endIndex), [data, startIndex, endIndex]);

  const paddingBefore = startIndex * rowHeight;
  const paddingAfter = (data.length - endIndex) * rowHeight;

  if (data.length === 0) {
    return (
      <div className="panel flex flex-col items-center justify-center text-center px-4 py-10 gap-2">
        <span style={{ color: 'var(--text-tertiary)' }}><IconLayers size={22} /></span>
        <p className="microlabel">No rows</p>
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Parsed rows will appear here once a file is loaded.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="panel overflow-x-auto"
      style={{
        maxHeight: '360px',
        overflowY: 'auto',
        position: 'relative'
      }}
    >
      <div
        style={{
          paddingTop: paddingBefore,
          paddingBottom: paddingAfter,
          minWidth: 'max-content'
        }}
      >
        <table className="text-xs">
          <thead className="sticky top-0">
            <tr>
              {columns.map(col => (
                <th key={col} className="microlabel px-3 py-2.5 text-left whitespace-nowrap"
                    style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-primary)' }}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleData.map((row, index) => {
              const actualIndex = startIndex + index;
              return (
                <tr
                  key={actualIndex}
                  className="border-t transition-colors hover:bg-[var(--bg-muted)]"
                  style={{ borderColor: 'var(--border-soft)' }}
                >
                  {columns.map((col, colIndex) => (
                    <td
                      key={colIndex}
                      className={`px-3 py-2 whitespace-nowrap max-w-[200px] truncate${isNumeric(row[col]) ? ' mono-num' : ''}`}
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {String(row[col] || '—')}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Scrollbar tracker for smooth scrolling */}
      <div
        className="absolute left-0 top-0 w-full h-full pointer-events-none"
        style={{
          height: `${totalHeight}px`,
          pointerEvents: 'none'
        }}
      />
    </div>
  );
}
