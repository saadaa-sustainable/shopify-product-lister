'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, ImageOff, Link2, Loader2, X } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { sizeRank, type OverviewItem, type OverviewSize } from '@/lib/master-hub'
import { FAMILY_TAG_RE } from '@/lib/family-variants'
import { fetchLiveInventory } from './api'

/**
 * "Sync colour list" — rewrites custom.product_variants on every live product
 * of this family so all of them carry the same ordered sibling list. Two-step
 * button: first click arms it, second click writes to Shopify.
 */
function SyncFamilyButton({ code, count }: { code: string; count: number }) {
  const toast = useToast()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!FAMILY_TAG_RE.test(code)) return null

  const run = async () => {
    if (!armed) { setArmed(true); return }
    setBusy(true)
    try {
      const res = await fetch('/api/shopify/family-variants', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      if (body.errors?.length) throw new Error(body.errors.join('; '))
      toast.show(
        body.updated === 0
          ? `${code}: all ${body.members} products already share the same colour list.`
          : `${code}: colour list written to ${body.updated} of ${body.members} products.`,
        { tone: 'success' },
      )
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Sync failed', { tone: 'error' })
    } finally {
      setBusy(false); setArmed(false)
    }
  }

  return (
    <button
      type="button"
      onClick={run}
      onBlur={() => { if (!busy) setArmed(false) }}
      disabled={busy}
      title="Write the same ordered colour list (custom.product_variants) to every live product in this family"
      className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
        armed
          ? 'border-[#F0A732] bg-[#F0A732] text-white hover:bg-[#DE9520]'
          : 'border-[#E7E2D2] bg-[#FBFAF6] text-[#6B5F58] hover:bg-white hover:border-[#C9A882]/60'
      }`}
    >
      {busy ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Link2 size={12} aria-hidden />}
      {busy ? 'Syncing…' : armed ? `Write to ${count || 'all'} products — confirm` : 'Sync colour list'}
    </button>
  )
}

interface ProductOverviewProps {
  baseSku: string
  productType: string
  items: OverviewItem[]
  loading?: boolean
  onClose: () => void
}

/**
 * Overview overlay for one product code — every Shopify product in the family
 * with its featured image, title, price and per-size inventory. Quantities are
 * fetched LIVE from Shopify on open; the synced copy shows until (or if) the
 * live numbers arrive. Clicking a card opens the live product page.
 */
export function ProductOverview({ baseSku, productType, items, loading = false, onClose }: ProductOverviewProps) {
  // Live SKU → qty from Shopify; null = still loading / failed (stored values shown).
  const [live, setLive] = useState<Record<string, number> | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchLiveInventory(baseSku).then(map => {
      if (!cancelled && Object.keys(map).length > 0) setLive(map)
    })
    return () => { cancelled = true }
  }, [baseSku])

  const qtyOf = (s: OverviewSize) => live?.[s.sku] ?? s.qty

  return (
    <div
      data-modal-overlay
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#F1ECDE] px-5 py-4">
          <div>
            <p className="text-[15px] font-semibold text-[#161513] leading-tight">
              {baseSku} <span className="font-normal text-[#9A9384]">· {productType}</span>
            </p>
            <p className="mt-0.5 text-[11.5px] text-[#9A9384]">
              {items.length} product{items.length === 1 ? '' : 's'} — click a card to open the live product page ·{' '}
              <span className={live ? 'text-[#2E7D52] font-semibold' : ''}>
                {live ? 'inventory live from Shopify' : 'inventory from last sync…'}
              </span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <SyncFamilyButton code={baseSku} count={items.length} />
            <button type="button" onClick={onClose} className="text-[#9A9384] hover:text-[#161513] transition-colors" aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {items.map(it => {
              const sizes = [...it.sizes].sort((a, b) => sizeRank(a.size) - sizeRank(b.size))
              const card = (
                <>
                  <div className="aspect-[3/4] w-full overflow-hidden rounded-[10px] bg-[#F5F1EC] flex items-center justify-center">
                    {it.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.imageUrl} alt={it.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
                    ) : (
                      <ImageOff size={22} className="text-[#C9C2AE]" aria-hidden />
                    )}
                  </div>
                  <p className="mt-2.5 text-[12px] font-semibold text-[#161513] leading-[1.45] line-clamp-2">{it.title}</p>
                  <p className="mt-1 text-[11.5px] text-[#9A9384] leading-[1.5]">
                    {it.color ? `${it.color} · ` : ''}{it.price != null ? `₹${it.price}` : ''}
                    {it.productUrl && <ExternalLink size={9} className="ml-1 inline text-[#B8AEA0]" aria-hidden />}
                  </p>
                  {sizes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1 border-t border-[#F1ECDE] pt-1.5">
                      {sizes.map(s => {
                        const q = qtyOf(s)
                        const zero = q != null && q <= 0
                        return (
                          <span
                            key={s.sku}
                            title={`${s.size || 'One size'}: ${q ?? '—'} in stock`}
                            className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-[1px] text-[9px] font-semibold leading-[1.4] cursor-default ${
                              zero
                                ? 'border-[#E05252]/30 bg-[#E05252]/8 text-[#B23B3B]'
                                : 'border-[#E7E2D2] bg-[#FBFAF6] text-[#8C8578]'
                            }`}
                          >
                            {s.size || '—'}
                            <span className={`font-bold tabular-nums ${zero ? 'text-[#B23B3B]' : 'text-[#4A4238]'}`}>{q ?? '–'}</span>
                          </span>
                        )
                      })}
                    </div>
                  )}
                </>
              )
              return it.productUrl ? (
                <a key={it.key} href={it.productUrl} target="_blank" rel="noreferrer" className="group block rounded-[12px] border border-[#E7E2D2] bg-white p-3 transition-all hover:-translate-y-[2px] hover:shadow-[0_8px_24px_rgba(180,150,120,0.18)] hover:border-[#C9A882]/60">
                  {card}
                </a>
              ) : (
                <div key={it.key} className="rounded-[12px] border border-[#E7E2D2] bg-white p-3 opacity-80">{card}</div>
              )
            })}
          </div>
          {loading && (
            <p className="flex items-center justify-center gap-2 py-10 text-[12px] text-[#9A9384]">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Loading family variants…
            </p>
          )}
          {!loading && items.length === 0 && (
            <p className="py-6 text-center text-[12px] text-[#9A9384]">No products to show.</p>
          )}
        </div>
      </div>
    </div>
  )
}
