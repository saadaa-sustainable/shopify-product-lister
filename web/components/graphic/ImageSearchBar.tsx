'use client'

import type { ReactNode } from 'react'
import HelpTips from '@/components/ui/HelpTips'
import { Glyph } from '@/components/kit'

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

/** Filter panel. Desktop: one row per rule. Phone: a 2-column grid (field | operator, value, search). */
export default function ImageSearchBar({
  filters, searching, searchError, hasResults, helpTips,
  onAddRule, onRemoveRule, onUpdateRule, onSearch, onLoadRecent,
}: ImageSearchBarProps) {
  return (
    <section className="k-panel !p-3 sm:!p-[18px]" aria-label="Find products">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="k-chip max-sm:!hidden"><Glyph kind="search" size={22} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <h2 className="k-pt">Find products</h2>
          <span className="k-ps">Filter by tag, title, status, vendor, or product type.</span>
        </span>
        {!hasResults && !searching && (
          <button type="button" onClick={onLoadRecent} className="k-btn min-h-[44px]">Show recent</button>
        )}
      </div>

      <div className="space-y-2">
        {filters.map(rule => (
          <div key={rule.id} className="grid grid-cols-2 gap-2 sm:grid-cols-[9rem_11rem_minmax(12rem,1fr)_2.75rem]">
            <select aria-label="Filter field" className="k-field min-w-0 !min-h-[44px] font-semibold" value={rule.field} onChange={event => onUpdateRule(rule.id, { field: event.target.value as FilterField })}>
              {FIELDS.map(field => <option key={field.value} value={field.value}>{field.label}</option>)}
            </select>
            <select aria-label="Filter operator" className="k-field min-w-0 !min-h-[44px]" value={rule.operator} onChange={event => onUpdateRule(rule.id, { operator: event.target.value as FilterOperator })}>
              {OPERATORS.map(operator => <option key={operator.value} value={operator.value}>{operator.label}</option>)}
            </select>
            <div className="col-span-2 flex gap-2 sm:contents">
              <input
                type="text"
                className="k-field min-w-0 flex-1 !min-h-[44px]"
                value={rule.value}
                onChange={event => onUpdateRule(rule.id, { value: event.target.value })}
                placeholder="Enter filter value"
                aria-label="Filter value"
                onKeyDown={event => { if (event.key === 'Enter') onSearch() }}
              />
              {filters.length > 1 ? (
                <button type="button" onClick={() => onRemoveRule(rule.id)} className="k-icon-btn !h-11 !w-11 text-[var(--error-text)]" aria-label="Remove rule" title="Remove rule">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              ) : <span className="hidden sm:block" aria-hidden="true" />}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <button type="button" onClick={onAddRule} className="k-btn min-h-[44px]">+ Add rule</button>
        <button type="button" onClick={onSearch} disabled={searching} className="k-btn k-btn--y min-h-[44px] sm:ml-auto">
          {searching ? 'Searching…' : 'Search products'}
        </button>
      </div>

      {searchError && <p className="mt-3 rounded-lg bg-[var(--error-bg)] px-4 py-2.5 text-sm text-[var(--error-text)]" role="alert">{searchError}</p>}
      <HelpTips tips={helpTips} />
    </section>
  )
}
