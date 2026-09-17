'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Columns3,
  FilterX,
  Search,
  SlidersHorizontal,
  Sparkles,
  WrapText,
  X,
} from 'lucide-react';
import type { ProductRow } from '@/context/wizard';
import { useDebounced } from '@/lib/useDebounced';
import { Button, EmptyState, Input, Select } from '@/components/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { gridContainer, listRow, springSnappy } from '@/lib/motion';

type SortDir = 'asc' | 'desc';

const INDEX_WIDTH = 48;
const MIN_WIDTH = 72;
/** Auto-fit ceiling. A description column fits at ~4000px, which scrolls forever. */
const MAX_AUTOFIT_WIDTH = 800;
/** px-3 either side, plus the header's sort and derived icons. */
const CELL_PADDING = 26;
const HEADER_PADDING = 46;
/** Columns that carry long prose get more room before the user resizes anything. */
const WIDE_COLUMNS: Record<string, number> = {
  description: 320,
  meta_description: 260,
  product_name: 240,
  product_type: 220,
  tags: 240,
  variant_weights: 200,
  option_values: 180,
};
const DEFAULT_WIDTH = 150;

export interface EditableColumn {
  key: string;
  options: { value: string; label: string }[];
  /** Called with the row's index in the original (unfiltered, unsorted) list. */
  onChange: (rowIndex: number, value: string) => void;
}

interface PreviewTableProps {
  rows: ProductRow[];
  /** Columns computed by the lister rather than read from the sheet. */
  derivedColumns?: string[];
  editableColumn?: EditableColumn;
}

