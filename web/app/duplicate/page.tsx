'use client'

import { useState, useCallback, useEffect, useMemo } from 'react'
import { Search, Check, FileText, Wallet, FileSpreadsheet, CheckCircle2, Palette, Tag, Droplet, Bookmark, Rocket, Copy } from 'lucide-react'
import { Tabs } from '@/components/ui/Tabs'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { colorAbbr, extractTagPrefix } from '@/lib/sku-generator'
import { ProductFilter } from '@/components/duplicate/ProductFilter'
import { DuplicatorView } from '@/components/duplicate/DuplicatorView'
import { ColorLaunchView } from '@/components/duplicate/ColorLaunchView'
import type {
  ViewMode,
  FilterRule,
  Product,
  TransformSettings,
  DuplicateBatch,
  ColorRow,
} from '@/components/duplicate/types'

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

const NEW_COLOR_TIPS = [
  { icon: <Palette className={ICON_CLASS} aria-hidden="true" />, text: 'Search products by tag (e.g. SDCP) to find the product family.' },
  { icon: <Check className={ICON_CLASS} aria-hidden="true" />, text: 'Select all products you want to launch new colors for.' },
  { icon: <Tag className={ICON_CLASS} aria-hidden="true" />, text: 'Add one or more colors — each gets its own name, value, and SKU map.' },
  { icon: <Droplet className={ICON_CLASS} aria-hidden="true" />, text: 'Enter RGB value (e.g. rgb(255,182,193)) — updates custom.product_variant_value.' },
  { icon: <Bookmark className={ICON_CLASS} aria-hidden="true" />, text: 'SKU suffix is auto-generated from each color name (e.g. "Blush Pink" → BP).' },
  { icon: <Rocket className={ICON_CLASS} aria-hidden="true" />, text: 'Launch all colors at once — creates N colors × M products duplicates in one run.' },
]

const DUPE_PHASE_LABELS = ['', 'Fetch source', 'Duplicating', 'Update metadata', 'Update prices']
const DUPE_TOTAL_PHASES = 4

const COLOR_PHASE_LABELS = ['', 'Fetch source', 'Duplicate product', 'Set metafields', 'Update SKUs']
const COLOR_TOTAL_PHASES = 4

// ─── Helpers ─────────────────────────────────────────────────────────────────

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

function newColorRow(): ColorRow {
  return { id: genId(), colorName: '', colorValue: '', skuSuffix: '', editedSkus: {} }
}

function fireConfetti() {
  import('canvas-confetti').then(({ default: confetti }) => {
    const end = Date.now() + 900
    ;(function frame() {
      confetti({ particleCount: 4, angle: 60, spread: 55, startVelocity: 45, scalar: 0.75, origin: { x: 0.02, y: 0.9 } })
      confetti({ particleCount: 4, angle: 120, spread: 55, startVelocity: 45, scalar: 0.75, origin: { x: 0.98, y: 0.9 } })
      if (Date.now() < end) requestAnimationFrame(frame)
    })()
  }).catch(() => {})
}

