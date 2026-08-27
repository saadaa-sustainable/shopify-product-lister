'use client'

import { useState } from 'react'
import { BadgePercent, Search, Tag as TagIcon, Eraser, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'

interface TaggedProduct {
  id: string
  title: string
  status: string
  price: string | null
  prelaunchPrice: string | null
  prelaunchCompare: string | null
}

const inr = (v: string | null) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN')}`)

export default function PrelaunchPricingPage() {
  const toast = useToast()
  const [tag, setTag] = useState('')
  const [price, setPrice] = useState('')
  const [compareAt, setCompareAt] = useState('')
  const [products, setProducts] = useState<TaggedProduct[] | null>(null)
  const [previewedTag, setPreviewedTag] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<'apply' | 'clear' | null>(null)
  const [confirm, setConfirm] = useState<'apply' | 'clear' | null>(null)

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

  const run = async (action: 'apply' | 'clear') => {
    setConfirm(null)
    setBusy(action)
    try {
      const res = await fetch('/api/shopify/prelaunch-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'apply'
          ? { action, tag: previewedTag, price, compareAt }
          : { action, tag: previewedTag }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Operation failed')
      toast.show(action === 'apply'
        ? `Pre-launch price set on ${json.count} product(s)`
        : `Pre-launch price cleared from ${json.count} product(s)`, { tone: 'success' })
      await preview()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Operation failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const applied = products?.filter(p => p.prelaunchPrice != null).length ?? 0
  const canApply = previewedTag !== '' && (products?.length ?? 0) > 0 && Number(price) > 0 && (compareAt === '' || Number(compareAt) > Number(price))

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--bg-muted)] text-[var(--accent-pink)]">
          <BadgePercent className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-xl font-semibold">Pre-launch pricing</h1>
          <p className="text-sm text-[var(--text-mid)]">
            Set a display-only launch price on every product carrying a style tag. Storefront cards and PDP show it; checkout still charges the real Shopify price.
          </p>
        </div>
      </header>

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
              <Button onClick={() => setConfirm('apply')} disabled={!canApply || busy !== null}>
                {busy === 'apply' ? <Spinner /> : null} Apply to {products.length}
              </Button>
              <Button variant="secondary" onClick={() => setConfirm('clear')} disabled={applied === 0 || busy !== null}>
                {busy === 'clear' ? <Spinner /> : <Eraser className="h-4 w-4" aria-hidden="true" />} Clear
              </Button>
            </div>
          </div>
          {products.length === 0 ? (
            <EmptyState title="No products" hint={`Nothing carries the tag "${previewedTag}".`} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] text-left text-[var(--text-mid)]">
                    <th className="py-2 pr-3 font-medium">Product</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Real price</th>
                    <th className="py-2 pr-3 font-medium">Pre-launch</th>
                    <th className="py-2 font-medium">Compare-at</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => (
                    <tr key={p.id} className="border-b border-[var(--border-soft)] last:border-b-0">
                      <td className="py-2 pr-3">{p.title}</td>
                      <td className="py-2 pr-3">{p.status}</td>
                      <td className="py-2 pr-3">{inr(p.price)}</td>
                      <td className="py-2 pr-3">{p.prelaunchPrice ? <b>{inr(p.prelaunchPrice)}</b> : '—'}</td>
                      <td className="py-2">{inr(p.prelaunchCompare)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'apply' ? 'Apply pre-launch price?' : 'Clear pre-launch price?'}
      >
        <p className="text-sm">
          {confirm === 'apply'
            ? <>This writes to Shopify: display price <b>₹{price}</b>{compareAt && <> (compare-at ₹{compareAt})</>} on <b>{products?.length}</b> product(s) tagged <span className="font-mono">{previewedTag}</span>. Checkout keeps charging the real price.</>
            : <>This removes the pre-launch display price from all <b>{products?.length}</b> product(s) tagged <span className="font-mono">{previewedTag}</span> — storefront goes back to real prices.</>}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button onClick={() => run(confirm!)}>{confirm === 'apply' ? 'Apply' : 'Clear'}</Button>
        </div>
      </Modal>
    </main>
  )
}
