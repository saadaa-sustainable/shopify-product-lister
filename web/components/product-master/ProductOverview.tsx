'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, ImageOff, Link2, Loader2, X } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { sizeRank, type OverviewItem, type OverviewSize } from '@/lib/master-hub'
import { FAMILY_TAG_RE } from '@/lib/family-variants'
import { cdnImg } from '@/lib/cdn'
import { fetchLiveInventory } from './api'
import { FamilyStrip } from './FamilyStrip'
import { DiscontinueButton, type DiscontinueRequest } from './Discontinue'
import { Status } from '@/components/kit'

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
          ? 'border-[var(--k-tone-amber)] bg-[var(--k-tone-amber)] text-white hover:bg-[var(--k-tone-amber)]'
          : 'border-[var(--k-line)] bg-[var(--k-paper)] text-[var(--k-ink-3)] hover:bg-white hover:border-[var(--k-sand)]/60'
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
  /** The card's colour photos — shown at once while the family loads. */
  images?: string[]
  colors?: number
  onClose: () => void
  /** Taxonomy codes of this product code (master category, sub category, fabric, fit). */
  tax?: { label: string; code: string | null; value: string | null }[]
  /** Sohan, Devesh and the founders: shows Discontinue and Revert, for the whole code and per colour. */
  canDiscontinue?: boolean
  /** Opens the confirm popup (owned by the board, so it sits above this overlay). */
  onDiscontinue?: (request: DiscontinueRequest) => void
}

/**
 * Overview overlay for one product code — every Shopify product in the family
 * with its featured image, title, price and per-size inventory. Quantities are
 * fetched LIVE from Shopify on open; the synced copy shows until (or if) the
 * live numbers arrive. Clicking a card opens the live product page.
 */
