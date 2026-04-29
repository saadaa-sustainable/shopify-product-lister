'use client'
import { useState, useEffect, useCallback } from 'react'
import type { FakePriceCampaign, CampaignProduct } from '@/lib/fake-price-campaigns'

// ── Types ────────────────────────────────────────────────────────────────────

interface ShopifyTheme { id: number; name: string; role: string; updatedAt: string }
interface FetchedProduct {
  id: string; title: string; handle: string; image: string | null
  currentPricePaise: number; currentComparePaise: number
  category: 'MEN' | 'WOMEN' | 'UNISEX'
}
interface SentinelResult { assetKey: string; hasMarkers: boolean; error?: string }

// ── Helpers ──────────────────────────────────────────────────────────────────

function rupees(paise: number) { return paise > 0 ? `₹${Math.round(paise / 100)}` : '—' }
function toPaise(v: string) { const n = Math.round(parseFloat(v) * 100); return isNaN(n) ? 0 : n }
function discPct(base: number, mrp: number) {
  if (!mrp || !base || mrp <= base) return null
  return Math.round((1 - base / mrp) * 100)
}
function fmtDateLocal(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

const STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  scheduled: { bg: 'rgba(99,102,241,0.12)', text: 'var(--accent)',  label: 'Scheduled' },
  active:    { bg: 'rgba(22,163,74,0.12)',  text: '#16a34a',        label: 'Active' },
  reverted:  { bg: 'rgba(100,116,139,0.12)',text: 'var(--text3)',   label: 'Reverted' },
  error:     { bg: 'rgba(239,68,68,0.12)',  text: '#ef4444',        label: 'Error' },
}

// ── Section: Theme Selector ──────────────────────────────────────────────────

function ThemeSelector({ selectedId, onSelect }: {
  selectedId: number | null
  onSelect: (theme: ShopifyTheme) => void
}) {
  const [themes, setThemes] = useState<ShopifyTheme[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/fake-price/themes')
      .then(r => r.json())
      .then(d => { setThemes(d.themes ?? []); setLoading(false) })
      .catch(e => { setError(String(e)); setLoading(false) })
  }, [])

  if (loading) return <p className="text-xs" style={{ color: 'var(--text3)' }}>Loading themes…</p>
  if (error)   return <p className="text-xs" style={{ color: '#ef4444' }}>{error}</p>

  return (
    <div className="flex flex-wrap gap-2">
      {themes.map(t => (
        <button
          key={t.id}
          onClick={() => onSelect(t)}
          className="px-3 py-2 rounded-lg text-xs font-medium border transition-all"
          style={selectedId === t.id
            ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' }
            : { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text2)' }
          }
        >
          <span className="font-semibold">{t.name}</span>
          {t.role === 'main' && (
            <span className="ml-1.5 px-1 py-0.5 rounded text-[10px] font-bold"
              style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}>LIVE</span>
          )}
        </button>
      ))}
    </div>
  )
}

// ── Section: Sentinel Checker ────────────────────────────────────────────────

function SentinelChecker({ themeId, onReady }: { themeId: number; onReady?: (ready: boolean) => void }) {
  const [results, setResults] = useState<SentinelResult[]>([])
  const [loading, setLoading] = useState(false)
  const [allReady, setAllReady] = useState(false)

  const check = useCallback(() => {
    setLoading(true)
    fetch(`/api/fake-price/check-sentinels?themeId=${themeId}`)
      .then(r => r.json())
      .then(d => {
        const ready = d.allReady ?? false
        setResults(d.results ?? [])
        setAllReady(ready)
        onReady?.(ready)
        setLoading(false)
      })
      .catch(() => { onReady?.(false); setLoading(false) })
  }, [themeId, onReady])

  useEffect(() => { check() }, [check])

  const fileLabel = (key: string) => key.split('/').pop() ?? key

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold" style={{ color: 'var(--text)' }}>Sentinel markers in theme files</p>
        <button onClick={check} disabled={loading}
          className="text-xs px-2 py-1 rounded border transition-all"
          style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>
          {loading ? 'Checking…' : '↺ Recheck'}
        </button>
      </div>
      <div className="grid gap-1.5">
        {results.map(r => (
          <div key={r.assetKey} className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg"
            style={{ background: r.hasMarkers ? 'rgba(22,163,74,0.08)' : 'rgba(239,68,68,0.08)' }}>
            <span style={{ color: r.hasMarkers ? '#16a34a' : '#ef4444' }}>
              {r.hasMarkers ? '✓' : '✗'}
            </span>
            <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>{fileLabel(r.assetKey)}</span>
            {r.error && <span style={{ color: '#ef4444' }}>{r.error}</span>}
          </div>
        ))}
      </div>
      {allReady && (
        <p className="text-xs font-medium" style={{ color: '#16a34a' }}>
          ✓ All files ready — you can schedule campaigns on this theme.
        </p>
      )}
      {!allReady && results.length > 0 && (
        <div className="rounded-xl p-3 text-xs space-y-1.5" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)' }}>
          <p className="font-semibold" style={{ color: '#ef4444' }}>
            ✗ This theme is missing sentinel comments — cannot schedule campaigns on it.
          </p>
          <p style={{ color: 'var(--text2)' }}>
            Open each failing file in the Shopify theme editor and add these two comment lines around the price override section:
          </p>
          <code className="block px-2 py-1.5 rounded font-mono text-[11px] leading-relaxed" style={{ background: 'var(--surface3)', color: 'var(--text)' }}>
            {'{%- comment -%} SD_FAKE_PRICE_START {%- endcomment -%}'}<br />
            {'  ... your price override code ...'}<br />
            {'{%- comment -%} SD_FAKE_PRICE_END {%- endcomment -%}'}
          </code>
        </div>
      )}
    </div>
  )
}

