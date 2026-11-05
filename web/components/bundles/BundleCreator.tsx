'use client'

import { useCallback, useMemo, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, ExternalLink, Package, Search, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { CARD, CARD_BODY, CARD_HEAD, CHIP, FIELD, H_CARD, SUB, TONE } from '@/lib/ui-chrome'
import { MAX_SLOTS } from '@/lib/bundles'

const STORE_ADMIN = 'https://admin.shopify.com/store/saadaa-design'
const SLOT_OPTIONS = [2, 3, 4, 5, 6]

interface SourceProduct {
  handle: string
  title: string
  colour: string
  image: string | null
  status: string
  totalInventory: number | null
  styleCode?: string | null
}

interface CreatedResult {
  metaobject: { id: string; handle: string }
  product: { id: string; handle: string; title: string }
  warnings: string[]
  connected: boolean
}

/**
 * Build a Pick Any N bundle.
 *
 * Two panes on purpose: the steps on the left are the decisions, the panel on the
 * right is what you are about to create. A long single-column form made the
 * "create" button the only feedback you got, which is how people ship the wrong
 * bundle — everything that matters is now visible while you are still choosing.
 *
 * Every product found is chosen by default; a bundle normally offers the whole
 * family, so unticking is the exception and that is what costs a click.
 */
export default function BundleCreator({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const toast = useToast()

  const [title, setTitle] = useState('')
  const [slotCount, setSlotCount] = useState(5)
  const [price, setPrice] = useState('')
  const [compareAt, setCompareAt] = useState('')

  const [tag, setTag] = useState('')
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState<SourceProduct[] | null>(null)
  const [foundIncomplete, setFoundIncomplete] = useState(false)
  const [productQuery, setProductQuery] = useState('')
  const [productMatches, setProductMatches] = useState<SourceProduct[]>([])
  const [productMatchesIncomplete, setProductMatchesIncomplete] = useState(false)

  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<CreatedResult | null>(null)
  const [confirmCreate, setConfirmCreate] = useState(false)
  const [failure, setFailure] = useState('')

  const loadFamily = useCallback(async (term: string) => {
    if (!term) return
    setSearching(true)
    try {
      const res = await fetch(`/api/shopify/bundles/source?tag=${encodeURIComponent(term)}`)
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      const products: SourceProduct[] = data.products
      setFound(products)
      setFoundIncomplete(data.incomplete === true)
      if (products.length === 0) toast.show(`No active products carry the tag "${term}".`, { tone: 'error' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' })
    } finally {
      setSearching(false)
    }
  }, [toast])

  const search = useCallback(() => loadFamily(tag.trim()), [tag, loadFamily])

  const submit = useCallback(async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/shopify/bundles/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, slotCount, styleCode: tag.trim(), price, compareAtPrice: compareAt }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        const partialId = data.partial?.metaobject?.id
        setFailure(partialId ? `${data.error} Created combo ID: ${partialId}. Give this ID to your Shopify admin; do not create another copy.` : (data.error ?? 'Create failed'))
        throw new Error(data.error ?? 'Create failed')
      }
      setFailure('')
      setResult(data)
      setConfirmCreate(false)
      toast.show(`Created "${title}" as a draft.`, { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Create failed', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }, [title, slotCount, tag, price, compareAt, toast])

  const findFamily = useCallback(async () => {
    if (productQuery.trim().length < 2) return
    setSearching(true)
    try {
      const res = await fetch(`/api/shopify/bundles/source?q=${encodeURIComponent(productQuery.trim())}`)
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error ?? 'Search failed')
      setProductMatches(data.products ?? [])
      setProductMatchesIncomplete(data.incomplete === true)
      if (!data.products?.length) toast.show('No active products matched. Try another name.', { tone: 'error' })
    } catch (e) { toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' }) }
    finally { setSearching(false) }
  }, [productQuery, toast])

  const nameOk = !!title.trim()
  const codeOk = /^[A-Z0-9_-]{2,32}$/i.test(tag.trim()) && (found?.length ?? 0) >= slotCount
  const priceOk = /^\d+(\.\d{1,2})?$/.test(price) && Number(price) > 0
  const compareOk = !compareAt.trim() || (/^\d+(\.\d{1,2})?$/.test(compareAt) && Number(compareAt) >= Number(price))
  const ready = nameOk && codeOk && priceOk && compareOk
  const thin = (found?.length ?? 0) > 0 && (found?.length ?? 0) < slotCount

  const money = (v: string) => (/^\d+(\.\d{1,2})?$/.test(v) ? `₹${Number(v).toLocaleString('en-IN')}` : null)

  if (result) {
    return (
      <div className={CARD}>
        <div className={CARD_BODY}>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-[var(--success-mid)]" />
            <div className="min-w-0">
              <h3 className={H_CARD}>{result.product.title} created as a draft</h3>
              <p className={SUB}>
                Combo <span className="font-medium">{result.metaobject.handle}</span> with {slotCount} slots.
                {result.connected ? ' Product connection saved.' : ' Product connection needs review in Shopify.'}
              </p>
              {result.warnings.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {result.warnings.map(w => (
                    <li key={w} className="flex items-start gap-2 text-[12.5px] text-[var(--warning-text)]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => window.open(`${STORE_ADMIN}/products/${result.product.id.split('/').pop()}`, '_blank')}
                  icon={<ExternalLink className="h-4 w-4" />}
                >
                  Open in Shopify
                </Button>
                <Button variant="ghost" onClick={onDone}>
                  Done
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={CARD}>
      <div className={CARD_HEAD}>
        <div className="min-w-0">
          <h3 className={H_CARD}>New bundle</h3>
          <p className={SUB}>Creates a draft product and its combo. Nothing goes live until you publish it.</p>
        </div>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      {failure && <p role="alert" className="mx-4 mt-4 rounded-lg border border-[var(--error-bg)] bg-[var(--error-bg)] px-3 py-2 text-[12.5px] text-[var(--error-text)]">{failure}</p>}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* ── Steps ─────────────────────────────────────────────── */}
        <div className="divide-y divide-[var(--border-soft)]">
          <Step n={1} title="Name it" done={nameOk}>
            <div className="grid gap-3">
              <label className="block">
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Pick Any 5 Cotton Pant"
                  aria-label="Bundle name"
                  className={FIELD}
                />
                <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">Shown on the product page</span>
              </label>
            </div>
          </Step>

          <Step n={2} title="How many does the shopper pick?" done>
            <div
              role="group"
              aria-label="Slot count"
              className="inline-flex overflow-hidden rounded-lg border border-[var(--border-primary)]"
            >
              {SLOT_OPTIONS.map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setSlotCount(n)}
                  aria-pressed={slotCount === n}
                  className={`min-w-[52px] border-r border-[var(--border-soft)] px-3.5 py-2 text-[13px] font-semibold transition-colors last:border-r-0 ${
                    slotCount === n
                      ? 'bg-[var(--text-primary)] text-[var(--bg-white)]'
                      : 'bg-[var(--bg-white)] text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]'
                  }`}
                >
                  {n}
                </button>
              ))}
              {slotCount > MAX_SLOTS && <span className="px-2 text-[12px]">Max {MAX_SLOTS}</span>}
            </div>
            <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
              Each of the {slotCount} slots offers the same colours.
            </p>
          </Step>

          <Step n={3} title="Choose products" done={codeOk}>
            <p className="mb-2 text-[12.5px] text-[var(--text-secondary)]">Search one product in the range. We will find its colour family.</p>
            <div className="flex gap-2">
              <input value={productQuery} onChange={e => { setProductQuery(e.target.value); setProductMatchesIncomplete(false) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void findFamily() } }} placeholder="e.g. Airy Linen Short Kurta" aria-label="Find product family" className={FIELD} />
              <Button variant="secondary" onClick={findFamily} loading={searching} disabled={productQuery.trim().length < 2}>Search</Button>
            </div>
            {productMatches.length > 0 && <div className="mt-2 max-h-52 space-y-1 overflow-auto rounded-lg border border-[var(--border-primary)] p-1">
              {productMatches.map(p => <button key={p.handle} type="button" onClick={() => { if (!p.styleCode) { toast.show('This product has no style family tag. Choose another product or enter the tag below.', { tone: 'error' }); return } setTag(p.styleCode); setFound(null); setProductMatches([]); setProductMatchesIncomplete(false); void loadFamily(p.styleCode) }} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] hover:bg-[var(--bg-page-alt)]">
                {p.image && <img src={p.image} alt="" loading="lazy" className="h-10 w-8 rounded object-cover" />}
                <span className="min-w-0"><span className="block truncate font-semibold">{p.title}</span><span className="block text-[var(--text-tertiary)]">{p.styleCode ? `Family ${p.styleCode}` : 'No family tag found'}</span></span>
              </button>)}
            </div>}
            {productMatchesIncomplete && <p className="mt-2 text-[12px] text-[var(--warning-text)]">Showing first 100 matches. Narrow search to find other products.</p>}
            <p className="mt-3 mb-1 text-[11.5px] font-semibold text-[var(--text-secondary)]">Family tag</p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-[var(--text-tertiary)]" />
                <input
                  value={tag}
                  onChange={e => { setTag(e.target.value); setFound(null); setFoundIncomplete(false) }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      search()
                    }
                  }}
                  placeholder="Selected from product, or enter e.g. SDCP"
                  aria-label="Style code"
                  className={`${FIELD} pl-9`}
                />
              </div>
              <Button onClick={search} disabled={!tag.trim()} loading={searching}>
                Find
              </Button>
            </div>

            {!found && (
              <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-dashed border-[var(--border-primary)] px-3.5 py-4 text-[12.5px] text-[var(--text-tertiary)]">
                <Sparkles className="mt-0.5 h-4 w-4 flex-none" />
                <span>
                  Every active colour in this family can be chosen on the product page. New colours join automatically.
                </span>
              </div>
            )}

            {found && found.length > 0 && (
              <>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">{foundIncomplete ? 'At least ' : ''}{found.length}</span> active colours found
                  </span>
                  <span className="text-[11.5px] text-[var(--text-tertiary)]">preview only</span>
                </div>
                {foundIncomplete && <p className="mt-2 text-[12px] text-[var(--warning-text)]">Showing first 100 products; more colours may join this bundle automatically.</p>}

                {thin && (
                  <p className={`${CHIP} ${TONE.warning} mt-2`}>
                    <AlertTriangle className="h-3 w-3" />
                    {found.length} colours for {slotCount} slots — a shopper cannot pick a different one each time
                  </p>
                )}

                <ul className="mt-2.5 flex flex-wrap gap-1.5">
                  {found.map(p => (
                    <li
                      key={p.handle}
                      className="flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-page-alt)] py-1 pl-1 pr-2.5"
                    >
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image} alt="" loading="lazy" className="h-5 w-5 flex-none rounded-full object-cover" />
                      ) : (
                        <span className="h-5 w-5 flex-none rounded-full bg-[var(--bg-muted)]" />
                      )}
                      <span className="text-[12px] text-[var(--text-primary)]">{p.colour}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Step>

          <Step n={4} title="Price it" done={priceOk}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <input
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  placeholder="2500"
                  inputMode="decimal"
                  aria-label="Bundle price"
                  className={FIELD}
                />
                <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">What the shopper pays</span>
              </label>
              <label className="block">
                <input
                  value={compareAt}
                  onChange={e => setCompareAt(e.target.value)}
                  placeholder="3495"
                  inputMode="decimal"
                  aria-label="Compare at price"
                  className={FIELD}
                />
                <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">Optional strike-through</span>
              </label>
            </div>
          </Step>
        </div>

        {/* ── Summary ───────────────────────────────────────────── */}
        <aside className="border-t border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-4 lg:border-l lg:border-t-0 lg:p-5">
          <div className="lg:sticky lg:top-4">
            <div className="flex aspect-[4/5] w-full max-w-[150px] items-center justify-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-white)] lg:max-w-none">
              {found && found.length > 0 ? (
                <div className="grid h-full w-full grid-cols-2 gap-px bg-[var(--border-soft)]">
                  {found
                    .slice(0, 4)
                    .map(p =>
                      p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={p.handle} src={p.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <span key={p.handle} className="bg-[var(--bg-muted)]" />
                      ),
                    )}
                </div>
              ) : (
                <Package className="h-7 w-7 text-[var(--text-tertiary)]" />
              )}
            </div>

            <h4 className="mt-3 truncate text-[14px] font-semibold text-[var(--text-primary)]">
              {title.trim() || 'Untitled bundle'}
            </h4>

            <dl className="mt-3 space-y-1.5 text-[12.5px]">
              <Row label="Shopper picks" value={`${slotCount} items`} />
              <Row label="Colours offered" value={found?.length ? `${foundIncomplete ? 'At least ' : ''}${found.length}` : '—'} />
              <Row label="Price" value={money(price) ?? '—'} />
              {money(compareAt) && <Row label="Compare at" value={money(compareAt)!} strike />}
            </dl>

            <div className="mt-4 border-t border-[var(--border-soft)] pt-4">
              <Button onClick={() => setConfirmCreate(true)} disabled={!ready} className="w-full">
                Create bundle
              </Button>
              <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--text-tertiary)]">
                {ready
                  ? 'Created as a draft. Review the product in Shopify before publishing; no offer ID is needed.'
                  : [!nameOk && 'a name', !codeOk && 'enough matching products', !priceOk && 'a valid price', !compareOk && 'a compare-at price above the selling price']
                      .filter(Boolean)
                      .join(', ')
                      .replace(/, ([^,]*)$/, ' and $1')
                      .replace(/^./, c => `Still needs ${c}`)}
              </p>
            </div>
          </div>
        </aside>
      </div>
      <Modal open={confirmCreate} onClose={() => !saving && setConfirmCreate(false)} title="Create draft bundle?" width={480}>
        <p className="text-sm text-[var(--text-secondary)]">Create {title} with {slotCount} item choices from {tag.toUpperCase()} at {money(price)}. Shopify product stays draft until you publish it.</p>
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirmCreate(false)} disabled={saving}>Cancel</Button><Button onClick={submit} loading={saving}>Create draft</Button></div>
      </Modal>
    </div>
  )
}

/** A numbered step. The tick is the only progress indicator anyone needs here. */
function Step({
  n,
  title,
  done,
  children,
}: {
  n: number
  title: string
  done?: boolean
  children: React.ReactNode
}) {
  return (
    <section className="flex gap-3 px-4 py-4 sm:px-5 sm:py-5">
      <span
        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full border text-[11.5px] font-semibold transition-colors ${
          done
            ? 'border-[var(--success-bg)] bg-[var(--success-bg)] text-[var(--success-text)]'
            : 'border-[var(--border-mid)] bg-[var(--bg-white)] text-[var(--text-tertiary)]'
        }`}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</h4>
        <div className="mt-2.5">{children}</div>
      </div>
    </section>
  )
}

function Row({ label, value, strike }: { label: string; value: string; strike?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-[var(--text-tertiary)]">{label}</dt>
      <dd className={`font-semibold tabular-nums text-[var(--text-primary)] ${strike ? 'line-through opacity-60' : ''}`}>
        {value}
      </dd>
    </div>
  )
}
