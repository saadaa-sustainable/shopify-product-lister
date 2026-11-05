'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Search, X } from 'lucide-react'
import { recordsToCsv } from '@/lib/master-hub'

/**
 * KPI drill-down — every coverage number opens the exact rows behind it.
 * Universal search plus a dropdown per filterable column; the table scrolls
 * inside the panel, never the page.
 */

export interface DrillColumn {
  key: string
  label: string
  /** min width in px for the horizontal-scroll table */
  width?: number
  align?: 'left' | 'right'
  /** renders a dropdown filter for this column (distinct values / Yes–No) */
  filterable?: boolean
  type?: 'boolean' | 'text'
}

export type DrillRow = Record<string, string | number | boolean | null | undefined>

export interface DrillSpec {
  title: string
  note?: string
  columns: DrillColumn[]
  rows: DrillRow[]
}

const PAGE = 120

function cellText(value: DrillRow[string]): string {
  if (value === true) return '✓'
  if (value === false || value === null || value === undefined || value === '') return '—'
  return String(value)
}

function fileSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kpi-rows'
}

export function Drilldown({ spec, onClose }: { spec: DrillSpec; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({})
  const searchRef = useRef<HTMLInputElement>(null)

  const filterColumns = useMemo(() => spec.columns.filter(c => c.filterable), [spec])
  // Distinct values per filterable column, from the rows themselves — never stale.
  const optionsByColumn = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const col of filterColumns) {
      if (col.type === 'boolean') { map.set(col.key, ['Yes', 'No']); continue }
      const values = [...new Set(spec.rows.map(row => cellText(row[col.key])).filter(v => v !== '—'))].sort()
      if (values.length > 1 && values.length <= 60) map.set(col.key, values)
    }
    return map
  }, [spec.rows, filterColumns])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.requestAnimationFrame(() => searchRef.current?.focus())
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const words = q ? q.split(/\s+/) : []
    const active = Object.entries(columnFilters).filter(([, v]) => v !== '')
    return spec.rows.filter(row => {
      for (const [key, wanted] of active) {
        const col = spec.columns.find(c => c.key === key)
        if (col?.type === 'boolean') {
          if ((row[key] === true ? 'Yes' : 'No') !== wanted) return false
        } else if (cellText(row[key]) !== wanted) return false
      }
      if (words.length === 0) return true
      const haystack = spec.columns.map(c => cellText(row[c.key])).join(' ').toLowerCase()
      return words.every(w => haystack.includes(w))
    })
  }, [spec, query, columnFilters])

  const filtersActive = query !== '' || Object.values(columnFilters).some(v => v !== '')

  const exportCsv = () => {
    if (filtered.length === 0) return
    const csv = recordsToCsv(spec.columns, filtered)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${fileSlug(spec.title)}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      data-modal-overlay
      className="fixed inset-0 z-[720] flex items-end justify-center bg-[rgba(22,21,19,0.55)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog" aria-modal="true" aria-label={spec.title}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[18px] bg-[var(--k-paper)] shadow-[0_12px_48px_rgba(40,36,28,0.35)] sm:max-h-[86vh] sm:max-w-5xl sm:rounded-[18px]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--k-line-4)] bg-white px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--k-ink)]">{spec.title}</h2>
            <p className="mt-0.5 text-[11px] text-[var(--k-mute-2)]">
              {filtered.length.toLocaleString('en-IN')} of {spec.rows.length.toLocaleString('en-IN')} rows · matches this KPI definition
            </p>
            {spec.note && <p className="mt-1 text-[10.5px] text-[#B57514]">{spec.note}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={exportCsv} disabled={filtered.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--k-line)] bg-white px-2.5 text-[11px] font-semibold text-[var(--k-mute)] hover:bg-[var(--k-chip-bg)] disabled:cursor-not-allowed disabled:opacity-45">
              <Download size={12} aria-hidden /> Export CSV
            </button>
            <button type="button" onClick={onClose} aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--k-line)] bg-white text-[var(--k-mute)] hover:bg-[var(--k-chip-bg)]">
              <X size={14} aria-hidden />
            </button>
          </div>
        </div>

        <div className="border-b border-[var(--k-line-4)] bg-white px-4 py-2.5 sm:px-5">
          <label className="relative block">
            <Search size={13} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--k-mute-2)]" />
            <input
              ref={searchRef} aria-label="Search rows" value={query}
              onChange={e => { setQuery(e.target.value); setLimit(PAGE) }}
              placeholder="Search anything in these rows…"
              className="h-9 w-full rounded-[9px] border border-[var(--k-line-hover)] bg-[var(--k-paper)] pl-9 pr-3 text-[12px] text-[var(--k-ink)] outline-none focus:ring-2 focus:ring-[var(--k-sand)]/30"
            />
          </label>
          {optionsByColumn.size > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {filterColumns.map(col => {
                const options = optionsByColumn.get(col.key)
                if (!options) return null
                return (
                  <select
                    key={col.key} aria-label={`Filter by ${col.label}`}
                    value={columnFilters[col.key] ?? ''}
                    onChange={e => { setColumnFilters(prev => ({ ...prev, [col.key]: e.target.value })); setLimit(PAGE) }}
                    className="h-8 min-w-0 rounded-[8px] border border-[var(--k-line-hover)] bg-[var(--k-paper)] px-2 text-[11.5px] text-[#4A463E] outline-none focus:ring-2 focus:ring-[var(--k-sand)]/30"
                  >
                    <option value="">{col.label} — all</option>
                    {options.map(option => <option key={option} value={option}>{option}</option>)}
                  </select>
                )
              })}
              {filtersActive && (
                <button type="button"
                  onClick={() => { setQuery(''); setColumnFilters({}); setLimit(PAGE) }}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--k-line)] bg-white px-2.5 text-[11px] font-semibold text-[var(--k-mute)] hover:bg-[var(--k-chip-bg)]">
                  <X size={11} aria-hidden /> Clear
                </button>
              )}
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {filtered.length === 0 ? (
            <p className="px-5 py-10 text-center text-[12px] text-[var(--k-mute-2)]">No rows match search.</p>
          ) : (
            <table className="w-full border-collapse text-[12px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[#F5F1E6]">
                  {spec.columns.map(col => (
                    <th key={col.key} style={{ minWidth: col.width ?? 120 }}
                      className={`whitespace-nowrap border-b border-[var(--k-line)] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--k-mute)] ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDE6] bg-white">
                {filtered.slice(0, limit).map((row, i) => (
                  <tr key={i} className="hover:bg-[#FCFAF3]">
                    {spec.columns.map(col => {
                      const value = row[col.key]
                      return (
                        <td key={col.key}
                          className={`whitespace-nowrap px-3 py-1.5 ${col.align === 'right' ? 'text-right tabular-nums' : 'text-left'} ${value === true ? 'font-semibold text-[var(--k-green)]' : value === false ? 'text-[var(--k-mute-2)]' : 'text-[var(--k-ink)]'}`}>
                          {cellText(value)}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {filtered.length > limit && (
          <div className="border-t border-[var(--k-line-4)] bg-white px-4 py-2.5 text-center">
            <button type="button" onClick={() => setLimit(n => n + PAGE)}
              className="h-8 rounded-[8px] border border-[var(--k-line)] bg-white px-4 text-[11.5px] font-semibold text-[var(--k-mute)] hover:bg-[var(--k-chip-bg)]">
              Show more ({(filtered.length - limit).toLocaleString('en-IN')} remaining)
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
