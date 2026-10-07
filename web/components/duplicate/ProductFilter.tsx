'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import HelpTips from '@/components/ui/HelpTips'
import { Glyph } from '@/components/kit'
import { FIELDS, OPERATORS } from './types'
import type { FilterRule } from './types'

interface Props {
  filters: FilterRule[]
  loading: boolean
  tips: { icon: ReactNode; text: string }[]
  onUpdateRule: (id: string, updates: Partial<FilterRule>) => void
  onAddRule: () => void
  onRemoveRule: (id: string) => void
  onSearch: () => void
}

/** Native select in kit-button dress, with a chevron (native = free keyboard + phone pickers). */
export function KSelect({ className = '', ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <select {...rest} className="k-btn w-full appearance-none !justify-start !pr-8 !min-h-[42px]" />
      <svg className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--k-mute)" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </span>
  )
}

/**
 * Product search for Duplicate + New Color Launch, as one kit panel: per rule a field,
 * an operator and keywords (Enter searches), then "+ Add rule" and Search.
 */
export function ProductFilter({ filters, loading, tips, onUpdateRule, onAddRule, onRemoveRule, onSearch }: Props) {
  return (
    <section className="k-panel flex flex-col gap-[10px]" aria-label="Product search">
      {filters.map((rule, i) => (
        <div key={rule.id} role="group" aria-label={`Filter rule ${i + 1}`} className="flex flex-wrap items-center gap-[10px]">
          <span className={`k-chip max-sm:hidden ${i ? 'invisible' : ''}`}><Glyph kind="search" size={22} /></span>
          <KSelect value={rule.field} onChange={e => onUpdateRule(rule.id, { field: e.target.value as FilterRule['field'] })} className="max-sm:flex-1" aria-label="Filter field">
            {FIELDS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </KSelect>
          <KSelect value={rule.operator} onChange={e => onUpdateRule(rule.id, { operator: e.target.value as FilterRule['operator'] })} className="max-sm:flex-1" aria-label="Filter operator">
            {OPERATORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </KSelect>
          <span className="flex min-w-0 items-center gap-2" style={{ flex: '1 1 220px' }}>
            <input
              type="text"
              value={rule.value}
              onChange={e => onUpdateRule(rule.id, { value: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') onSearch() }}
              placeholder="Keywords…"
              aria-label="Filter value"
              className="k-field min-w-0 flex-1"
            />
            {filters.length > 1 && (
              <button type="button" onClick={() => onRemoveRule(rule.id)} className="k-icon-btn !text-[var(--k-rust)]" aria-label="Remove rule">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </span>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-[10px]">
        <HelpTips tips={tips} label="How does this work?" />
        <span className="ml-auto flex gap-2 max-sm:w-full">
          <button type="button" onClick={onAddRule} className="k-btn !border-transparent !bg-transparent !text-[var(--k-brown)] max-sm:flex-1">+ Add rule</button>
          <button type="button" onClick={onSearch} disabled={loading} aria-busy={loading} className="k-btn k-btn--y max-sm:flex-1">{loading ? 'Searching…' : 'Search'}</button>
        </span>
      </div>
    </section>
  )
}
