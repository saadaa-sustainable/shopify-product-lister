'use client';

import { useMemo, useState } from 'react';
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

interface PreviewTableProps {
  rows: ProductRow[];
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
 * Interactive preview of the parsed spreadsheet — every column, every row, and
 * every value in full. Search, per-column scoping, sort, column visibility and
 * an incomplete-rows filter all run client-side over the already-parsed rows.
 */
export default function PreviewTable({ rows }: PreviewTableProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('__all__');
  const [sort, setSort] = useState<{ key: string; dir: SortDir } | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const term = useDebounced(query, 200);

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
  }

  const filtered = visible.length !== rows.length;
  const dirty = filtered || sort !== null || hidden.size > 0;
  // Scoping to a hidden column would silently match nothing.
  const scopeValid = scope === '__all__' || columns.includes(scope);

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

      <p className="mb-2 text-xs font-mono tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
        {filtered ? `${visible.length} of ${rows.length}` : `${rows.length}`} rows
        {' × '}
        {columns.length} column{columns.length !== 1 ? 's' : ''}
        {hidden.size > 0 && ` (${hidden.size} hidden)`}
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
          <table className="text-xs" style={{ minWidth: 'max-content', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead className="sticky top-0" style={{ zIndex: 2 }}>
              <tr>
                <th
                  className="sticky left-0 px-3 py-2.5 text-left font-semibold"
                  style={{ background: 'var(--bg-muted)', color: 'var(--text-tertiary)', zIndex: 3 }}
                >
                  #
                </th>
                {columns.map(k => {
                  const active = sort?.key === k;
                  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
                  return (
                    <th
                      key={k}
                      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                      className="whitespace-nowrap p-0 text-left font-semibold"
                      style={{ background: 'var(--bg-muted)' }}
                    >
                      <button
                        onClick={() => cycleSort(k)}
                        className="flex w-full items-center gap-1.5 px-3 py-2.5 text-left transition-colors hover:bg-[var(--brand-tint)]"
                        style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                        title={`Sort by ${k}`}
                      >
                        {k}
                        <Icon
                          className="h-3 w-3 flex-shrink-0"
                          style={{ opacity: active ? 1 : 0.35 }}
                          aria-hidden="true"
                        />
                      </button>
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
                  {columns.map(k => {
                    const value = row[k] ?? '';
                    const inScope = scope === '__all__' || scope === k;
                    return (
                      <td
                        key={k}
                        className="whitespace-pre-wrap break-words px-3 py-2 align-top transition-colors group-hover:bg-[var(--bg-muted)]"
                        style={{
                          color: value ? 'var(--text-primary)' : 'var(--text-tertiary)',
                          minWidth: '110px',
                          maxWidth: '320px',
                        }}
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