/** Numeric when both sides parse cleanly, otherwise locale string compare. */
function compareValues(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (a !== '' && b !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/** Splits a cell on the search term so matches can be marked. */
function highlight(text: string, term: string) {
  if (!term) return text;
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (i === -1) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark
        className="rounded px-0.5"
        style={{ background: 'var(--brand-tint)', color: 'var(--text-primary)' }}
      >
        {text.slice(i, i + term.length)}
      </mark>
      {text.slice(i + term.length)}
    </>
  );
}

/**
 * Interactive preview of exactly what will be pushed to Shopify — sheet columns
 * plus the values the lister derives (product_type, final tags, PDP template).
 *
 * Rows are clipped to one line by default, spreadsheet-style, and every column
 * can be dragged wider from its right edge. Search, per-column scoping, sort,
 * column visibility and an incomplete-rows filter all run over the parsed rows.
 */
export default function PreviewTable({ rows, derivedColumns = [], editableColumn }: PreviewTableProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('__all__');
  const [sort, setSort] = useState<{ key: string; dir: SortDir } | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [widths, setWidths] = useState<Record<string, number>>({});
  // Leading columns pinned while scrolling right, like a spreadsheet's freeze
  // panes. Frozen by position, so hiding a column shifts what is pinned.
  const [frozen, setFrozen] = useState(1);
  const term = useDebounced(query, 200);
  const derived = useMemo(() => new Set(derivedColumns), [derivedColumns]);

  // Union of every row's keys, not just row 0's. A blank header cell in one row
  // would otherwise drop a column and shift the rest under the wrong headers.
  const allColumns = useMemo(
    () => [...new Set(rows.flatMap(r => Object.keys(r)))],
    [rows],
  );
  const columns = useMemo(
    () => allColumns.filter(c => !hidden.has(c)),
    [allColumns, hidden],
  );

  const widthOf = useCallback(
    (key: string) => widths[key] ?? WIDE_COLUMNS[key] ?? DEFAULT_WIDTH,
    [widths],
  );

  // Pointer-drag resize. The pointer is captured on the handle so the drag keeps
  // tracking even when the cursor leaves the (narrow) hit area.
  const dragRef = useRef<{ key: string; startX: number; startWidth: number } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const measureRef = useRef<CanvasRenderingContext2D | null>(null);

  /**
   * Double-click auto-fit, spreadsheet-style: widen the column to its longest
   * value so nothing stays clipped. Cells render on one line when clipped, so
   * newlines are measured as spaces. Capped — see MAX_AUTOFIT_WIDTH.
   */
  const autoFit = useCallback((key: string) => {
    const table = tableRef.current;
    if (!table) return;
    if (!measureRef.current) {
      measureRef.current = document.createElement('canvas').getContext('2d');
    }
    const ctx = measureRef.current;
    if (!ctx) return;

    const cs = getComputedStyle(table);
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;

    let widest = ctx.measureText(key).width + HEADER_PADDING;
    for (const row of rows) {
      const value = row[key];
      if (!value) continue;
      const w = ctx.measureText(value.replace(/\s+/g, ' ')).width + CELL_PADDING;
      if (w > widest) widest = w;
    }
    setWidths(w => ({
      ...w,
      [key]: Math.min(MAX_AUTOFIT_WIDTH, Math.max(MIN_WIDTH, Math.ceil(widest))),
    }));
  }, [rows]);

  const onResizeStart = useCallback((e: React.PointerEvent, key: string) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { key, startX: e.clientX, startWidth: widthOf(key) };
  }, [widthOf]);

  const onResizeMove = useCallback((e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const next = Math.max(MIN_WIDTH, drag.startWidth + (e.clientX - drag.startX));
    setWidths(w => ({ ...w, [drag.key]: next }));
  }, []);

  const onResizeEnd = useCallback((e: React.PointerEvent) => {
    if (dragRef.current) (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    dragRef.current = null;
  }, []);

  const visible = useMemo(() => {
    const needle = term.trim().toLowerCase();
    const searchIn = scope === '__all__' ? columns : [scope];

    let out = rows.map((row, index) => ({ row, index }));

    if (needle) {
      out = out.filter(({ row }) =>
        searchIn.some(c => (row[c] ?? '').toLowerCase().includes(needle)),
      );
    }
    if (incompleteOnly) {
      out = out.filter(({ row }) => columns.some(c => !(row[c] ?? '').trim()));
    }
    if (sort) {
      const { key, dir } = sort;
      out = [...out].sort((a, b) => {
        const r = compareValues(a.row[key] ?? '', b.row[key] ?? '');
        return dir === 'asc' ? r : -r;
      });
    }
    return out;
  }, [rows, columns, term, scope, incompleteOnly, sort]);

  function cycleSort(key: string) {
    setSort(prev => {
      if (prev?.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  }

  function toggleColumn(key: string) {
    setHidden(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function reset() {
    setQuery('');
    setScope('__all__');
    setSort(null);
    setHidden(new Set());
    setIncompleteOnly(false);
    setWidths({});
    setFrozen(1);
  }

  // Left offset of each frozen column: the index gutter plus everything pinned
  // before it.
  const frozenCount = Math.min(frozen, columns.length);
  const leftOffsets = useMemo(() => {
    const out: number[] = [];
    let x = INDEX_WIDTH;
    for (let i = 0; i < frozenCount; i++) {
      out.push(x);
      x += widthOf(columns[i]);
    }
    return out;
  }, [columns, frozenCount, widthOf]);

  const filtered = visible.length !== rows.length;
  const dirty = filtered || sort !== null || hidden.size > 0 || Object.keys(widths).length > 0 || frozen !== 1;
  // Scoping to a hidden column would silently match nothing.
  const scopeValid = scope === '__all__' || columns.includes(scope);
  const tableWidth = INDEX_WIDTH + columns.reduce((sum, c) => sum + widthOf(c), 0);

  return (
    <div>
      {/* Controls */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--text-tertiary)' }}
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }}
            placeholder={scope === '__all__' ? 'Search every column…' : `Search ${scope}…`}
            aria-label="Search preview rows"
            className="w-full pl-9 pr-9 text-sm"
          />
          <AnimatePresence>
            {query && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={springSnappy}
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1"
                style={{ color: 'var(--text-tertiary)' }}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <Select
          value={scope}
          onChange={e => setScope(e.target.value)}
          aria-label="Limit search to a column"
          className="text-xs"
          style={{ maxWidth: '190px' }}
        >
          <option value="__all__">All columns</option>
          {columns.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>

        <Select
          value={String(frozen)}
          onChange={e => setFrozen(Number(e.target.value))}
          aria-label="Number of columns to freeze"
          className="text-xs"
          style={{ maxWidth: '150px' }}
          title="Keep the leading columns pinned while scrolling right"
        >
          <option value="0">Freeze none</option>
          <option value="1">Freeze 1 column</option>
          <option value="2">Freeze 2 columns</option>
          <option value="3">Freeze 3 columns</option>
        </Select>

        <Button
          variant={expanded ? 'primary' : 'secondary'}
          size="sm"
          className="text-xs"
          aria-pressed={expanded}
          onClick={() => setExpanded(v => !v)}
          title={expanded ? 'Clip each cell to one line' : 'Wrap cells to show the full value'}
        >
          <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
          {expanded ? 'Clip rows' : 'Expand rows'}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm" className="text-xs">
              <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
              Columns
              <span className="font-mono tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                {columns.length}/{allColumns.length}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-[320px] overflow-y-auto">
            <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
            {allColumns.map(c => {
              const shown = !hidden.has(c);
              return (
                <DropdownMenuItem
                  key={c}
                  onSelect={e => { e.preventDefault(); toggleColumn(c); }}
                  className="min-h-0 py-1.5 text-xs"
                >
                  <Check
                    className="h-3.5 w-3.5 flex-shrink-0"
                    style={{ opacity: shown ? 1 : 0, color: 'var(--text-link)' }}
                    aria-hidden="true"
                  />
                  <span className="font-mono">{c}</span>
                  {derived.has(c) && (
                    <Sparkles className="ml-auto h-3 w-3" style={{ color: 'var(--text-link)' }} aria-hidden="true" />
                  )}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={e => { e.preventDefault(); setHidden(new Set()); }}
              className="min-h-0 py-1.5 text-xs"
            >
              Show all columns
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant={incompleteOnly ? 'primary' : 'secondary'}
          size="sm"
          className="text-xs"
          aria-pressed={incompleteOnly}
          onClick={() => setIncompleteOnly(v => !v)}
          title="Show only rows with at least one empty cell"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Incomplete only
        </Button>

        <AnimatePresence>
          {dirty && (
            <motion.div
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -4 }}
              transition={springSnappy}
            >
              <Button variant="ghost" size="sm" className="text-xs" onClick={reset}>
                <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="mb-2 flex flex-wrap items-center gap-x-2 text-xs font-mono tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
        <span>
          {filtered ? `${visible.length} of ${rows.length}` : `${rows.length}`} rows
          {' × '}
          {columns.length} column{columns.length !== 1 ? 's' : ''}
          {hidden.size > 0 && ` (${hidden.size} hidden)`}
        </span>
        {derived.size > 0 && (
          <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-link)' }}>
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {[...derived].join(', ')} generated by the lister
          </span>
        )}
      </p>

      {!scopeValid && (
        <p className="mb-2 text-xs" style={{ color: 'var(--warning-text)' }} role="status">
          Search is scoped to <span className="font-mono">{scope}</span>, which is hidden. Show that column or switch back to all columns.
        </p>
      )}

      {visible.length === 0 ? (
        <div className="rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
          <EmptyState
            icon={<Search className="h-7 w-7" aria-hidden="true" />}
            title="No rows match"
            hint="Try a shorter search term, or reset the filters."
          />
        </div>
      ) : (
        <div
          className="overflow-auto rounded-xl border"
          style={{ borderColor: 'var(--border-primary)', maxHeight: '60vh' }}
        >
          <table
            ref={tableRef}
            className="text-xs"
            style={{ tableLayout: 'fixed', width: tableWidth, borderCollapse: 'separate', borderSpacing: 0 }}
          >
            <colgroup>
              <col style={{ width: INDEX_WIDTH }} />
              {columns.map(c => <col key={c} style={{ width: widthOf(c) }} />)}
            </colgroup>
            <thead className="sticky top-0" style={{ zIndex: 2 }}>
              <tr>
                <th
                  className="sticky left-0 bg-[var(--bg-muted)] px-3 py-2.5 text-left font-semibold"
                  style={{ color: 'var(--text-tertiary)', zIndex: 3 }}
                >
                  #
                </th>
                {columns.map((k, ci) => {
                  const active = sort?.key === k;
                  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
                  const isFrozen = ci < frozenCount;
                  return (
                    <th
                      key={k}
                      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                      className={`relative bg-[var(--bg-muted)] p-0 text-left font-semibold ${isFrozen ? 'sticky' : ''}`}
                      style={isFrozen ? { left: leftOffsets[ci], zIndex: 3 } : undefined}
                    >
                      <button
                        onClick={() => cycleSort(k)}
                        className="flex w-full items-center gap-1 overflow-hidden px-3 py-2.5 text-left transition-colors hover:bg-[var(--brand-tint)]"
                        style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                        title={`Sort by ${k}`}
                      >
                        {derived.has(k) && (
                          <Sparkles className="h-3 w-3 flex-shrink-0" style={{ color: 'var(--text-link)' }} aria-hidden="true" />
                        )}
                        <span className="truncate">{k}</span>
                        <Icon
                          className="ml-auto h-3 w-3 flex-shrink-0"
                          style={{ opacity: active ? 1 : 0.35 }}
                          aria-hidden="true"
                        />
                      </button>
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Resize ${k}`}
                        onPointerDown={e => onResizeStart(e, k)}
                        onPointerMove={onResizeMove}
                        onPointerUp={onResizeEnd}
                        onPointerCancel={onResizeEnd}
                        onDoubleClick={() => autoFit(k)}
                        className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize touch-none hover:bg-[var(--brand-primary)]"
                        title="Drag to resize · double-click to fit the widest value"
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <motion.tbody
              key={`${term}|${scope}|${incompleteOnly}|${sort?.key ?? ''}${sort?.dir ?? ''}`}
              variants={gridContainer(visible.length)}
              initial="hidden"
              animate="visible"
            >
              {visible.map(({ row, index }) => (
                <motion.tr
                  key={index}
                  variants={listRow}
                  className="group border-t"
                  style={{ borderColor: 'var(--border-soft)' }}
                >
                  <td
                    className="sticky left-0 bg-[var(--bg-white)] px-3 py-2 align-top font-mono tabular-nums transition-colors group-hover:bg-[var(--bg-muted)]"
                    style={{ color: 'var(--text-tertiary)', zIndex: 1 }}
                  >
                    {index + 1}
                  </td>
                  {columns.map((k, ci) => {
                    const value = row[k] ?? '';
                    const inScope = scope === '__all__' || scope === k;
                    const isFrozen = ci < frozenCount;
                    // A frozen cell must paint its own background or the
                    // scrolling columns show through underneath it.
                    const frozenCls = isFrozen ? 'sticky bg-[var(--bg-white)]' : '';
                    const frozenStyle = isFrozen ? { left: leftOffsets[ci], zIndex: 1 } : undefined;

                    if (editableColumn && editableColumn.key === k) {
                      return (
                        <td
                          key={k}
                          className={`px-2 py-1.5 align-top transition-colors group-hover:bg-[var(--bg-muted)] ${frozenCls}`}
                          style={frozenStyle}
                        >
                          <Select
                            value={value}
                            onChange={e => editableColumn.onChange(index, e.target.value)}
                            aria-label={`${k} for row ${index + 1}`}
                            className="w-full py-1 text-xs"
                            style={{ minHeight: 0 }}
                          >
                            {editableColumn.options.map(o => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </Select>
                        </td>
                      );
                    }

                    return (
                      <td
                        key={k}
                        title={value || undefined}
                        className={`px-3 py-2 align-top transition-colors group-hover:bg-[var(--bg-muted)] ${frozenCls} ${
                          expanded ? 'whitespace-pre-wrap break-words' : 'overflow-hidden text-ellipsis whitespace-nowrap'
                        }`}
                        style={{ color: value ? 'var(--text-primary)' : 'var(--text-tertiary)', ...frozenStyle }}
                      >
                        {value ? (inScope ? highlight(value, term.trim()) : value) : '—'}
                      </td>
                    );
                  })}
                </motion.tr>
              ))}
            </motion.tbody>
          </table>
        </div>
      )}
    </div>
  );
}
