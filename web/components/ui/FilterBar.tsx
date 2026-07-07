'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import HelpTips from '@/components/ui/HelpTips'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'

export interface FilterBarRule {
  id: string
  field: string
  operator: string
  value: string
}

export interface FilterBarProps {
  filters: FilterBarRule[]
  fields: { value: string; label: string }[]
  operators: { value: string; label: string }[]
  loading: boolean
  tips: { icon: ReactNode; text: string }[]
  onUpdateRule: (id: string, updates: { field?: string; operator?: string; value?: string }) => void
  onAddRule: () => void
  onRemoveRule: (id: string) => void
  onSearch: () => void
  title?: string
  subtitle?: string
  valuePlaceholder?: string
  helpLabel?: string
}

/**
 * Generic multi-rule filter / search controls.
 * Pure presentation — all state + handlers come from the page (orchestrator).
 * Markup mirrors the original ProductFilter; field/operator values are generic strings.
 */
export function FilterBar({
  filters,
  fields,
  operators,
  loading,
  tips,
  onUpdateRule,
  onAddRule,
  onRemoveRule,
  onSearch,
  title = 'Multi-Filter Search',
  subtitle = 'Search by tag, title, status',
  valuePlaceholder = 'Keywords...',
  helpLabel = 'How does this work?',
}: FilterBarProps) {
  return (
    <div className="glass-card p-4 sm:p-5">
      <h2 className="font-semibold font-display text-xs sm:text-base mb-1 text-[var(--text-primary)]">
        {title}
      </h2>
      <p className="text-[10px] sm:text-xs mb-2 text-[var(--text-tertiary)]">
        {subtitle}
      </p>
      <div className="mb-3 sm:mb-4">
        <HelpTips tips={tips} label={helpLabel} />
      </div>

      <div className="space-y-2 sm:space-y-3" role="group" aria-label="Filter rules">
        {filters.map(rule => (
          <div key={rule.id} className="flex flex-col sm:flex-row sm:flex-wrap gap-1.5 sm:gap-2">
            <div className="flex gap-1.5 sm:gap-2">
              <div className="flex-1 sm:flex-none sm:w-40">
                <Select
                  value={rule.field}
                  onChange={e => onUpdateRule(rule.id, { field: e.target.value })}
                  className="text-xs sm:text-sm"
                  aria-label="Filter field"
                >
                  {fields.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                </Select>
              </div>
              <div className="flex-1 sm:flex-none sm:w-36">
                <Select
                  value={rule.operator}
                  onChange={e => onUpdateRule(rule.id, { operator: e.target.value })}
                  className="text-xs sm:text-sm"
                  aria-label="Filter operator"
                >
                  {operators.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </div>
              {filters.length > 1 && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => onRemoveRule(rule.id)}
                  className="sm:hidden"
                  aria-label="Remove rule"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </Button>
              )}
            </div>
            <div className="flex gap-1.5 sm:gap-2 flex-1 sm:min-w-[12rem]">
              <Input
                type="text"
                value={rule.value}
                onChange={e => onUpdateRule(rule.id, { value: e.target.value })}
                placeholder={valuePlaceholder}
                className="flex-1 text-xs sm:text-sm"
                aria-label="Filter value"
                onKeyDown={e => { if (e.key === 'Enter') onSearch() }}
              />
              {filters.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemoveRule(rule.id)}
                  className="hidden sm:flex"
                  aria-label="Remove rule"
                  style={{ color: 'var(--error-text)' }}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3 mt-3 sm:mt-4">
        <button
          onClick={onAddRule}
          className="min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold text-center sm:text-left text-[var(--reef-teal)] transition-colors hover:text-[var(--reef-cyan)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          + Add Rule
        </button>
        <Button
          variant="primary"
          size="md"
          onClick={onSearch}
          loading={loading}
          className="w-full sm:w-auto"
        >
          {loading ? 'Searching…' : 'Search'}
        </Button>
      </div>
    </div>
  )
}
