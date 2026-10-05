'use client'

import type { CSSProperties } from 'react'
import { bundleReadiness, type Bundle } from '@/lib/bundles'

export type StatFilter = 'all' | 'no-parent' | 'sellable' | 'attention' | 'unknown'

/**
 * Four numbers that say whether the bundle catalogue is healthy before you read a
 * single card. Each one is a filter: tap it to see just those bundles, tap again
 * to clear. Kit stat strip (k-stat) with buttons in place of plain cells.
 */
export function BundleStats({
  bundles,
  active,
  onFilter,
}: {
  bundles: Bundle[]
  active: StatFilter
  onFilter: (f: StatFilter) => void
}) {
  const noParent = bundles.filter(b => b.parentLinksComplete !== false && b.parents.length === 0).length
  const sellable = bundles.filter(b => bundleReadiness(b) === 'ready').length

  const tiles: { label: string; value: number; filter: StatFilter; warn?: boolean }[] = [
    { label: 'bundles', value: bundles.length, filter: 'all' },
    { label: 'setup ready', value: sellable, filter: 'sellable' },
    { label: 'need attention', value: bundles.length - sellable, filter: 'attention', warn: bundles.length > sellable },
    { label: 'no bundle product', value: noParent, filter: 'no-parent', warn: noParent > 0 },
  ]

  return (
    <div className="k-stat-c">
      <section className="k-stat overflow-hidden" aria-label="Bundle overview" style={{ '--n': tiles.length } as CSSProperties}>
        {tiles.map(t => {
          const on = t.filter !== 'all' && active === t.filter
          return (
            <div key={t.label} className="!p-0">
              <button
                type="button"
                aria-pressed={t.filter === 'all' ? active === 'all' : on}
                onClick={() => onFilter(on ? 'all' : t.filter)}
                className={`flex h-full min-h-[64px] w-full flex-col items-center justify-center gap-1 px-2.5 py-3.5 text-center transition-colors hover:bg-[var(--k-hover)] ${on ? 'bg-[var(--k-cream-3)] shadow-[inset_0_-3px_0_var(--k-y)]' : ''}`}
              >
                <span className="k-sv" style={t.warn ? { color: 'var(--k-rust)' } : undefined}>{t.value}</span>
                <span className="k-sl">{t.label}</span>
              </button>
            </div>
          )
        })}
      </section>
    </div>
  )
}
