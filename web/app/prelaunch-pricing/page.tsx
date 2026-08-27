'use client'

import { useState, useEffect, useCallback } from 'react'
import { Search, Tag as TagIcon, Eraser, CheckCircle2, History, RotateCcw, FileCode2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { Tag } from '@/components/ui/Tag'

interface TaggedProduct {
  id: string
  title: string
  handle: string
  status: string
  image: string | null
  totalInventory: number
  price: string | null
  compareAt: string | null
  prelaunchPrice: string | null
  prelaunchCompare: string | null
}

interface HistoryEntry {
  ts: string
  user: string
  action: 'apply' | 'clear'
  tag: string
  price?: string
  compareAt?: string
  count: number
}

const inr = (v: string | number | null) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN')}`)
const when = (ts: string) => new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

interface ThemeChange {
  file: string
  what: string
  code: string
}

const THEME_CHANGES: ThemeChange[] = [
  {
    file: 'Metafield definitions (Shopify Admin)',
    what: 'Two product metafields hold the display prices, in rupees. Storefront access is PUBLIC_READ so JS engines can also read them. Absent metafield = zero behavior change anywhere.',
    code: `custom.prelaunch_price       number_decimal  (definition 203099537654)
custom.prelaunch_compare_at  number_decimal  (definition 203099570422)`,
  },
  {
    file: 'snippets/product-card.liquid',
    what: 'Old collection card. Override inserted just before the RENDERING block — beats both the hardcoded title→price map and the per-tag override blocks that used to be hand-edited each launch.',
    code: `{%- assign pl_mf = product.metafields.custom.prelaunch_price -%}
{%- if pl_mf != blank -%}
  {%- assign override_active = true -%}
  {%- assign override_price_cents = pl_mf | times: 100 | round -%}
  {%- assign override_compare_cents = 0 -%}
  {%- assign pl_cmp = product.metafields.custom.prelaunch_compare_at -%}
  {%- if pl_cmp != blank -%}{%- assign override_compare_cents = pl_cmp | times: 100 | round -%}{%- endif -%}
  {%- assign matched_selling_price = 0 -%}
  {%- assign matched_mrp = 0 -%}
{%- endif -%}`,
  },
  {
    file: 'snippets/price-list.liquid',
    what: 'Theme-wide price renderer (PDP main price, quick-buy, price-list cards, cart line items). The ACTIVE <price-list> body (third copy in the file) is wrapped: metafield present → render it, else the original branches run untouched.',
    code: `{%- assign pl_mf = pl_prod.metafields.custom.prelaunch_price -%}
{%- if pl_mf != blank -%}
  <sale-price ...>{{ pl_p | money_without_trailing_zeros }}</sale-price>
  {%- if pl_c > pl_p -%}<compare-at-price ...>{{ pl_c | money_without_trailing_zeros }}</compare-at-price>{%- endif -%}
{%- else -%}
  ... original variant / line_item / product branches ...
{%- endif -%}`,
  },
  {
    file: 'sections/new-collection-page.liquid',
    what: 'New collection template card engine (Storefront API). Query fetches the two metafields; normalize() swaps the display price/compare before cards render.',
    code: `NODE_FIELDS += ' plPrice: metafield(namespace: "custom", key: "prelaunch_price") { value }'
             + ' plCmp: metafield(namespace: "custom", key: "prelaunch_compare_at") { value }'

var plv = p.plPrice ? parseFloat(p.plPrice.value) : 0;
if (plv > 0) {
  basePrice = plv;
  var plc = p.plCmp ? parseFloat(p.plCmp.value) : 0;
  cmpRaw = plc > plv ? plc : 0;
}`,
  },
  {
    file: 'snippets/sidecart-strickthrough-price.liquid',
    what: 'GoKwik cart drawer. On open it fetches /cart.js handles, reads their prelaunch metafields via Storefront (cached), and injects the MRP strikethrough + % OFF pill — beating the static discountedProductData name list. The charged price line is never modified.',
    code: `function loadPrelaunchMap() {
  fetch('/cart.js') → handles → Storefront metafield query → window.__sdPl[title] = { price, cmp }
}
// in the item loop, before the static list:
const plEntry = window.__sdPl[productName.toLowerCase()];
if (plEntry && plEntry.cmp > price) { inject MRP + % OFF from plEntry; skip static list }`,
  },
]

const inputClass =
  'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

export default function PrelaunchPricingPage() {
  const toast = useToast()
  const [tag, setTag] = useState('')
  const [price, setPrice] = useState('')
  const [compareAt, setCompareAt] = useState('')
  const [products, setProducts] = useState<TaggedProduct[] | null>(null)
  const [previewedTag, setPreviewedTag] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<'apply' | 'clear' | null>(null)
  const [confirm, setConfirm] = useState<{ action: 'apply' | 'clear'; tag: string; count?: number } | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [active, setActive] = useState<HistoryEntry[]>([])
  const [view, setView] = useState<'tool' | 'code'>('tool')

  const loadHistory = useCallback(() => {
    fetch('/api/shopify/prelaunch-pricing?history=1')
      .then(r => r.json())
      .then(j => { if (j.history) { setHistory(j.history); setActive(j.active || []) } })
      .catch(() => {})
  }, [])
  useEffect(() => { loadHistory() }, [loadHistory])

  const preview = async (t0?: string) => {
    const t = (t0 ?? tag).trim()
    if (!t) { toast.show('Enter a style tag first (e.g. SMCHS)', { tone: 'error' }); return }
    if (t0) setTag(t0)
    setLoading(true)
    setProducts(null)
    try {
      const res = await fetch(`/api/shopify/prelaunch-pricing?tag=${encodeURIComponent(t)}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Preview failed')
      setProducts(json.products)
      setPreviewedTag(t)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Preview failed', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  const run = async (action: 'apply' | 'clear', runTag: string) => {
    setConfirm(null)
    setBusy(action)
    try {
      const res = await fetch('/api/shopify/prelaunch-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'apply'
          ? { action, tag: runTag, price, compareAt }
          : { action, tag: runTag }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Operation failed')
      toast.show(action === 'apply'
        ? `Pre-launch price set on ${json.count} product(s)`
        : `Real price restored on ${json.count} product(s)`, { tone: 'success' })
      if (json.history) { setHistory(json.history); setActive(json.active || []) }
      if (previewedTag === runTag) await preview(runTag)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Operation failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const applied = products?.filter(p => p.prelaunchPrice != null).length ?? 0
  const canApply = previewedTag !== '' && (products?.length ?? 0) > 0 && Number(price) > 0 && (compareAt === '' || Number(compareAt) > Number(price))
  const willPrice = Number(price) > 0 ? Number(price) : null
  const willCmp = compareAt !== '' && Number(compareAt) > Number(price) ? Number(compareAt) : null
  const willOff = willPrice && willCmp ? Math.round((willCmp - willPrice) / willCmp * 100) : null

  return (
    <div className="mx-auto max-w-[1480px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">

      <div className="flex gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-1 sm:w-fit">
        {([['tool', 'Pricing tool'], ['code', 'Theme changes']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition-colors sm:flex-none ${view === id ? 'bg-[var(--bg-white)] shadow-sm' : 'text-[var(--text-mid)] hover:text-[var(--text-primary)]'}`}
          >
            {id === 'code' ? <FileCode2 className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
            {label}
          </button>
        ))}
      </div>

      {view === 'code' && (
        <section className="space-y-4">
          <p className="text-sm text-[var(--text-mid)]">
            Every Shopify theme change this system depends on (pushed 27 Aug 2026). When the metafields are absent the theme behaves exactly as before — these are pure display overrides.
          </p>
          {THEME_CHANGES.map(c => (
            <div key={c.file} className="overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)]">
              <div className="border-b border-[var(--border-soft)] px-4 py-3">
                <p className="font-mono text-sm font-bold">{c.file}</p>
                <p className="mt-1 text-sm text-[var(--text-mid)]">{c.what}</p>
              </div>
              <pre className="overflow-x-auto bg-[var(--bg-page-alt)] p-4 text-xs leading-relaxed"><code>{c.code}</code></pre>
            </div>
          ))}
        </section>
      )}

      {view === 'tool' && active.length > 0 && (
        <section className="rounded-2xl border border-[var(--success-mid)] bg-[var(--bg-white)] p-4 sm:p-5">
          <p className="mb-3 text-sm font-semibold">
            <CheckCircle2 className="mr-1.5 inline h-4 w-4 text-[var(--success-mid)]" aria-hidden="true" />
            Live pre-launch prices
          </p>
          <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {active.map(a => (
              <li key={a.tag} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-3 py-2 text-sm sm:justify-start">
                <span className="flex items-center gap-2">
                  <span className="font-mono font-bold">{a.tag}</span>
                  <span className="font-semibold">{inr(a.price ?? null)}</span>
                  {a.compareAt && <s className="text-xs text-[var(--text-tertiary)]">{inr(a.compareAt)}</s>}
                  <span className="text-xs text-[var(--text-mid)]">{a.count} products</span>
                </span>
                <button
                  type="button"
                  onClick={() => setConfirm({ action: 'clear', tag: a.tag, count: a.count })}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--brand-tint)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Restore real price
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view === 'tool' && (
      <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
        <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[150px_150px_170px_auto]">
          <label className="col-span-2 flex flex-col gap-1.5 text-sm lg:col-span-1">
            <span className="font-medium">Style tag</span>
            <input value={tag} onChange={e => setTag(e.target.value.toUpperCase())} placeholder="SMCHS"
              className={`${inputClass} max-w-[160px] font-mono uppercase lg:max-w-none`} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Launch price (₹)</span>
            <input value={price} onChange={e => setPrice(e.target.value.replace(/[^\d.]/g, ''))} placeholder="999" inputMode="decimal"
              className={inputClass} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="whitespace-nowrap font-medium">Compare-at (₹)</span>
            <input value={compareAt} onChange={e => setCompareAt(e.target.value.replace(/[^\d.]/g, ''))} placeholder="2399 (optional)" inputMode="decimal"
              className={inputClass} />
          </label>
          <div className="col-span-2 lg:col-span-1">
            <Button onClick={() => preview()} disabled={loading} className="w-full lg:w-auto">
              {loading ? <Spinner /> : <Search className="h-4 w-4" aria-hidden="true" />} Preview products
            </Button>
          </div>
        </div>
        {willPrice != null && (
          <p className="mt-3 text-sm text-[var(--text-mid)]">
            Storefront will show <b className="text-[var(--text-primary)]">{inr(willPrice)}</b>
            {willCmp && <> <s className="text-[var(--text-tertiary)]">{inr(willCmp)}</s></>}
            {willOff && <span className="ml-1.5 rounded bg-[var(--success-bg,#e8f5ee)] px-1.5 py-0.5 text-xs font-bold text-[var(--success-mid)]">{willOff}% OFF</span>}
            <span className="ml-1.5">— checkout keeps charging the real price.</span>
          </p>
        )}
        {compareAt !== '' && Number(compareAt) <= Number(price) && (
          <p className="mt-2 text-sm text-[var(--danger,#b42318)]">Compare-at must be greater than the launch price.</p>
        )}
      </section>
      )}

      {view === 'tool' && products && (
        <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">
              <TagIcon className="mr-1 inline h-4 w-4" aria-hidden="true" />
              <b>{products.length}</b> product(s) carry <span className="font-mono font-bold">{previewedTag}</span>
              {applied > 0 && (
                <span className="ml-2 text-[var(--success-mid)]">
                  <CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden="true" />{applied} live
                </span>
              )}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button onClick={() => setConfirm({ action: 'apply', tag: previewedTag, count: products.length })} disabled={!canApply || busy !== null} className="w-full sm:w-auto">
                {busy === 'apply' ? <Spinner /> : null} Apply to {products.length} products
              </Button>
              <Button variant="secondary" onClick={() => setConfirm({ action: 'clear', tag: previewedTag, count: products.length })} disabled={applied === 0 || busy !== null} className="w-full sm:w-auto">
                {busy === 'clear' ? <Spinner /> : <Eraser className="h-4 w-4" aria-hidden="true" />} Restore real price
              </Button>
            </div>
          </div>

          {products.length === 0 ? (
            <EmptyState title="No products" hint={`Nothing carries the tag "${previewedTag}".`} />
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {products.map(p => (
                <li key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)]">
                  <a href={`https://saadaa.in/products/${p.handle}`} target="_blank" rel="noreferrer"
                    className="relative block aspect-[3/4] w-full overflow-hidden bg-[var(--bg-muted)]">
                    {p.image && <img src={p.image} alt={p.title} className="h-full w-full object-cover" loading="lazy" />}
                    <span className={`absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${p.status === 'ACTIVE' ? 'bg-[var(--success-bg,#e8f5ee)] text-[var(--success-mid)]' : 'bg-[var(--bg-muted)] text-[var(--text-mid)]'}`}>
                      {p.status}
                    </span>
                  </a>
                  <div className="flex flex-1 flex-col gap-1 p-2.5">
                    <p className="line-clamp-2 text-xs font-semibold leading-snug sm:text-[13px]">{p.title}</p>
                    <p className="text-[11px] text-[var(--text-mid)]">{p.totalInventory} in stock</p>
                    <p className="mt-auto pt-1 text-sm font-bold">
                      {inr(p.price)}
                      {p.compareAt && Number(p.compareAt) > Number(p.price) && (
                        <s className="ml-1 text-[11px] font-normal text-[var(--text-tertiary)]">{inr(p.compareAt)}</s>
                      )}
                    </p>
                    {p.prelaunchPrice ? (
                      <p className="rounded-md bg-[var(--success-bg,#e8f5ee)] px-1.5 py-1 text-[11px] font-bold text-[var(--success-mid)]">
                        LIVE {inr(p.prelaunchPrice)}
                        {p.prelaunchCompare && <s className="ml-1 font-normal opacity-70">{inr(p.prelaunchCompare)}</s>}
                      </p>
                    ) : willPrice ? (
                      <p className="rounded-md bg-[var(--bg-muted)] px-1.5 py-1 text-[11px] font-semibold text-[var(--text-mid)]">
                        Will show {inr(willPrice)}{willCmp && <s className="ml-1 font-normal">{inr(willCmp)}</s>}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {view === 'tool' && history.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
          <p className="mb-2 text-sm font-semibold"><History className="mr-1.5 inline h-4 w-4" aria-hidden="true" />History</p>
          <ul className="divide-y divide-[var(--border-soft)] text-sm">
            {history.slice(0, 20).map((h, i) => (
              <li key={h.ts + i} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 py-2.5">
                <span className="w-full shrink-0 text-xs text-[var(--text-mid)] sm:w-32">{when(h.ts)}</span>
                <Tag tone={h.action === 'apply' ? 'success' : 'default'}>{h.action === 'apply' ? 'Applied' : 'Restored'}</Tag>
                <span className="font-mono font-bold">{h.tag}</span>
                {h.action === 'apply' && (
                  <span className="font-semibold">
                    {inr(h.price ?? null)}
                    {h.compareAt && <s className="ml-1 text-xs font-normal text-[var(--text-tertiary)]">{inr(h.compareAt)}</s>}
                  </span>
                )}
                <span className="text-xs text-[var(--text-mid)]">{h.count} products · {h.user}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm?.action === 'apply' ? 'Apply pre-launch price?' : 'Restore real price?'}
      >
        <p className="text-sm">
          {confirm?.action === 'apply'
            ? <>This writes to Shopify: display price <b>₹{price}</b>{compareAt && <> (compare-at ₹{compareAt})</>} on <b>{confirm?.count ?? '?'}</b> product(s) tagged <span className="font-mono">{confirm?.tag}</span>. Checkout keeps charging the real price.</>
            : <>This removes the pre-launch display price from all products tagged <span className="font-mono">{confirm?.tag}</span> — the storefront goes back to real prices instantly.</>}
        </p>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button onClick={() => confirm && run(confirm.action, confirm.tag)}>{confirm?.action === 'apply' ? 'Apply' : 'Restore real price'}</Button>
        </div>
      </Modal>
    </div>
  )
}