export function ProductOverview({ baseSku, productType, items, loading = false, images, colors, onClose, tax, canDiscontinue = false, onDiscontinue }: ProductOverviewProps) {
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

  // Whole-code actions follow what the colours show: Revert appears once any colour is discontinued.
  const act = canDiscontinue && onDiscontinue ? onDiscontinue : null
  const tagged = items.filter(it => it.discontinued).length
  const codeLabel = `${productType || 'Product'}, all colours`
  const actions = (
    <>
      {act && items.length > 0 && tagged < items.length && (
        <DiscontinueButton action="discontinue" onClick={() => act({ action: 'discontinue', level: 'code', code: baseSku, label: codeLabel })}>Discontinue all</DiscontinueButton>
      )}
      {act && tagged > 0 && (
        <DiscontinueButton action="revert" onClick={() => act({ action: 'revert', level: 'code', code: baseSku, label: codeLabel })}>Revert all</DiscontinueButton>
      )}
      <SyncFamilyButton code={baseSku} count={items.length} />
    </>
  )

  return (
    <div
      data-modal-overlay
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div role="dialog" aria-modal="true" aria-label={`${baseSku} overview`} className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[22px] border border-[var(--k-line)] bg-[var(--k-paper)] text-[var(--k-ink)] shadow-xl">
        {/* Phone: the actions drop to their own row so the title keeps its width. */}
        <div className="flex flex-col gap-3 border-b border-[var(--k-line-2)] bg-[var(--k-cream-2)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="k-cap">Product overview</span>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-[18px] font-semibold leading-tight">
                <code className="k-id">{baseSku}</code> <span>{productType}</span>
              </p>
              <p className="mt-1 text-[12px] text-[var(--k-mute)]">
                {items.length} product{items.length === 1 ? '' : 's'} — click a card to open the live product page ·{' '}
                <span className={live ? 'text-[var(--k-green)] font-semibold' : ''}>
                  {live ? 'inventory live from Shopify' : 'inventory from last sync…'}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden items-center gap-2 sm:flex">{actions}</div>
              <button type="button" onClick={onClose} className="k-icon-btn" aria-label="Close">
                <X size={16} />
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:hidden">{actions}</div>
        </div>
        {tax && (
          <div className="grid grid-cols-2 gap-2.5 border-b border-[var(--k-line-2)] px-5 py-3.5 sm:grid-cols-4">
            {tax.map(t => (
              <div key={t.label} className={`flex flex-col gap-1 rounded-[14px] border p-3 ${t.code ? 'border-[var(--k-line-2)] bg-[var(--k-cream-4)]' : 'border-[#F2C9B5] bg-[#FDF3EE]'}`}>
                <span className="k-cap">{t.label}</span>
                <span className="font-mono text-[15px] font-medium">{t.code || 'not mapped'}</span>
                {t.value && <span className="text-[12px] text-[var(--k-mute)]">{t.value}</span>}
              </div>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {items.map(it => {
              const sizes = [...it.sizes].sort((a, b) => sizeRank(a.size) - sizeRank(b.size))
              const card = (
                <>
                  <div className="aspect-[3/4] w-full overflow-hidden rounded-[12px] bg-[var(--k-chip-bg)] flex items-center justify-center">
                    {it.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cdnImg(it.imageUrl, 180, 2.5)} alt={it.title} width={180} height={240} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                    ) : (
                      <ImageOff size={22} className="text-[var(--k-mute-2)]" aria-hidden />
                    )}
                  </div>
                  <p className="mt-2.5 text-[12px] font-semibold text-[var(--k-ink)] leading-[1.45]">{it.title}</p>
                  <p className="mt-1 text-[12px] text-[var(--k-mute-2)] leading-[1.5]">
                    {it.color ? `${it.color} · ` : ''}{it.price != null ? `₹${it.price}` : ''}
                    {it.productUrl && <ExternalLink size={9} className="ml-1 inline text-[var(--k-mute-2)]" aria-hidden />}
                  </p>
                  {sizes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1 border-t border-[var(--k-line-4)] pt-1.5">
                      {sizes.map(s => {
                        const q = qtyOf(s)
                        const zero = q != null && q <= 0
                        return (
                          <span
                            key={s.sku}
                            title={`${s.size || 'One size'}: ${q ?? '—'} in stock`}
                            className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-[1px] text-[9px] font-semibold leading-[1.4] cursor-default ${
                              zero
                                ? 'border-[var(--k-rust)]/30 bg-[var(--k-rust)]/8 text-[var(--k-rust)]'
                                : 'border-[var(--k-line)] bg-[var(--k-paper)] text-[var(--k-mute)]'
                            }`}
                          >
                            {s.size || '—'}
                            <span className={`font-semibold tabular-nums ${zero ? 'text-[var(--k-rust)]' : 'text-[var(--k-ink-3)]'}`}>{q ?? '–'}</span>
                          </span>
                        )
                      })}
                    </div>
                  )}
                </>
              )
              // The colour's own action sits outside the link, so a click on it never opens the product page.
              const foot = (it.discontinued || (act && it.productId)) && (
                <div className="mh-dfoot mh-dfoot--col">
                  {it.discontinued && <Status tone="bad">Discontinued</Status>}
                  {act && it.productId && (
                    <DiscontinueButton action={it.discontinued ? 'revert' : 'discontinue'}
                      onClick={() => act({ action: it.discontinued ? 'revert' : 'discontinue', level: 'colour', code: baseSku, productId: it.productId!, label: it.title })}>
                      {it.discontinued ? 'Revert' : 'Discontinue'}
                    </DiscontinueButton>
                  )}
                </div>
              )
              return (
                <div key={it.key} className={`k-card k-hl flex flex-col p-3 ${it.productUrl ? '' : 'opacity-80'}`}>
                  {it.productUrl ? <a href={it.productUrl} target="_blank" rel="noreferrer" className="group mb-2.5 block">{card}</a> : <div className="mb-2.5">{card}</div>}
                  {foot}
                </div>
              )
            })}
          </div>
          {loading && items.length === 0 && images && images.length > 0 && (
            <div className="flex justify-center pt-4"><FamilyStrip variant="pop" images={images} colors={colors} label={productType || baseSku} /></div>
          )}
          {loading && (
            <p className="flex items-center justify-center gap-2 py-10 text-[12px] text-[var(--k-mute-2)]">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Loading family variants…
            </p>
          )}
          {!loading && items.length === 0 && (
            <p className="py-6 text-center text-[12px] text-[var(--k-mute-2)]">No products to show.</p>
          )}
        </div>
      </div>
    </div>
  )
}
