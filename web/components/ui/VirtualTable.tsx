'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface VirtualTableProps {
  data: any[];
  columns: string[];
  rowHeight: number;
  visibleRows?: number;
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

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="overflow-x-auto rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] backdrop-blur-lg shadow-[var(--shadow-sm)]"
      style={{
        maxHeight: '360px',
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
          <thead className="sticky top-0 z-10">
            <tr
              style={{
                /* Brand tint layered over an opaque surface so sticky header stays legible. */
                background: 'linear-gradient(var(--accent-soft), var(--accent-soft)), var(--bg-white)',
              }}
            >
              {columns.map(col => (
                <th key={col} className="px-3 py-2.5 text-left font-semibold whitespace-nowrap text-[var(--text-secondary)] border-b border-[var(--border-soft)]">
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
                  className="border-t border-[var(--border-soft)] transition-colors hover:bg-[var(--accent-soft)]"
                >
                  {columns.map((col, colIndex) => {
                    const raw = row[col];
                    const isNumeric =
                      typeof raw === 'number' ||
                      (typeof raw === 'string' && raw.trim() !== '' && !Number.isNaN(Number(raw)));
                    return (
                      <td
                        key={colIndex}
                        className={cn(
                          'px-3 py-2 whitespace-nowrap max-w-[200px] truncate text-[var(--text-primary)]',
                          isNumeric && 'font-mono tabular-nums',
                        )}
                      >
                        {String(row[col] || '—')}
                      </td>
                    );
                  })}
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
