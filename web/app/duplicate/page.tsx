'use client'

import { useState, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Search, Check, FileText, Wallet, FileSpreadsheet, CheckCircle2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { celebrateSuccess } from '@/lib/celebration'
import { ProductFilter } from '@/components/duplicate/ProductFilter'
import { PageHero } from '@/components/kit'
import { cdnImg } from '@/lib/cdn'
import { DuplicatorView } from '@/components/duplicate/DuplicatorView'
import { AbArt, AbCopyView } from '@/components/duplicate/AbCopyView'
import type { AbProduct } from '@/lib/ab-copy'
import type { FilterRule, Product, TransformSettings, DuplicateBatch } from '@/components/duplicate/types'

// ─── Constants ──────────────────────────────────────────────────────────────

const ICON_CLASS = 'w-4 h-4'

const DUPLICATE_TIPS = [
  { icon: <Search className={ICON_CLASS} aria-hidden="true" />, text: 'Use filters to search products by tag, title, status, vendor, or product type.' },
  { icon: <Check className={ICON_CLASS} aria-hidden="true" />, text: 'Select products to duplicate, then configure transformation settings.' },
  { icon: <FileText className={ICON_CLASS} aria-hidden="true" />, text: 'Add suffixes to title, product type, tags, or URL to differentiate copies.' },
  { icon: <Wallet className={ICON_CLASS} aria-hidden="true" />, text: 'Set a new price for all duplicated products (optional).' },
  { icon: <FileSpreadsheet className={ICON_CLASS} aria-hidden="true" />, text: 'Duplicates are logged to Google Sheets for tracking.' },
  { icon: <CheckCircle2 className={ICON_CLASS} aria-hidden="true" />, text: 'All duplicated products are created as DRAFT status.' },
]

const DUPE_PHASE_LABELS = ['', 'Fetch source', 'Duplicating', 'Update metadata', 'Update prices']
const DUPE_TOTAL_PHASES = 4

// ─── Helpers ─────────────────────────────────────────────────────────────────

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

/** Hero art: the real source product and a dashed draft copy with the handle it will get. */
function CopyArt({ product, urlSuffix, copies }: { product: Product; urlSuffix: string; copies: number }) {
  const img = cdnImg(product.image, 160)
  const lbl = 'absolute whitespace-nowrap rounded-[8px] border border-[var(--k-line-2)] bg-[var(--k-paper)] px-[7px] py-[2px] font-[family-name:var(--k-mono)] text-[10.5px] text-[var(--k-brown)]'
  return (
    <div role="img" aria-label={`${product.title} as the source, and its draft copy`} className="relative mx-auto h-[232px] w-full max-w-[360px]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img} alt="" className="absolute left-[46%] top-[22px] h-[170px] w-[128px] rounded-[14px] border-2 border-dashed border-[var(--k-sand)] bg-[var(--k-paper)] object-contain opacity-60" />
      <svg viewBox="0 0 360 232" className="absolute inset-0 h-full w-full" fill="none" aria-hidden="true">
        <path className="k-draw" pathLength={1} d="M146 70 C 170 40, 190 40, 206 52" stroke="var(--k-sand)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img} alt="" className="absolute left-[4%] top-[14px] h-[186px] w-[138px] rounded-[14px] border-[3px] border-[var(--k-paper)] bg-[var(--k-paper)] object-contain shadow-[0_18px_30px_-18px_rgba(140,90,43,.6),0_1px_2px_rgba(44,36,32,.08)]" />
      <span className={`${lbl} left-[4%] top-[206px]`}>source · {product.status === 'ACTIVE' ? 'active' : 'draft'}</span>
      <span className={`${lbl} left-[46%] top-[198px]`}>…{urlSuffix || '-copy'} · draft{copies > 1 ? ` ×${copies}` : ''}</span>
    </div>
  )
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function DuplicatePage() {
  const toast = useToast()
  const router = useRouter()
  // Copy type: 'price' (price test copy) or 'ab' (A/B test copy, ?mode=ab).
  const [mode, setMode] = useState<'price' | 'ab'>('price')
  const [abHero, setAbHero] = useState<AbProduct | null>(null)
  // Old deep link: /duplicate?mode=color-launch now lives at /color-launch.
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get('mode')
    if (m === 'color-launch') router.replace('/color-launch')
    else if (m === 'ab') setMode('ab')
  }, [router])
  const pickMode = (m: 'price' | 'ab') => {
    setMode(m)
    window.history.replaceState(null, '', m === 'ab' ? '?mode=ab' : window.location.pathname)
  }

  // ── Shared: filters + search ──
  const [filters, setFilters] = useState<FilterRule[]>([
    { id: genId(), field: 'tag', operator: 'contains_all', value: '' },
  ])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(false)

  // ── Tab 1: Duplicator ──
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [duplicating, setDuplicating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [duplicateResult, setDuplicateResult] = useState<{ success: number; failed: number; sheetTab?: string; errors?: string[] } | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)
  const [doneProducts, setDoneProducts] = useState(0)
  const [duplicatingTotal, setDuplicatingTotal] = useState(0)
  const [currentProductName, setCurrentProductName] = useState('')
  const [currentPhase, setCurrentPhase] = useState(0)
  const [phaseMessage, setPhaseMessage] = useState('')
  const [transform, setTransform] = useState<TransformSettings>({
    titleSuffix: '',
    productTypeSuffix: ' price test',
    tagSuffix: '',
    urlSuffix: '-2',
    newPrice: '',
    sheetTabName: '',
  })
  const [batches, setBatches] = useState<DuplicateBatch[]>([])
  const [loadingBatches, setLoadingBatches] = useState(true)
  const [selectedBatch, setSelectedBatch] = useState<DuplicateBatch | null>(null)
  const [batchContent, setBatchContent] = useState<{ header: string[]; rows: string[][] } | null>(null)
  const [loadingBatchContent, setLoadingBatchContent] = useState(false)

  // ── Progress pct ──
  const dupePct = duplicatingTotal
    ? Math.min(100, Math.round(((doneProducts * DUPE_TOTAL_PHASES + currentPhase) / (duplicatingTotal * DUPE_TOTAL_PHASES)) * 100))
    : 0

  // ── Batches load ──
  useEffect(() => {
    fetch('/api/shopify/duplicate-batches')
      .then(r => r.json())
      .then(data => { if (data.batches) setBatches(data.batches) })
      .catch(() => {})
      .finally(() => setLoadingBatches(false))
  }, [duplicateResult])

  // ─────────────────────────────────────────────────────────────────────────
  // Search
  // ─────────────────────────────────────────────────────────────────────────

  const search = useCallback(async () => {
    const validFilters = filters.filter(f => f.value.trim())
    if (!validFilters.length) {
      toast.show('Add at least one filter with a value', { tone: 'error' })
      return
    }
    setLoading(true)
    setDuplicateResult(null)

    try {
      const res = await fetch('/api/shopify/search-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: validFilters, includePrice: true, includeOptions: true }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Search failed')
      setProducts(data.products)
      setSelected(new Set())
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }, [filters, toast])

  const addRule = () => setFilters(f => [...f, { id: genId(), field: 'tag', operator: 'contains_all', value: '' }])
  const removeRule = (id: string) => { if (filters.length > 1) setFilters(f => f.filter(r => r.id !== id)) }
  const updateRule = (id: string, updates: Partial<FilterRule>) => setFilters(f => f.map(r => r.id === id ? { ...r, ...updates } : r))

  // ─────────────────────────────────────────────────────────────────────────
  // Tab 1: Duplicator
  // ─────────────────────────────────────────────────────────────────────────

  const toggleSelect = (id: string) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleSelectAll = () => {
    setSelected(selected.size === products.length ? new Set() : new Set(products.map(p => p.gid)))
  }

  const selectedProducts = products.filter(p => selected.has(p.gid))
  const heroProduct = selectedProducts[0] ?? products[0]

  const openConfirm = () => {
    if (!selected.size) return
    if (!transform.sheetTabName.trim()) { setError('Sheet tab name is required'); toast.show('Sheet tab name is required', { tone: 'error' }); return }
    setError(null)
    setShowConfirm(true)
  }

  const runDuplicate = async () => {
    setShowConfirm(false)
    setDuplicating(true)
    setDoneProducts(0)
    setCurrentPhase(0)
    setPhaseMessage('')
    setCurrentProductName('')
    setError(null)
    setDuplicateResult(null)
    const total = selected.size
    setDuplicatingTotal(total)
    const firstPrice = selectedProducts[0]?.price || '?'

    try {
      const res = await fetch('/api/shopify/duplicate-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productIds: Array.from(selected),
          transform: {
            titleSuffix: transform.titleSuffix,
            productTypeSuffix: transform.productTypeSuffix,
            tagSuffix: transform.tagSuffix,
            urlSuffix: transform.urlSuffix,
            newPrice: transform.newPrice,
          },
          sheetTabName: transform.sheetTabName,
          originalPrice: firstPrice,
        }),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Duplicate failed') }

      const reader = res.body?.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      while (reader) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const parts = buf.split('\n\n'); buf = parts.pop() ?? ''
        for (const part of parts) {
          const lines = part.split('\n')
          const ev = lines.find(l => l.startsWith('event:'))
          const dl = lines.find(l => l.startsWith('data:'))
          if (!dl) continue
          const data = JSON.parse(dl.slice(5))
          if (ev?.includes('progress')) {
            setCurrentProductName(data.productName)
            setCurrentPhase(data.phase)
            setPhaseMessage(data.message)
            if (data.phase === 1) setDoneProducts(data.current - 1)
          } else if (ev?.includes('done')) {
            setDuplicateResult({ success: data.success, failed: data.failed, sheetTab: data.sheetTab, errors: data.errors })
            setCurrentPhase(DUPE_TOTAL_PHASES)
            setDoneProducts(total)
            if (data.success > 0) {
              setSelected(new Set()); void celebrateSuccess()
              toast.show(`Duplicated ${data.success} product(s) as draft${data.failed > 0 ? `, ${data.failed} failed` : ''}`, { tone: 'success' })
            } else if (data.failed > 0) {
              toast.show(`Duplicate failed for ${data.failed} product(s)`, { tone: 'error' })
            }
          } else if (ev?.includes('error')) {
            throw new Error(data.error)
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Duplicate failed')
      toast.show(e instanceof Error ? e.message : 'Duplicate failed', { tone: 'error' })
    } finally {
      setDuplicating(false)
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Batch modal
  // ─────────────────────────────────────────────────────────────────────────

  const openBatchModal = async (batch: DuplicateBatch) => {
    setSelectedBatch(batch)
    setBatchContent(null)
    setLoadingBatchContent(true)
    try {
      const res = await fetch(`/api/shopify/duplicate-batch-content?tab=${encodeURIComponent(batch.tabName)}`)
      const data = await res.json()
      if (res.ok) setBatchContent({ header: data.header, rows: data.rows })
    } catch { /* */ } finally { setLoadingBatchContent(false) }
  }
  const closeBatchModal = () => { setSelectedBatch(null); setBatchContent(null) }

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <PageHero
        glyph="copy"
        kicker="Create · Duplicate"
        title="Duplicate products"
        text={mode === 'ab'
          ? 'A/B test copy makes a hidden twin of a live product on another PDP template. Shoppers only reach it through its own link, so ads can split traffic between the two pages.'
          : 'Find a family, tick the products, and clone them as drafts with a new suffix, tag and price. Every batch writes its old → new URLs to its own sheet tab.'}
        actions={
          <div className="k-seg" role="tablist" aria-label="Copy type">
            {([['price', 'Price test copy'], ['ab', 'A/B test copy']] as const).map(([m, label]) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => pickMode(m)}>{label}</button>
            ))}
          </div>
        }
        art={mode === 'ab'
          ? (abHero?.image ? <AbArt image={abHero.image} title={abHero.title} /> : undefined)
          : (heroProduct?.image ? <CopyArt product={heroProduct} urlSuffix={transform.urlSuffix} copies={Math.max(1, selected.size)} /> : undefined)}
      />

      {/* Both modes stay mounted so switching keeps each one's search and selection. */}
      <div hidden={mode !== 'ab'} className="space-y-6">
        <AbCopyView onHero={setAbHero} />
      </div>

      <div hidden={mode !== 'price'} className="space-y-6">
      <ProductFilter
          filters={filters}
          loading={loading}
          tips={DUPLICATE_TIPS}
          onUpdateRule={updateRule}
          onAddRule={addRule}
          onRemoveRule={removeRule}
          onSearch={search}
        />

      <DuplicatorView
          products={products}
          selected={selected}
          error={error}
          duplicateResult={duplicateResult}
          transform={transform}
          duplicating={duplicating}
          dupePct={dupePct}
          currentProductName={currentProductName}
          phaseMessage={phaseMessage}
          doneProducts={doneProducts}
          duplicatingTotal={duplicatingTotal}
          currentPhase={currentPhase}
          phaseLabels={DUPE_PHASE_LABELS.slice(1)}
          batches={batches}
          loadingBatches={loadingBatches}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAll}
          onClearSelection={() => setSelected(new Set())}
          onTransformChange={updates => setTransform(t => ({ ...t, ...updates }))}
          onConfigureSubmit={openConfirm}
          onOpenBatch={openBatchModal}
        />
      </div>

      {/* ─── Duplicator confirm modal ─── */}
      <Modal open={showConfirm} onClose={() => setShowConfirm(false)} title="Confirm Duplicate">
        <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
          Creates <strong style={{ color: 'var(--text-primary)' }}>{selected.size} product(s)</strong> as <strong style={{ color: 'var(--text-primary)' }}>DRAFT</strong> in Shopify.
        </p>
        <div className="p-3 rounded-xl text-xs space-y-1.5 mb-4" style={{ background: 'var(--bg-surface)' }}>
          {[
            ['Type suffix', transform.productTypeSuffix || '(none)'],
            ['Add tag', transform.tagSuffix || '(none)'],
            ['URL suffix', transform.urlSuffix],
            ['New price', transform.newPrice ? `₹${transform.newPrice}` : '(keep original)'],
            ['Compare-at', 'base price × 2'],
            ...(transform.tagSuffix ? [['product_variants', `all products tagged "${transform.tagSuffix}"`]] : []),
            ['Sheet tab', transform.sheetTabName],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <span style={{ color: 'var(--text-tertiary)' }}>{k}:</span>
              <span style={{ color: k === 'Sheet tab' ? 'var(--text-link)' : 'var(--text-primary)' }}>{v}</span>
            </div>
          ))}
        </div>
        <div className="space-y-1 mb-5">
          {selectedProducts.slice(0, 3).map((p, i) => (
            <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span className="sr-only">Product:</span>
              <span className="flex-1 truncate">{p.title}</span>
              {p.price && <span style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>₹{p.price}</span>}
            </p>
          ))}
          {selected.size > 3 && <p className="text-xs" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>… and {selected.size - 3} more</p>}
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" size="md" onClick={() => setShowConfirm(false)}>Cancel</Button>
          <Button variant="primary" size="md" onClick={runDuplicate}>Yes, duplicate now</Button>
        </div>
      </Modal>

      {/* ─── Batch content modal ─── */}
      <Modal open={!!selectedBatch} onClose={closeBatchModal} title={selectedBatch?.tabName} width={720}>
        {selectedBatch && (
          <>
            <p className="text-xs mb-4" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
              {selectedBatch.count} products, ₹{selectedBatch.originalPrice} to ₹{selectedBatch.newPrice}
            </p>
            {loadingBatchContent ? (
              <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-tertiary)' }} aria-live="polite">
                <Spinner size={16} label="Loading sheet content" /> Loading sheet content…
              </div>
            ) : batchContent ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2 p-3 rounded-lg text-xs font-semibold" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>
                  <span className="truncate">{batchContent.header[0] || 'Original URL'}</span>
                  <span className="truncate">{batchContent.header[1] || 'New URL'}</span>
                </div>
                {batchContent.rows.map((row, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 p-3 rounded-lg border text-xs" style={{ borderColor: 'var(--border-soft)' }}>
                    <a href={row[0]} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" style={{ color: 'var(--text-link)' }}>{row[0]?.replace('https://saadaa.in/products/', '') || 'Not set'}</a>
                    <a href={row[1]} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" style={{ color: 'var(--text-link)' }}>{row[1]?.replace('https://saadaa.in/products/', '') || 'Not set'}</a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>No content found</p>
            )}
          </>
        )}
      </Modal>
    </div>
  )
}
