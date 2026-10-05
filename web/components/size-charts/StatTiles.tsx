'use client'

import type { CSSProperties } from 'react'
import type { Payload } from './model'

/** Four numbers that tell you whether the catalogue is covered, before you read a single row.
 *  Kit stat strip; each number is a button that filters the list (or lists the uncovered products). */
export function StatTiles({ data, onFilter, onUncovered }: { data: Payload; onFilter: (f: 'all' | 'draft' | 'unassigned') => void; onUncovered: () => void }) {
  const assigned = data.productsTotal - data.productsUnassigned
  const drafts = data.charts.filter(c => c.hasDraft).length
  const coverage = data.productsTotal ? Math.round((assigned / data.productsTotal) * 100) : 0

  const tiles = [
    { label: 'size charts', value: data.charts.length, hint: `on ${data.theme}`, run: () => onFilter('all') },
    { label: 'products covered', value: assigned, hint: `${coverage}% of ${data.productsTotal} active` },
    { label: 'without a chart', value: data.productsUnassigned, hint: data.productsUnassigned ? 'select to see which products' : 'every product is covered', bad: data.productsUnassigned > 0, run: onUncovered },
    { label: 'unpublished drafts', value: drafts, hint: drafts ? 'saved, not on the site yet' : 'everything is live', bad: drafts > 0, run: () => onFilter('draft') },
  ]

  return (
    <div className="k-stat-c">
      <section aria-label="Coverage" className="k-stat" style={{ '--n': tiles.length } as CSSProperties}>
        {tiles.map(t => {
          const inner = (
            <>
              <span className="k-sv tabular-nums" style={t.bad ? { color: 'var(--k-rust)' } : undefined}>{t.value.toLocaleString('en-IN')}</span>
              <span className="k-sl">{t.label}</span>
              <span className="text-[11px] text-[var(--k-mute-2)]">{t.hint}</span>
            </>
          )
          return (
            <div key={t.label} className="!p-0">
              {t.run
                ? <button type="button" onClick={t.run} className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-[inherit] px-2.5 py-3.5 text-center transition-colors hover:bg-[var(--k-hover)] focus-visible:bg-[var(--k-hover)] focus-visible:outline-none">{inner}</button>
                : <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-2.5 py-3.5 text-center">{inner}</span>}
            </div>
          )
        })}
      </section>
    </div>
  )
}
