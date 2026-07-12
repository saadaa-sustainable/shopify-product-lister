'use client'

import type { ReactNode } from 'react'
import HelpTips from '@/components/ui/HelpTips'
import { Button, Input, Select } from '@/components/ui'

export type FilterField = 'tag' | 'title' | 'status' | 'vendor' | 'product_type'
export type FilterOperator = 'contains_all' | 'contains_any' | 'equals' | 'not_contains'

export interface FilterRule {
  id: string
  field: FilterField
  operator: FilterOperator
  value: string
}

const FIELDS: { value: FilterField; label: string }[] = [
  { value: 'tag', label: 'Tag' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'product_type', label: 'Product Type' },
]

const OPERATORS: { value: FilterOperator; label: string }[] = [
  { value: 'contains_all', label: 'contains all of' },
  { value: 'contains_any', label: 'contains any of' },
  { value: 'equals', label: 'equals' },
  { value: 'not_contains', label: 'does not contain' },
]

interface ImageSearchBarProps {
  filters: FilterRule[]
  searching: boolean
  searchError: string | null
  hasResults: boolean
  helpTips: { icon: ReactNode; text: string }[]
  onAddRule: () => void
  onRemoveRule: (id: string) => void
  onUpdateRule: (id: string, updates: Partial<FilterRule>) => void
  onSearch: () => void
  onLoadRecent: () => void
}

export default function ImageSearchBar({
  filters, searching, searchError, hasResults, helpTips,
  onAddRule, onRemoveRule, onUpdateRule, onSearch, onLoadRecent,
}: ImageSearchBarProps) {
  return (
    <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 shadow-[var(--shadow-xs)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-tint)] text-[var(--text-link)]" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold text-[var(--text-primary)]">Find products</h2>
          <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">Filter by tag, title, status, vendor, or product type.</p>
        </div>
        {!hasResults && !searching && (
          <button onClick={onLoadRecent} className="min-h-11 rounded-lg px-3 text-xs font-semibold text-[var(--text-link)] transition-colors hover:bg-[var(--brand-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
            Show recent
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {filters.map(rule => (
          // Mobile: field + operator inline on row 1, value (+ remove) on row 2. ≥sm: one 4-column row.
          <div key={rule.id} className="grid grid-cols-2 gap-2 sm:grid-cols-[9rem_11rem_minmax(12rem,1fr)_2.75rem]">
            <Select aria-label="Filter field" className="min-w-0" value={rule.field} onChange={event => onUpdateRule(rule.id, { field: event.target.value as FilterField })}>
              {FIELDS.map(field => <option key={field.value} value={field.value}>{field.label}</option>)}
            </Select>
            <Select aria-label="Filter operator" className="min-w-0" value={rule.operator} onChange={event => onUpdateRule(rule.id, { operator: event.target.value as FilterOperator })}>
              {OPERATORS.map(operator => <option key={operator.value} value={operator.value}>{operator.label}</option>)}
            </Select>
            <div className="col-span-2 flex gap-2 sm:contents">
              <Input
                type="text"
                className="min-w-0 flex-1"
                value={rule.value}
                onChange={event => onUpdateRule(rule.id, { value: event.target.value })}
                placeholder="Enter filter value"
                aria-label="Filter value"
                onKeyDown={event => { if (event.key === 'Enter') onSearch() }}
              />
              {filters.length > 1 ? (
                <button onClick={() => onRemoveRule(rule.id)} className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-[var(--error-text)] transition-colors hover:bg-[var(--error-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" aria-label="Remove rule" title="Remove rule">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              ) : <span className="hidden sm:block" aria-hidden="true" />}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        <Button variant="ghost" size="sm" onClick={onAddRule} className="self-center !px-2 sm:self-auto" style={{ color: 'var(--text-link)' }}>+ Add rule</Button>
        <Button onClick={onSearch} loading={searching} disabled={searching} className="w-full sm:w-auto">{searching ? 'Searching…' : 'Search products'}</Button>
      </div>

      {searchError && <p className="mt-3 rounded-lg bg-[var(--error-bg)] px-4 py-2.5 text-sm text-[var(--error-text)]" role="alert">{searchError}</p>}
      <HelpTips tips={helpTips} />
    </section>
  )
}
