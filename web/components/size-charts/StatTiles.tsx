'use client'

import { Ruler, Link2, Unlink, FileEdit } from 'lucide-react'
import type { Payload } from './model'
import { CARD } from './model'

/** Four numbers that tell you whether the catalogue is covered, before you read a single row. */
export function StatTiles({ data, onFilter, onUncovered }: { data: Payload; onFilter: (f: 'all' | 'draft' | 'unassigned') => void; onUncovered: () => void }) {
  const assigned = data.productsTotal - data.productsUnassigned
  const drafts = data.charts.filter(c => c.hasDraft).length
  const coverage = data.productsTotal ? Math.round((assigned / data.productsTotal) * 100) : 0

  const tiles = [
    { icon: Ruler, label: 'Size charts', value: data.charts.length, hint: `on ${data.theme}`, filter: 'all' as const },
    { icon: Link2, label: 'Products covered', value: assigned, hint: `${coverage}% of ${data.productsTotal} active`, tone: 'success' as const },
    { icon: Unlink, label: 'Without a chart', value: data.productsUnassigned, hint: data.productsUnassigned ? 'select to see which products' : 'every product is covered', tone: data.productsUnassigned ? ('warning' as const) : undefined, filter: 'unassigned' as const, action: onUncovered },
    { icon: FileEdit, label: 'Unpublished drafts', value: drafts, hint: drafts ? 'saved, not on the site yet' : 'everything is live', tone: drafts ? ('warning' as const) : undefined, filter: 'draft' as const },
  ]

  return (
    <section aria-label="Overview" className={`${CARD} grid grid-cols-2 divide-y divide-[var(--border-soft)] overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0`}>
      {tiles.map(t => {
        const Icon = t.icon
        const clickable = !!t.filter || !!('action' in t && t.action)
        const Tag = clickable ? 'button' : 'div'
        return (
          <Tag key={t.label} type={clickable ? 'button' : undefined}
            onClick={clickable ? () => ('action' in t && t.action ? t.action() : onFilter(t.filter!)) : undefined}
            className={`flex min-w-0 items-start gap-3 px-4 py-3.5 text-left sm:px-5 sm:py-4 ${clickable ? 'transition-colors hover:bg-[var(--bg-page-alt)]' : ''} ${'nth-[1]:border-t-0'}`}>
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              t.tone === 'success' ? 'border-[var(--success-bg)] bg-[var(--success-bg)] text-[var(--success-text)]'
              : t.tone === 'warning' ? 'border-[var(--warning-bg)] bg-[var(--warning-bg)] text-[var(--warning-text)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-page-alt)] text-[var(--text-secondary)]'}`}>
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[12px] font-medium text-[var(--text-secondary)]">{t.label}</span>
              <span className="mt-0.5 block font-display text-[26px] font-semibold leading-none tabular-nums text-[var(--text-primary)] sm:text-[30px]">{t.value}</span>
              <span className="mt-1 block truncate text-[11.5px] text-[var(--text-tertiary)]">{t.hint}</span>
            </span>
          </Tag>
        )
      })}
    </section>
  )
}
