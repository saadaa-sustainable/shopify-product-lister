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
  filters,
  searching,
  searchError,
  hasResults,
  helpTips,
  onAddRule,
  onRemoveRule,
  onUpdateRule,
  onSearch,
  onLoadRecent,
}: ImageSearchBarProps) {
  return (
    <section
      className="rounded-2xl border p-3 sm:p-5"
      style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
    >
      <div className="flex items-center gap-3 mb-4">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: 'var(--brand-tint)', color: 'var(--brand-primary)' }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" />
          </svg>
        </div>
        <div>
          <h2 className="font-bold text-sm sm:text-base font-display" style={{ color: 'var(--text)' }}>Product Images</h2>
          <p className="text-xs" style={{ color: 'var(--text3)' }}>Search by tag, title, status</p>
        </div>
      </div>

      <div className="space-y-2 sm:space-y-3">
        {filters.map((rule) => (
          <div key={rule.id} className="flex flex-col sm:flex-row sm:flex-wrap gap-1.5 sm:gap-2">
            <div className="flex gap-1.5 sm:gap-2">
              <div className="flex-1 sm:flex-none sm:w-36">
                <Select
                  aria-label="Filter field"
                  value={rule.field}
                  onChange={e => onUpdateRule(rule.id, { field: e.target.value as FilterField })}
                >
                  {FIELDS.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </Select>
              </div>

              <div className="flex-1 sm:flex-none sm:w-44">
                <Select
                  aria-label="Filter operator"
                  value={rule.operator}
                  onChange={e => onUpdateRule(rule.id, { operator: e.target.value as FilterOperator })}
                >
                  {OPERATORS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </div>

              {filters.length > 1 && (
                <button
                  onClick={() => onRemoveRule(rule.id)}
                  className="sm:hidden inline-flex items-center justify-center w-11 rounded-xl transition active:scale-[0.98]"
                  style={{ color: 'var(--error)', background: 'var(--error-bg)' }}
                  aria-label="Remove rule"
                  title="Remove rule"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>

            <div className="flex gap-1.5 sm:gap-2 flex-1 sm:min-w-[12rem]">
              <Input
                type="text"
                value={rule.value}
                onChange={e => onUpdateRule(rule.id, { value: e.target.value })}
                placeholder="Keywords..."
                aria-label="Filter value"
                className="flex-1"
                onKeyDown={e => { if (e.key === 'Enter') onSearch() }}
              />

              {filters.length > 1 && (
                <button
                  onClick={() => onRemoveRule(rule.id)}
                  className="hidden sm:inline-flex items-center justify-center w-11 rounded-xl transition active:scale-[0.98]"
                  style={{ color: 'var(--error)' }}
                  aria-label="Remove rule"
                  title="Remove rule"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3 mt-3 sm:mt-4">
        <Button variant="ghost" size="sm" onClick={onAddRule} className="!px-0 self-center sm:self-auto" style={{ color: 'var(--brand-primary)' }}>
          + Add Rule
        </Button>
        <Button onClick={onSearch} loading={searching} disabled={searching} className="w-full sm:w-auto">
          {searching ? 'Searching...' : 'Search'}
        </Button>
      </div>

      {searchError && (
        <div
          className="mt-3 px-4 py-2.5 rounded-lg text-xs sm:text-sm flex items-center gap-2"
          style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
          role="alert"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 flex-shrink-0" aria-hidden="true">
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          {searchError}
        </div>
      )}

      {!hasResults && !searching && (
        <button
          onClick={onLoadRecent}
          className="mt-3 text-xs font-medium transition hover:opacity-70"
          style={{ color: 'var(--brand-primary)' }}
        >
          Show recent →
        </button>
      )}

      <HelpTips tips={helpTips} />
    </section>
  )
}