function parseRgbPreview(val: string): string | null {
  const clean = val.trim()
  if (!clean) return null
  if (/^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/i.test(clean)) return clean
  if (/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*[\d.]+\s*\)$/i.test(clean)) return clean
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(clean)) return clean
  return null
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function DuplicatePage() {
  const toast = useToast()
  const [view, setView] = useState<ViewMode>('duplicator')

  // Deep link: /duplicate?mode=color-launch opens the New Color Launch tab.
  // Read on mount (no useSearchParams → no Suspense boundary needed).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mode') === 'color-launch') {
      setView('new-color')
    }
  }, [])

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
  const [showTransform, setShowTransform] = useState(false)
  const [batches, setBatches] = useState<DuplicateBatch[]>([])
  const [loadingBatches, setLoadingBatches] = useState(true)
  const [selectedBatch, setSelectedBatch] = useState<DuplicateBatch | null>(null)
  const [batchContent, setBatchContent] = useState<{ header: string[]; rows: string[][] } | null>(null)
  const [loadingBatchContent, setLoadingBatchContent] = useState(false)

  // ── Tab 2: New Color Launch ──
  const [ncSelected, setNcSelected] = useState<Set<string>>(new Set())
  const [showColorForm, setShowColorForm] = useState(false)
  const [colorRows, setColorRows] = useState<ColorRow[]>([newColorRow()])
  const [collapsedSkuRows, setCollapsedSkuRows] = useState<Set<string>>(new Set())
  const [editingSkuCell, setEditingSkuCell] = useState<{ rowId: string; size: string } | null>(null)
  const [ncDuplicating, setNcDuplicating] = useState(false)
  const [ncError, setNcError] = useState<string | null>(null)
  const [ncResult, setNcResult] = useState<{ success: number; failed: number; errors?: string[] } | null>(null)
  const [ncShowConfirm, setNcShowConfirm] = useState(false)
  const [ncDoneProducts, setNcDoneProducts] = useState(0)
  const [ncTotal, setNcTotal] = useState(0)
  const [ncCurrentProduct, setNcCurrentProduct] = useState('')
  const [ncPhase, setNcPhase] = useState(0)
  const [ncPhaseMsg, setNcPhaseMsg] = useState('')
  const [ncCurrentColor, setNcCurrentColor] = useState('')
  const [ncColorIndex, setNcColorIndex] = useState(0)
  const [ncColorTotal, setNcColorTotal] = useState(0)

  // ── Progress pct ──
  const dupePct = duplicatingTotal
    ? Math.min(100, Math.round(((doneProducts * DUPE_TOTAL_PHASES + currentPhase) / (duplicatingTotal * DUPE_TOTAL_PHASES)) * 100))
    : 0

  const ncPct = ncTotal
    ? Math.min(100, Math.round(((ncDoneProducts * COLOR_TOTAL_PHASES + ncPhase) / (ncTotal * COLOR_TOTAL_PHASES)) * 100))
    : 0

  // ── New Color computed values ──
  const ncSelectedProducts = useMemo(
    () => products.filter(p => ncSelected.has(p.gid)),
    [products, ncSelected]
  )

  const tagPrefix = useMemo(() => {
    for (const p of ncSelectedProducts) {
      const prefix = extractTagPrefix(p.tags.join(', '))
      if (prefix) return prefix
    }
    const tagFilter = filters.find(f => f.field === 'tag')?.value.trim().toUpperCase() || ''
    return tagFilter.replace(/[^A-Z]/g, '') || null
  }, [ncSelectedProducts, filters])

  const allSizes = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const p of ncSelectedProducts) {
      const sizeOpt = p.options.find(o => o.name.toLowerCase() === 'size') ?? p.options[0]
      for (const v of sizeOpt?.values ?? []) {
        if (!seen.has(v)) { seen.add(v); out.push(v) }
      }
    }
    return out
  }, [ncSelectedProducts])

  const getRowBaseSkus = useCallback((row: ColorRow) => {
    if (!tagPrefix || !row.skuSuffix || !allSizes.length) return {} as Record<string, string>
    return Object.fromEntries(allSizes.map(s => [s, `${tagPrefix}${row.skuSuffix}_${s.toUpperCase()}`])) as Record<string, string>
  }, [tagPrefix, allSizes])

  const getRowFinalSkus = useCallback((row: ColorRow) => {
    return { ...getRowBaseSkus(row), ...row.editedSkus }
  }, [getRowBaseSkus])

  // ── Color row helpers ──
  const updateColorRow = (id: string, updates: Partial<ColorRow>) =>
    setColorRows(rows => rows.map(r => r.id === id ? { ...r, ...updates } : r))

  const addColorRow = () => {
    setColorRows(rows => [...rows, newColorRow()])
  }

  const removeColorRow = (id: string) => {
    setColorRows(rows => rows.filter(r => r.id !== id))
    setCollapsedSkuRows(s => { const n = new Set(s); n.delete(id); return n })
  }

  const toggleSkuRow = (id: string) => {
    setCollapsedSkuRows(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  }

  // ── Batches load ──
  useEffect(() => {
    fetch('/api/shopify/duplicate-batches')
      .then(r => r.json())
      .then(data => { if (data.batches) setBatches(data.batches) })
      .catch(() => {})
      .finally(() => setLoadingBatches(false))
  }, [duplicateResult])

  // ── Switch view: reset selections ──
  const switchView = (v: ViewMode) => {
    setView(v)
    setSelected(new Set())
    setNcSelected(new Set())
    setShowTransform(false)
    setShowColorForm(false)
    setError(null)
    setNcError(null)
  }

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
    setNcResult(null)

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
      setNcSelected(new Set())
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
              setSelected(new Set()); setShowTransform(false); fireConfetti()
              toast.show(`Duplicated ${data.success} product(s) as draft${data.failed > 0 ? ` · ${data.failed} failed` : ''}`, { tone: 'success' })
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
  // Tab 2: New Color Launch
  // ─────────────────────────────────────────────────────────────────────────

  const ncToggleSelect = (id: string) => setNcSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const ncToggleSelectAll = () => {
    setNcSelected(ncSelected.size === products.length ? new Set() : new Set(products.map(p => p.gid)))
  }

  const openNcConfirm = () => {
    if (!ncSelected.size) return
    for (const row of colorRows) {
      if (!row.colorName.trim()) { setNcError('All colors require a name'); toast.show('All colors require a name', { tone: 'error' }); return }
      if (!row.colorValue.trim()) { setNcError('All colors require a color value'); toast.show('All colors require a color value', { tone: 'error' }); return }
      if (!row.skuSuffix.trim()) { setNcError('All colors require a SKU suffix'); toast.show('All colors require a SKU suffix', { tone: 'error' }); return }
      if (!Object.keys(getRowFinalSkus(row)).length) { setNcError(`No SKUs for "${row.colorName}" — check tag prefix and sizes`); toast.show(`No SKUs for "${row.colorName}" — check tag prefix and sizes`, { tone: 'error' }); return }
    }
    setNcError(null)
    setNcShowConfirm(true)
  }

  const runNewColor = async () => {
    setNcShowConfirm(false)
    setNcDuplicating(true)
    setNcDoneProducts(0)
    setNcPhase(0)
    setNcPhaseMsg('')
    setNcCurrentProduct('')
    setNcCurrentColor('')
    setNcColorIndex(0)
    setNcError(null)
    setNcResult(null)
    const total = ncSelected.size * colorRows.length
    setNcTotal(total)
    setNcColorTotal(colorRows.length)

    try {
      const res = await fetch('/api/shopify/new-color-launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productIds: Array.from(ncSelected),
          colors: colorRows.map(r => ({
            colorName: r.colorName.trim(),
            colorValue: r.colorValue.trim(),
            skus: getRowFinalSkus(r),
          })),
        }),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Launch failed') }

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
            setNcCurrentProduct(data.productName)
            setNcPhase(data.phase)
            setNcPhaseMsg(data.message)
            setNcCurrentColor(data.colorName || '')
            setNcColorIndex(data.colorIndex || 0)
            if (data.phase === 1) setNcDoneProducts(data.current - 1)
          } else if (ev?.includes('done')) {
            setNcResult({ success: data.success, failed: data.failed, errors: data.errors })
            setNcPhase(COLOR_TOTAL_PHASES)
            setNcDoneProducts(total)
            if (data.success > 0) {
              setNcSelected(new Set()); setShowColorForm(false); fireConfetti()
              toast.show(`Created ${data.success} product(s) as draft${data.failed > 0 ? ` · ${data.failed} failed` : ''}`, { tone: 'success' })
            } else if (data.failed > 0) {
              toast.show(`Launch failed for ${data.failed} product(s)`, { tone: 'error' })
            }
          } else if (ev?.includes('error')) {
            throw new Error(data.error)
          }
        }
      }
    } catch (e) {
      setNcError(e instanceof Error ? e.message : 'Launch failed')
      toast.show(e instanceof Error ? e.message : 'Launch failed', { tone: 'error' })
    } finally {
      setNcDuplicating(false)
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
    <div className="space-y-4 sm:space-y-6 overflow-x-hidden">

      {/* ── Mode tabs ── */}
      <Tabs
        tabs={[
          { id: 'duplicator', label: <span className="inline-flex items-center gap-1.5"><Copy className="w-4 h-4" aria-hidden="true" /> Duplicator</span> },
          { id: 'new-color', label: <span className="inline-flex items-center gap-1.5"><Palette className="w-4 h-4" aria-hidden="true" /> New Color Launch</span> },
        ]}
        active={view}
        onChange={switchView}
      />

      {/* ── Shared filter / search (bento tile) ── */}
      <div className="solid-card p-4 sm:p-5 transition-transform duration-200 hover:-translate-y-0.5">
        <ProductFilter
          filters={filters}
          loading={loading}
          tips={view === 'duplicator' ? DUPLICATE_TIPS : NEW_COLOR_TIPS}
          onUpdateRule={updateRule}
          onAddRule={addRule}
          onRemoveRule={removeRule}
          onSearch={search}
        />
      </div>

      {/* ── Mode views ── */}
      {view === 'duplicator' && (
        <DuplicatorView
          products={products}
          selected={selected}
          error={error}
          duplicateResult={duplicateResult}
          transform={transform}
          showTransform={showTransform}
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
          onToggleShowTransform={() => setShowTransform(s => !s)}
          onTransformChange={updates => setTransform(t => ({ ...t, ...updates }))}
          onConfigureSubmit={openConfirm}
          onOpenBatch={openBatchModal}
        />
      )}

      {view === 'new-color' && (
        <ColorLaunchView
          products={products}
          ncSelected={ncSelected}
          ncError={ncError}
          ncResult={ncResult}
          showColorForm={showColorForm}
          colorRows={colorRows}
          collapsedSkuRows={collapsedSkuRows}
          editingSkuCell={editingSkuCell}
          tagPrefix={tagPrefix}
          allSizes={allSizes}
          ncDuplicating={ncDuplicating}
          ncPct={ncPct}
          ncDoneProducts={ncDoneProducts}
          ncTotal={ncTotal}
          ncCurrentProduct={ncCurrentProduct}
          ncPhaseMsg={ncPhaseMsg}
          ncCurrentColor={ncCurrentColor}
          ncColorIndex={ncColorIndex}
          ncColorTotal={ncColorTotal}
          ncPhase={ncPhase}
          phaseLabels={COLOR_PHASE_LABELS.slice(1)}
          parseRgbPreview={parseRgbPreview}
          getRowFinalSkus={getRowFinalSkus}
          onToggleSelect={ncToggleSelect}
          onToggleSelectAll={ncToggleSelectAll}
          onToggleShowColorForm={() => setShowColorForm(s => !s)}
          onUpdateColorRow={updateColorRow}
          onAddColorRow={addColorRow}
          onRemoveColorRow={removeColorRow}
          onToggleSkuRow={toggleSkuRow}
          onSetEditingSkuCell={setEditingSkuCell}
          onLaunchSubmit={openNcConfirm}
        />
      )}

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
              <span style={{ color: k === 'Sheet tab' ? 'var(--accent-purple)' : 'var(--text-primary)' }}>{v}</span>
            </div>
          ))}
        </div>
        <div className="space-y-1 mb-5">
          {selectedProducts.slice(0, 3).map((p, i) => (
            <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--text-tertiary)' }}>·</span>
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

      {/* ─── New Color confirm modal ─── */}
      <Modal open={ncShowConfirm} onClose={() => setNcShowConfirm(false)} title="Confirm New Color Launch">
        <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
          Creates <strong style={{ color: 'var(--accent-purple)' }}>{colorRows.length * ncSelected.size} duplicate(s)</strong> as DRAFT —{' '}
          <strong>{colorRows.length}</strong> color(s) × <strong>{ncSelected.size}</strong> product(s).
          Each duplicate: swaps color in title, removes media, sets metafields + SKUs + tags.
        </p>

        {/* Color summary */}
        <div className="space-y-2 mb-4">
          {colorRows.map((row, i) => {
            const swatch = parseRgbPreview(row.colorValue)
            const finalSkus = getRowFinalSkus(row)
            return (
              <div key={row.id} className="flex items-center gap-3 p-2.5 rounded-xl" style={{ background: 'var(--bg-surface)' }}>
                <div className="w-8 h-8 rounded-full border-2 flex-shrink-0" style={{ background: swatch ?? 'var(--border-soft)', borderColor: 'var(--border-strong)' }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>#{i + 1}</span>
                    <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{row.colorName}</p>
                  </div>
                  <p className="text-xs font-mono truncate" style={{ color: 'var(--text-tertiary)' }}>{row.colorValue}</p>
                </div>
                <div className="flex flex-wrap gap-1 max-w-[140px] justify-end">
                  {Object.values(finalSkus).slice(0, 3).map((sku, si) => (
                    <span key={si} className="text-[9px] px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--accent-purple-bg)', color: 'var(--accent-purple)' }}>{sku}</span>
                  ))}
                  {Object.keys(finalSkus).length > 3 && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--bg-muted)', color: 'var(--text-tertiary)' }}>+{Object.keys(finalSkus).length - 3}</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Products preview */}
        <div className="space-y-1 mb-5">
          {ncSelectedProducts.slice(0, 3).map((p, i) => (
            <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--text-tertiary)' }}>·</span>
              <span className="flex-1 truncate">{p.title}</span>
              {p.price && <span style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>₹{p.price}</span>}
            </p>
          ))}
          {ncSelected.size > 3 && <p className="text-xs" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>… and {ncSelected.size - 3} more</p>}
        </div>

        <div className="flex justify-end gap-3">
          <Button variant="ghost" size="md" onClick={() => setNcShowConfirm(false)}>Cancel</Button>
          <Button variant="primary" size="md" onClick={runNewColor}>
            Yes, launch {colorRows.length * ncSelected.size}
          </Button>
        </div>
      </Modal>

      {/* ─── Batch content modal ─── */}
      <Modal open={!!selectedBatch} onClose={closeBatchModal} title={selectedBatch?.tabName} width={720}>
        {selectedBatch && (
          <>
            <p className="text-xs mb-4" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
              {selectedBatch.count} products · ₹{selectedBatch.originalPrice} → ₹{selectedBatch.newPrice}
            </p>
            {loadingBatchContent ? (
              <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-tertiary)' }} aria-live="polite">
                <Spinner size={16} label="Loading sheet content" /> Loading sheet content…
              </div>
            ) : batchContent ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2 p-3 rounded-lg text-xs font-semibold" style={{ background: 'var(--accent-purple-bg)', color: 'var(--accent-purple)' }}>
                  <span className="truncate">{batchContent.header[0] || 'Original URL'}</span>
                  <span className="truncate">{batchContent.header[1] || 'New URL'}</span>
                </div>
                {batchContent.rows.map((row, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 p-3 rounded-lg border text-xs" style={{ borderColor: 'var(--border-soft)' }}>
                    <a href={row[0]} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" style={{ color: 'var(--accent-purple)' }}>{row[0]?.replace('https://saadaa.in/products/', '') || '-'}</a>
                    <a href={row[1]} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" style={{ color: 'var(--accent-purple)' }}>{row[1]?.replace('https://saadaa.in/products/', '') || '-'}</a>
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