// ── Section: Product Fetcher + Price Editor ──────────────────────────────────

function ProductEditor({ tag, products, onChange }: {
  tag: string
  products: CampaignProduct[]
  onChange: (p: CampaignProduct[]) => void
}) {
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState('')

  const fetchProducts = useCallback(() => {
    if (!tag.trim()) return
    setFetching(true)
    setError('')
    fetch(`/api/fake-price/products-by-tag?tag=${encodeURIComponent(tag.trim())}`)
      .then(r => r.json())
      .then(d => {
        if (d.error) { setError(d.error); setFetching(false); return }
        const fetched: FetchedProduct[] = d.products ?? []
        // Merge with existing price edits
        const next: CampaignProduct[] = fetched.map(fp => {
          const existing = products.find(p => p.id === fp.id)
          return {
            id: fp.id,
            title: fp.title,
            handle: fp.handle,
            image: fp.image,
            category: fp.category,
            tag: tag.trim(),
            currentPricePaise: fp.currentPricePaise,
            currentComparePaise: fp.currentComparePaise,
            fakePricePaise: existing?.fakePricePaise ?? fp.currentPricePaise,
            fakeMrpPaise: existing?.fakeMrpPaise ?? Math.round(fp.currentPricePaise * 1.15),
          }
        })
        onChange(next)
        setFetching(false)
      })
      .catch(e => { setError(String(e)); setFetching(false) })
  }, [tag, products, onChange])

  const updateProduct = (idx: number, field: 'fakePricePaise' | 'fakeMrpPaise', val: string) => {
    const paise = toPaise(val)
    onChange(products.map((p, i) => i === idx ? { ...p, [field]: paise } : p))
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button
          onClick={fetchProducts}
          disabled={fetching || !tag.trim()}
          className="px-4 py-2 rounded-lg text-sm font-medium transition-all disabled:opacity-50"
          style={{ background: 'var(--accent)', color: '#fff' }}
        >
          {fetching ? 'Fetching…' : `Fetch products with tag "${tag}"`}
        </button>
        {products.length > 0 && (
          <span className="text-xs self-center" style={{ color: 'var(--text3)' }}>
            {products.length} product{products.length !== 1 ? 's' : ''} found
          </span>
        )}
      </div>

      {error && <p className="text-xs" style={{ color: '#ef4444' }}>{error}</p>}

      {products.length > 0 && (
        <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr style={{ background: 'var(--surface2)' }}>
                {['', 'Product', 'Current Price', 'Fake Base ₹', 'Fake MRP ₹', 'Discount'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left text-xs font-semibold" style={{ color: 'var(--text2)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {products.map((p, idx) => {
                const d = discPct(p.fakePricePaise, p.fakeMrpPaise)
                return (
                  <tr key={p.id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td className="px-2 py-2">
                      {p.image
                        ? <img src={p.image} alt="" className="w-10 h-12 object-cover rounded" />
                        : <div className="w-10 h-12 rounded" style={{ background: 'var(--surface3)' }} />
                      }
                    </td>
                    <td className="px-3 py-2">
                      <p className="text-xs font-semibold" style={{ color: 'var(--text)' }}>{p.title}</p>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--text3)' }}>{p.category}</p>
                    </td>
                    <td className="px-3 py-2 text-xs" style={{ color: 'var(--text2)' }}>
                      <span className="font-semibold">{rupees(p.currentPricePaise)}</span>
                      {p.currentComparePaise > 0 && (
                        <span className="ml-1 line-through" style={{ color: 'var(--text3)' }}>
                          {rupees(p.currentComparePaise)}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <input type="number"
                        value={p.fakePricePaise > 0 ? Math.round(p.fakePricePaise / 100) : ''}
                        onChange={e => updateProduct(idx, 'fakePricePaise', e.target.value)}
                        placeholder="699"
                        className="rounded-lg px-2 py-1.5 w-24 text-xs border"
                        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input type="number"
                        value={p.fakeMrpPaise > 0 ? Math.round(p.fakeMrpPaise / 100) : ''}
                        onChange={e => updateProduct(idx, 'fakeMrpPaise', e.target.value)}
                        placeholder="799"
                        className="rounded-lg px-2 py-1.5 w-24 text-xs border"
                        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                      />
                    </td>
                    <td className="px-3 py-2 text-xs font-semibold"
                      style={{ color: d != null && d > 0 ? '#16a34a' : 'var(--text3)' }}>
                      {d != null && d > 0 ? `${d}% off` : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── Revert Modal ─────────────────────────────────────────────────────────────

interface RevertPrice { title: string; fakePricePaise: number; fakeMrpPaise: number }

function RevertModal({ campaign, onConfirm, onCancel, acting }: {
  campaign: FakePriceCampaign
  onConfirm: (prices: RevertPrice[]) => void
  onCancel: () => void
  acting: boolean
}) {
  const [prices, setPrices] = useState<RevertPrice[]>(
    campaign.products.map(p => ({
      title: p.title,
      fakePricePaise: p.currentPricePaise || p.fakePricePaise,
      fakeMrpPaise: p.currentComparePaise || p.fakeMrpPaise,
    }))
  )

  const update = (i: number, field: 'fakePricePaise' | 'fakeMrpPaise', val: string) => {
    setPrices(prev => prev.map((p, idx) => idx === i ? { ...p, [field]: toPaise(val) } : p))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.5)' }}>
      <div className="rounded-2xl border w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
        <div>
          <h3 className="font-semibold text-base" style={{ color: 'var(--text)' }}>Revert: Set Post-Campaign Prices</h3>
          <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>
            These prices will be injected into the theme after reverting the fake prices.
            Pre-filled with the original real prices.
          </p>
        </div>
        <div className="space-y-3">
          {prices.map((p, i) => (
            <div key={p.title} className="rounded-lg p-3 space-y-2"
              style={{ background: 'var(--surface3)', border: '1px solid var(--border)' }}>
              <p className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>{p.title}</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--text3)' }}>Sell Price (₹)</label>
                  <input type="number" defaultValue={Math.round(p.fakePricePaise / 100)}
                    onChange={e => update(i, 'fakePricePaise', e.target.value)}
                    className="w-full text-xs rounded-lg px-2 py-1.5 border"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }} />
                </div>
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--text3)' }}>MRP (₹)</label>
                  <input type="number" defaultValue={Math.round(p.fakeMrpPaise / 100)}
                    onChange={e => update(i, 'fakeMrpPaise', e.target.value)}
                    className="w-full text-xs rounded-lg px-2 py-1.5 border"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }} />
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-2 justify-end pt-2">
          <button onClick={onCancel} disabled={acting}
            className="text-xs px-4 py-2 rounded-lg font-medium disabled:opacity-50"
            style={{ background: 'var(--surface3)', color: 'var(--text2)' }}>
            Cancel
          </button>
          <button onClick={() => onConfirm(prices)} disabled={acting}
            className="text-xs px-4 py-2 rounded-lg font-medium disabled:opacity-50"
            style={{ background: '#b45309', color: '#fff' }}>
            {acting ? 'Reverting…' : 'Confirm Revert'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Section: Campaign List ───────────────────────────────────────────────────

function CampaignList({ refresh }: { refresh: number }) {
  const [campaigns, setCampaigns] = useState<FakePriceCampaign[]>([])
  const [loading, setLoading]     = useState(true)
  const [acting, setActing]       = useState<string | null>(null)
  const [revertTarget, setRevertTarget] = useState<FakePriceCampaign | null>(null)
  const [revertError, setRevertError]   = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    fetch('/api/fake-price/campaigns')
      .then(r => r.json())
      .then(d => { setCampaigns(d.campaigns ?? []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [refresh])

  const applyNow = async (id: string) => {
    setActing(id)
    const res = await fetch('/api/fake-price/apply', { method: 'POST', body: JSON.stringify({ id }), headers: { 'Content-Type': 'application/json' } })
    const json = await res.json()
    if (!res.ok || json.error) setRevertError(json.error ?? 'Apply failed')
    const d = await fetch('/api/fake-price/campaigns').then(r => r.json())
    setCampaigns(d.campaigns ?? [])
    setActing(null)
  }

  const confirmRevert = async (prices: RevertPrice[]) => {
    if (!revertTarget) return
    setActing(revertTarget.id)
    setRevertError(null)
    const res = await fetch('/api/fake-price/revert', {
      method: 'POST',
      body: JSON.stringify({ id: revertTarget.id, revertPrices: prices }),
      headers: { 'Content-Type': 'application/json' },
    })
    const json = await res.json()
    if (!res.ok || json.error) setRevertError(json.error ?? 'Revert failed')
    const d = await fetch('/api/fake-price/campaigns').then(r => r.json())
    setCampaigns(d.campaigns ?? [])
    setActing(null)
    setRevertTarget(null)
  }

  const deleteCampaign = async (id: string) => {
    if (!confirm('Delete this campaign?')) return
    setActing(id)
    await fetch('/api/fake-price/schedule', { method: 'DELETE', body: JSON.stringify({ id }), headers: { 'Content-Type': 'application/json' } })
    setCampaigns(c => c.filter(x => x.id !== id))
    setActing(null)
  }

  if (loading) return <p className="text-xs" style={{ color: 'var(--text3)' }}>Loading campaigns…</p>
  if (campaigns.length === 0) return (
    <p className="text-xs text-center py-6" style={{ color: 'var(--text3)' }}>No campaigns yet.</p>
  )

  return (
    <>
      {revertTarget && (
        <RevertModal
          campaign={revertTarget}
          onConfirm={confirmRevert}
          onCancel={() => setRevertTarget(null)}
          acting={acting === revertTarget.id}
        />
      )}
      {revertError && (
        <p className="text-xs mb-2 p-2 rounded-lg" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>
          {revertError}
        </p>
      )}
      <div className="space-y-3">
        {campaigns.map(c => {
          const s = STATUS_COLORS[c.status] ?? STATUS_COLORS.error
          return (
            <div key={c.id} className="rounded-xl border p-4 space-y-2"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="font-semibold text-sm" style={{ color: 'var(--text)' }}>{c.label}</span>
                    <span className="text-xs font-mono px-1.5 py-0.5 rounded" style={{ background: 'var(--surface3)', color: 'var(--text2)' }}>
                      {c.tag}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full"
                      style={{ background: s.bg, color: s.text }}>{s.label}</span>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text3)' }}>
                    Theme: <span style={{ color: 'var(--text2)' }}>{c.themeName}</span>
                    {' · '}{c.products.length} products
                    {' · '}{fmtDateLocal(c.startAt)} → {fmtDateLocal(c.endAt)}
                  </p>
                  {c.errorMsg && (
                    <p className="text-xs mt-1" style={{ color: '#ef4444' }}>{c.errorMsg}</p>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  {(c.status === 'scheduled' || c.status === 'error') && (
                    <button onClick={() => applyNow(c.id)} disabled={acting === c.id}
                      className="text-xs px-3 py-1.5 rounded-lg font-medium disabled:opacity-50 transition-all"
                      style={{ background: '#16a34a', color: '#fff' }}>
                      {acting === c.id ? '…' : 'Apply Now'}
                    </button>
                  )}
                  {c.status === 'active' && (
                    <button onClick={() => { setRevertError(null); setRevertTarget(c) }} disabled={acting === c.id}
                      className="text-xs px-3 py-1.5 rounded-lg font-medium disabled:opacity-50 transition-all"
                      style={{ background: '#b45309', color: '#fff' }}>
                      {acting === c.id ? '…' : 'Revert Now'}
                    </button>
                  )}
                  {c.status !== 'active' && (
                    <button onClick={() => deleteCampaign(c.id)} disabled={acting === c.id}
                      className="text-xs px-3 py-1.5 rounded-lg font-medium disabled:opacity-50 transition-all"
                      style={{ background: 'var(--surface3)', color: 'var(--text2)' }}>
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function FakePricePage() {
  const [step, setStep] = useState<'theme' | 'tag' | 'products' | 'schedule'>('theme')
  const [selectedTheme, setSelectedTheme]   = useState<ShopifyTheme | null>(null)
  const [sentinelReady, setSentinelReady]   = useState(false)
  const [tag, setTag]                       = useState('')
  const [label, setLabel]                   = useState('')
  const [products, setProducts]             = useState<CampaignProduct[]>([])
  const [startAt, setStartAt]               = useState('')
  const [endAt, setEndAt]                   = useState('')
  const [saving, setSaving]                 = useState(false)
  const [saveError, setSaveError]           = useState('')
  const [refreshList, setRefreshList]       = useState(0)
  const [activeTab, setActiveTab]           = useState<'new' | 'campaigns'>('new')

  const canNext1 = !!selectedTheme && sentinelReady
  const canNext2 = tag.trim().length > 0 && label.trim().length > 0
  const canNext3 = products.length > 0 && products.every(p => p.fakePricePaise > 0 && p.fakeMrpPaise > p.fakePricePaise)
  const canSave  = canNext3 && startAt && endAt

  const save = async () => {
    setSaving(true)
    setSaveError('')
    try {
      const res = await fetch('/api/fake-price/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label, tag, themeId: selectedTheme!.id, themeName: selectedTheme!.name,
          products, startAt, endAt,
        }),
      })
      const d = await res.json()
      if (d.error) { setSaveError(d.error); setSaving(false); return }
      // Reset form
      setTag(''); setLabel(''); setProducts([]); setStartAt(''); setEndAt('')
      setStep('theme')
      setRefreshList(n => n + 1)
      setActiveTab('campaigns')
    } catch (e) {
      setSaveError(String(e))
    }
    setSaving(false)
  }

  const steps = [
    { id: 'theme',    label: '1 · Theme' },
    { id: 'tag',      label: '2 · Tag' },
    { id: 'products', label: '3 · Prices' },
    { id: 'schedule', label: '4 · Schedule' },
  ] as const

  return (
    <main className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <div className="max-w-4xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-6">
          <a href="/dashboard" className="text-xs hover:opacity-70 transition-opacity"
            style={{ color: 'var(--text3)' }}>← Back to uploader</a>
          <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text)' }}>
            Fake Price Scheduler
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text2)' }}>
            Set display-only pre-launch prices on Shopify theme files. Nothing changes in the Shopify product backend.
          </p>
        </div>

        {/* Tab bar */}
        <div className="flex gap-1 rounded-xl p-1 mb-6" style={{ background: 'var(--surface2)', width: 'fit-content' }}>
          {([['new', 'New Campaign'], ['campaigns', 'Campaigns']] as const).map(([id, lbl]) => (
            <button key={id} onClick={() => setActiveTab(id)}
              className="px-5 py-2 rounded-lg text-sm font-semibold transition-all"
              style={activeTab === id
                ? { background: 'var(--surface)', color: 'var(--text)', boxShadow: 'var(--shadow-sm)' }
                : { color: 'var(--text3)' }
              }>{lbl}</button>
          ))}
        </div>

        {activeTab === 'campaigns' ? (
          <div className="rounded-2xl p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <h2 className="text-base font-semibold mb-4" style={{ color: 'var(--text)' }}>All Campaigns</h2>
            <CampaignList refresh={refreshList} />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Step progress */}
            <div className="flex items-center gap-2 mb-2">
              {steps.map((s, i) => {
                const idx = steps.findIndex(x => x.id === step)
                const done = i < idx
                const active = s.id === step
                return (
                  <div key={s.id} className="flex items-center gap-2">
                    <span className="text-xs font-semibold px-3 py-1 rounded-full"
                      style={{
                        background: active ? 'var(--accent)' : done ? 'rgba(22,163,74,0.12)' : 'var(--surface3)',
                        color: active ? '#fff' : done ? '#16a34a' : 'var(--text3)',
                      }}>{s.label}</span>
                    {i < steps.length - 1 && <span style={{ color: 'var(--border2)' }}>›</span>}
                  </div>
                )
              })}
            </div>

            {/* Step 1: Theme */}
            <div className="rounded-2xl p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <h2 className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>1. Select Theme</h2>
              <p className="text-xs mb-4" style={{ color: 'var(--text3)' }}>
                Select which theme to apply the price overrides to. Test on a duplicate theme first.
              </p>
              <ThemeSelector
                selectedId={selectedTheme?.id ?? null}
                onSelect={t => { setSentinelReady(false); setSelectedTheme(t) }}
              />

              {selectedTheme && (
                <div className="mt-4 pt-4" style={{ borderTop: '1px solid var(--border)' }}>
                  <SentinelChecker themeId={selectedTheme.id} onReady={setSentinelReady} />
                </div>
              )}

              {step === 'theme' && canNext1 && (
                <button onClick={() => setStep('tag')}
                  className="mt-4 px-5 py-2 rounded-lg text-sm font-semibold transition-all"
                  style={{ background: 'var(--accent)', color: '#fff' }}>
                  Next →
                </button>
              )}
            </div>

            {/* Step 2: Tag + Label */}
            {step !== 'theme' && (
              <div className="rounded-2xl p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                <h2 className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>2. Tag & Campaign Name</h2>
                <p className="text-xs mb-4" style={{ color: 'var(--text3)' }}>
                  Enter the Shopify product tag to target. All products with this tag will be fetched.
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium" style={{ color: 'var(--text2)' }}>Shopify Tag</label>
                    <input
                      value={tag}
                      onChange={e => setTag(e.target.value.toUpperCase())}
                      placeholder="SUOST"
                      className="rounded-lg px-3 py-2 text-sm font-mono border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)', display: 'block' }}
                    />
                  </div>
                  <div className="space-y-1 flex-1">
                    <label className="text-xs font-medium" style={{ color: 'var(--text2)' }}>Campaign Label</label>
                    <input
                      value={label}
                      onChange={e => setLabel(e.target.value)}
                      placeholder="OST Pre-launch May 2026"
                      className="rounded-lg px-3 py-2 text-sm border w-full"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)', display: 'block' }}
                    />
                  </div>
                </div>
                {step === 'tag' && canNext2 && (
                  <button onClick={() => setStep('products')}
                    className="mt-4 px-5 py-2 rounded-lg text-sm font-semibold"
                    style={{ background: 'var(--accent)', color: '#fff' }}>
                    Next →
                  </button>
                )}
              </div>
            )}

            {/* Step 3: Products + Prices */}
            {(step === 'products' || step === 'schedule') && (
              <div className="rounded-2xl p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                <h2 className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>3. Set Display Prices</h2>
                <p className="text-xs mb-4" style={{ color: 'var(--text3)' }}>
                  Fake Base = what customer sees as selling price. Fake MRP = slashed strikethrough price. Neither changes in Shopify backend.
                </p>
                <ProductEditor tag={tag} products={products} onChange={setProducts} />
                {step === 'products' && canNext3 && (
                  <button onClick={() => setStep('schedule')}
                    className="mt-4 px-5 py-2 rounded-lg text-sm font-semibold"
                    style={{ background: 'var(--accent)', color: '#fff' }}>
                    Next →
                  </button>
                )}
              </div>
            )}

            {/* Step 4: Schedule */}
            {step === 'schedule' && (
              <div className="rounded-2xl p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                <h2 className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>4. Schedule</h2>
                <p className="text-xs mb-4" style={{ color: 'var(--text3)' }}>
                  Set when to apply the fake prices and when to automatically revert back to originals.
                </p>
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium" style={{ color: 'var(--text2)' }}>Start (apply overrides)</label>
                    <input type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)}
                      className="rounded-lg px-3 py-2 text-sm border block"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium" style={{ color: 'var(--text2)' }}>End (auto-revert)</label>
                    <input type="datetime-local" value={endAt} onChange={e => setEndAt(e.target.value)}
                      className="rounded-lg px-3 py-2 text-sm border block"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }} />
                  </div>
                </div>

                {saveError && <p className="mt-3 text-xs" style={{ color: '#ef4444' }}>{saveError}</p>}

                <div className="flex gap-3 mt-5">
                  <button onClick={save} disabled={!canSave || saving}
                    className="px-6 py-2.5 rounded-xl text-sm font-bold transition-all disabled:opacity-50"
                    style={{ background: 'var(--accent)', color: '#fff' }}>
                    {saving ? 'Scheduling…' : 'Schedule Campaign'}
                  </button>
                  <p className="text-xs self-center" style={{ color: 'var(--text3)' }}>
                    Cron runs every minute — applies and reverts automatically.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
