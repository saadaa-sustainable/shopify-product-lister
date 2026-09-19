'use client'

import { Package, ShoppingCart, Unlink, Layers } from 'lucide-react'
import { CARD } from '@/lib/ui-chrome'
import { bundleReadiness, type Bundle } from '@/lib/bundles'

export type StatFilter = 'all' | 'no-parent' | 'sellable' | 'unknown'

/**
 * Four numbers that say whether the bundle catalogue is healthy before you read a
 * single row. Mirrors the Size Charts overview strip so the two screens read as
 * one product.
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
  const unknown = bundles.filter(b => bundleReadiness(b) === 'unknown').length
  const spread = [...new Set(bundles.map(b => b.slotCount))].sort((a, b) => a - b)

  const tiles = [
    {
      icon: Package,
      label: 'Bundles',
      value: bundles.length,
      hint: 'legacy + dynamic combos',
      filter: 'all' as const,
    },
    {
      icon: ShoppingCart,
      label: 'Setup ready',
      value: sellable,
      hint: unknown ? `${unknown} status unknown` : sellable === bundles.length ? 'all setups ready' : `${bundles.length - sellable} need attention`,
      tone: sellable === bundles.length ? ('success' as const) : ('warning' as const),
      filter: 'sellable' as const,
    },
    {
      icon: Unlink,
      label: 'No bundle product',
      value: noParent,
      hint: noParent ? 'nothing sells these' : 'every combo has a product',
      tone: noParent ? ('warning' as const) : undefined,
      filter: 'no-parent' as const,
    },
    {
      icon: Layers,
      label: 'Sizes in use',
      value: spread.length,
      hint: spread.length ? `Pick Any ${spread.join(', ')}` : 'none yet',
    },
  ]

  return (
    <section
      aria-label="Bundle overview"
      className={`${CARD} grid grid-cols-2 divide-y divide-[var(--border-soft)] overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0`}
    >
      {tiles.map(t => {
        const Icon = t.icon
        const clickable = !!t.filter
        const isActive = clickable && active === t.filter
        const Tag = clickable ? 'button' : 'div'
        return (
          <Tag
            key={t.label}
            type={clickable ? 'button' : undefined}
            aria-pressed={clickable ? isActive : undefined}
            onClick={clickable ? () => onFilter(active === t.filter ? 'all' : t.filter!) : undefined}
            className={`flex min-w-0 items-start gap-3 px-4 py-3.5 text-left sm:px-5 sm:py-4 ${
              clickable ? 'transition-colors hover:bg-[var(--bg-page-alt)]' : ''
            } ${isActive ? 'bg-[var(--bg-page-alt)]' : ''}`}
          >
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                t.tone === 'success'
                  ? 'border-[var(--success-bg)] bg-[var(--success-bg)] text-[var(--success-text)]'
                  : t.tone === 'warning'
                    ? 'border-[var(--warning-bg)] bg-[var(--warning-bg)] text-[var(--warning-text)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-page-alt)] text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[12px] font-medium text-[var(--text-secondary)]">{t.label}</span>
              <span className="mt-0.5 block font-display text-[26px] font-semibold leading-none tabular-nums text-[var(--text-primary)] sm:text-[30px]">
                {t.value}
              </span>
              <span className="mt-1 block truncate text-[11.5px] text-[var(--text-tertiary)]">{t.hint}</span>
            </span>
          </Tag>
        )
      })}
    </section>
  )
}
