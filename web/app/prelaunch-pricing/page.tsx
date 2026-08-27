'use client'

import { useState, useEffect, useCallback } from 'react'
import { Search, Tag as TagIcon, Eraser, CheckCircle2, History, RotateCcw } from 'lucide-react'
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

const inr = (v: string | null) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN')}`)

interface HistoryEntry {
  ts: string
  user: string
  action: 'apply' | 'clear'
  tag: string
  price?: string
  compareAt?: string
  count: number
}

const when = (ts: string) => new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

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

  const loadHistory = useCallback(() => {
    fetch('/api/shopify/prelaunch-pricing?history=1')
      .then(r => r.json())
      .then(j => { if (j.history) { setHistory(j.history); setActive(j.active || []) } })
      .catch(() => {})
  }, [])
  useEffect(() => { loadHistory() }, [loadHistory])

  const preview = async () => {
    const t = tag.trim()
    if (!t) { toast.show('Enter a style tag first (e.g. SMCHS)', { tone: 'error' }); return }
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
      if (previewedTag === runTag) await preview()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Operation failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const applied = products?.filter(p => p.prelaunchPrice != null).length ?? 0
  const canApply = previewedTag !== '' && (products?.length ?? 0) > 0 && Number(price) > 0 && (compareAt === '' || Number(compareAt) > Number(price))

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">

      {active.length > 0 && (
        <section className="mb-6 rounded-xl border border-[var(--success-mid)] bg-[var(--success-bg,#f2faf5)] p-4">
          <p className="mb-2 text-sm font-semibold"><CheckCircle2 className="mr-1 inline h-4 w-4 text-[var(--success-mid)]" aria-hidden="true" />Live pre-launch prices</p>
          <ul className="flex flex-wrap gap-2">
            {active.map(a => (
              <li key={a.tag} className="flex items-center gap-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-white)] px-3 py-1.5 text-sm">
                <span className="font-mono font-semibold">{a.tag}</span>
                <span>{inr(a.price ?? null)}{a.compareAt && <s className="ml-1 text-xs text-[var(--text-tertiary)]">{inr(a.compareAt)}</s>}</span>
                <span className="text-xs text-[var(--text-mid)]">· {a.count} products</span>
                <button
                  type="button"
                  onClick={() => setConfirm({ action: 'clear', tag: a.tag, count: a.count })}
                  disabled={busy !== null}
                  className="ml-1 inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] px-2 py-0.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" /> Restore real price
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-xl border border-[var(--border-soft)] p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">Style tag</span>
            <input
              value={tag}
              onChange={e => setTag(e.target.value.toUpperCase())}
              placeholder="SMCHS"
              className="w-36 rounded-lg border border-[var(--border-soft)] px-3 py-2 font-mono uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">Launch price (₹)</span>
            <input
              value={price}
              onChange={e => setPrice(e.target.value.replace(/[^\d.]/g, ''))}
              placeholder="999"
              inputMode="decimal"
              className="w-32 rounded-lg border border-[var(--border-soft)] px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 font-medium">Compare-at (₹, optional)</span>
            <input
              value={compareAt}
              onChange={e => setCompareAt(e.target.value.replace(/[^\d.]/g, ''))}
              placeholder="2399"
              inputMode="decimal"
              className="w-32 rounded-lg border border-[var(--border-soft)] px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          </label>
          <Button onClick={preview} disabled={loading}>
            {loading ? <Spinner /> : <Search className="h-4 w-4" aria-hidden="true" />} Preview products
          </Button>
        </div>
        {compareAt !== '' && Number(compareAt) <= Number(price) && (
          <p className="mt-2 text-sm text-[var(--danger,#b42318)]">Compare-at must be greater than the launch price.</p>
        )}
      </section>

      {products && (
        <section className="mt-6 rounded-xl border border-[var(--border-soft)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              <TagIcon className="mr-1 inline h-4 w-4" aria-hidden="true" />
              <b>{products.length}</b> product(s) carry <span className="font-mono">{previewedTag}</span>
              {applied > 0 && <span className="ml-2 text-[var(--success-mid)]"><CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden="true" />{applied} already have a pre-launch price</span>}
            </p>
            <div className="flex gap-2">
              <Button onClick={() => setConfirm({ action: 'apply', tag: previewedTag, count: products?.length })} disabled={!canApply || busy !== null}>
                {busy === 'apply' ? <Spinner /> : null} Apply to {products.length}
              </Button>
              <Button variant="secondary" onClick={() => setConfirm({ action: 'clear', tag: previewedTag, count: products?.length })} disabled={applied === 0 || busy !== null}>
                {busy === 'clear' ? <Spinner /> : <Eraser className="h-4 w-4" aria-hidden="true" />} Clear
              </Button>
            </div>
          </div>
          {products.length === 0 ? (
            <EmptyState title="No products" hint={`Nothing carries the tag "${previewedTag}".`} />
          ) : (
            <ul className="divide-y divide-[var(--border-soft)]">
              {products.map(p => {
                const willPrice = Number(price) > 0 ? Number(price) : null
                const willCmp = compareAt !== '' && Number(compareAt) > Number(price) ? Number(compareAt) : null
                const willOff = willPrice && willCmp ? Math.round((willCmp - willPrice) / willCmp * 100) : null
                return (
                  <li key={p.id} className="flex items-center gap-4 py-3">
                    <a
                      href={`https://saadaa.in/products/${p.handle}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-muted)]"
                    >
                      {p.image && <img src={p.image} alt={p.title} className="h-full w-full object-cover" />}
                    </a>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{p.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-mid)]">
                        <Tag tone={p.status === 'ACTIVE' ? 'success' : 'warning'}>{p.status}</Tag>
                        <span>{p.totalInventory} in stock</span>
                        <span className="truncate">/{p.handle}</span>
                      </p>
                    </div>
                    <div className="hidden w-32 shrink-0 text-right text-sm sm:block">
                      <p className="text-xs text-[var(--text-mid)]">Real</p>
                      <p className="font-semibold">{inr(p.price)}{p.compareAt && Number(p.compareAt) > Number(p.price) && <s className="ml-1 text-xs font-normal text-[var(--text-tertiary)]">{inr(p.compareAt)}</s>}</p>
                    </div>
                    <div className="w-40 shrink-0 text-right text-sm">
                      {p.prelaunchPrice ? (
                        <>
                          <p className="text-xs text-[var(--success-mid)]">Live pre-launch</p>
                          <p className="font-bold text-[var(--success-mid)]">{inr(p.prelaunchPrice)}{p.prelaunchCompare && <s className="ml-1 text-xs font-normal text-[var(--text-tertiary)]">{inr(p.prelaunchCompare)}</s>}</p>
                        </>
                      ) : willPrice ? (
                        <>
                          <p className="text-xs text-[var(--text-mid)]">Will show</p>
                          <p className="font-bold">{inr(String(willPrice))}
                            {willCmp && <s className="ml-1 text-xs font-normal text-[var(--text-tertiary)]">{inr(String(willCmp))}</s>}
                            {willOff && <span className="ml-1 rounded bg-[var(--success-bg,#e8f5ee)] px-1 py-0.5 text-[10px] font-bold text-[var(--success-mid)]">{willOff}% OFF</span>}
                          </p>
                        </>
                      ) : (
                        <p className="text-[var(--text-tertiary)]">—</p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {history.length > 0 && (
        <section className="mt-6 rounded-xl border border-[var(--border-soft)] p-4">
          <p className="mb-2 text-sm font-semibold"><History className="mr-1 inline h-4 w-4" aria-hidden="true" />History</p>
          <ul className="divide-y divide-[var(--border-soft)] text-sm">
            {history.slice(0, 20).map((h, i) => (
              <li key={h.ts + i} className="flex flex-wrap items-center gap-2 py-2">
                <span className="w-32 shrink-0 text-xs text-[var(--text-mid)]">{when(h.ts)}</span>
                <Tag tone={h.action === 'apply' ? 'success' : 'default'}>{h.action === 'apply' ? 'Applied' : 'Restored'}</Tag>
                <span className="font-mono font-semibold">{h.tag}</span>
                {h.action === 'apply' && <span>{inr(h.price ?? null)}{h.compareAt && <s className="ml-1 text-xs text-[var(--text-tertiary)]">{inr(h.compareAt)}</s>}</span>}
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
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button onClick={() => confirm && run(confirm.action, confirm.tag)}>{confirm?.action === 'apply' ? 'Apply' : 'Restore real price'}</Button>
        </div>
      </Modal>
    </div>
  )
}
