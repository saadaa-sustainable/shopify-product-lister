'use client'

import { cdnImg } from '@/lib/cdn'
import { Status } from '@/components/kit'
import type { Product } from './types'

interface Props {
  products: Product[]
  activeSelected: Set<string>
  onToggle: (gid: string) => void
}

/** Search results as kit cards: whole photo (contain), tick box, full title, status + price.
 *  2-up on phones. The whole card is the toggle button. Pure presentation. */
export function ProductGrid({ products, activeSelected, onToggle }: Props) {
  return (
    <div className="grid grid-cols-2 gap-[10px] sm:gap-3 md:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
      {products.map((p, i) => {
        const on = activeSelected.has(p.gid)
        return (
          <button
            key={p.gid}
            type="button"
            aria-pressed={on}
            aria-label={`Select ${p.title}`}
            onClick={() => onToggle(p.gid)}
            className={`k-card k-hl k-rise flex flex-col p-2 ${on ? 'on' : ''}`}
            style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
          >
            <span className="block aspect-[3/4] w-full overflow-hidden rounded-[14px] bg-[var(--k-chip-bg)]">
              {p.image
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={cdnImg(p.image, 200)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
                : <span className="flex h-full items-center justify-center text-xs text-[var(--k-mute)]">No image</span>}
            </span>
            <span className="flex items-start gap-2 px-1 pb-1 pt-[10px]">
              <span aria-hidden="true" className={`mt-px inline-flex h-5 w-5 flex-none items-center justify-center rounded-[6px] border-[1.5px] ${on ? 'border-[#161513] bg-[#F0C61E]' : 'border-[var(--k-line-hover)] bg-[var(--k-paper)]'}`}>
                {on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#161513" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[12.5px] font-semibold leading-[1.3] sm:text-[13.5px]">{p.title}</span>
                <span className="text-[11.5px] text-[var(--k-mute)]">{p.vendor || p.productType || `${p.variantCount} variants`}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <Status tone={p.status === 'ACTIVE' ? 'ok' : 'muted'}>{p.status === 'ACTIVE' ? 'Active' : 'Draft'}</Status>
                  {p.price && <span className="text-[12.5px] font-semibold tabular-nums">₹{p.price}</span>}
                </span>
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
