'use client'

import { ExternalLink } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import type { ProductLite } from './model'

interface Props {
  title: string
  products: ProductLite[]
  /** Total when the list is capped — shows "…and N more". */
  total?: number
  empty?: string
  onClose: () => void
}

/** A list of products with thumbnails and a link into the admin. Used both for "what would
 *  these conditions match" and "what is actually assigned" — same shape, different question. */
export function ProductListModal({ title, products, total, empty = 'Nothing here yet.', onClose }: Props) {
  const more = total !== undefined ? total - products.length : 0
  return (
    <Modal open onClose={onClose} title={title} width={620}>
      {!products.length
        ? <p className="py-8 text-center text-sm text-[var(--text-tertiary)]">{empty}</p>
        : <div className="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
            {products.map(p => (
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
                {p.adminUrl && (
                  <a href={p.adminUrl} target="_blank" rel="noreferrer"
                    className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-[var(--text-link)] hover:bg-[var(--brand-tint)]">
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ))}
            {more > 0 && <p className="pt-2 text-xs text-[var(--text-tertiary)]">…and {more} more</p>}
          </div>}
    </Modal>
  )
}
