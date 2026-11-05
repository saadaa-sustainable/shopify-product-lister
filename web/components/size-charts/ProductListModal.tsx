'use client'

import { ExternalLink, Store, EyeOff } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import type { ProductLite } from './model'

interface Props {
  title: string
  products: ProductLite[]
  /** Total when the list is capped — shows "…and N more". */
  total?: number
  empty?: string
  /** Group the rows by product type — how you tell 12 bundles from 12 real gaps. */
  grouped?: boolean
  /** Offered on the uncovered list: mark a product as never needing a chart. */
  onExempt?: (ids: string[]) => void
  busy?: boolean
  onClose: () => void
}

/** A list of products with thumbnails, a link into the admin and one to the live page. Used for
 *  "what would these conditions match", "what is actually assigned", and "what has no chart". */
export function ProductListModal({ title, products, total, empty = 'Nothing here yet.', grouped, onExempt, busy, onClose }: Props) {
  const more = total !== undefined ? total - products.length : 0
  const groups = new Map<string, ProductLite[]>()
  for (const p of products) {
    const k = grouped ? (p.productType || 'Uncategorised') : ''
    groups.set(k, [...(groups.get(k) ?? []), p])
  }
  const order = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)

  const row = (p: ProductLite) => (
    <div key={p.id} className="flex items-center gap-3 rounded-xl border border-[var(--border-soft)] p-2 transition-colors hover:bg-[var(--bg-page-alt)]">
      {p.image
        ? <img src={p.image} alt="" className="h-11 w-11 shrink-0 rounded-md object-cover" />
        : <div className="h-11 w-11 shrink-0 rounded-md bg-[var(--bg-muted)]" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] text-[var(--text-primary)]">{p.title}</span>
        {p.status && p.status !== 'ACTIVE' && (
          <span className="mt-0.5 inline-block rounded-md bg-[var(--warning-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--warning-text)]">{p.status}</span>
        )}
      </span>
      {onExempt && (
        <button type="button" disabled={busy} onClick={() => onExempt([p.id])} title="This product will never carry a size chart"
          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] disabled:opacity-40">
          <EyeOff className="h-3.5 w-3.5" /> Not needed
        </button>
      )}
      {p.storeUrl && (
        <a href={p.storeUrl} target="_blank" rel="noreferrer" title="Open the live product page"
          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]">
          <Store className="h-3.5 w-3.5" /> Live
        </a>
      )}
      {p.adminUrl && (
        <a href={p.adminUrl} target="_blank" rel="noreferrer"
          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-[var(--text-link)] hover:bg-[var(--brand-tint)]">
          Open <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  )

  return (
    <Modal open onClose={onClose} title={title} width={680}>
      {onExempt && products.length > 0 && (
        <p className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--bg-page-alt)] px-3.5 py-2.5 text-[12.5px] text-[var(--text-secondary)]">
          <span className="flex-1">Bundles, bags and gift boxes never carry measurements. Mark them and they leave this count for good.</span>
          <button type="button" disabled={busy} onClick={() => onExempt(products.map(p => p.id))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-1.5 font-semibold text-[var(--text-primary)] disabled:opacity-40">
            {busy ? <Spinner /> : <EyeOff className="h-3.5 w-3.5" />} Mark all {products.length}
          </button>
        </p>
      )}
      {!products.length
        ? <p className="py-8 text-center text-sm text-[var(--text-tertiary)]">{empty}</p>
        : <div className="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
            {order.map(([name, list]) => (
              <div key={name} className="space-y-1">
                {grouped && (
                  <p className="sticky top-0 z-[1] bg-[var(--bg-white)] pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
                    {name} <span className="text-[var(--text-tertiary)]/70">· {list.length}</span>
                  </p>
                )}
                {list.map(row)}
              </div>
            ))}
            {more > 0 && <p className="pt-2 text-xs text-[var(--text-tertiary)]">…and {more} more</p>}
          </div>}
    </Modal>
  )
}
