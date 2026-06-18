'use client'

import type { ReactNode } from 'react'
import { FilterBar } from '@/components/ui/FilterBar'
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

/**
 * Shared product search / filter controls.
 * Thin wrapper over the generic <FilterBar>; product field/operator vocab + types
 * stay local here so the page (orchestrator) keeps its typed handler signatures.
 */
export function ProductFilter({
  filters,
  loading,
  tips,
  onUpdateRule,
  onAddRule,
  onRemoveRule,
  onSearch,
}: Props) {
  return (
    <FilterBar
      filters={filters}
      fields={FIELDS}
      operators={OPERATORS}
      loading={loading}
      tips={tips}
      onUpdateRule={onUpdateRule as (id: string, updates: { field?: string; operator?: string; value?: string }) => void}
      onAddRule={onAddRule}
      onRemoveRule={onRemoveRule}
      onSearch={onSearch}
      title="Multi-Filter Search"
      subtitle="Search by tag, title, status"
      valuePlaceholder="Keywords..."
      helpLabel="How does this work?"
    />
  )
}
