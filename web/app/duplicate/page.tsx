'use client'

import { useState, useCallback, useEffect, useMemo } from 'react'
import Card from '@/components/ui/Card'
import HelpTips from '@/components/ui/HelpTips'
import { motion, AnimatePresence } from 'framer-motion'
import { colorAbbr, extractTagPrefix } from '@/lib/sku-generator'

// ─── Constants ──────────────────────────────────────────────────────────────

const DUPLICATE_TIPS = [
  { icon: '🔍', text: 'Use filters to search products by tag, title, status, vendor, or product type.' },
  { icon: '✓', text: 'Select products to duplicate, then configure transformation settings.' },
  { icon: '📝', text: 'Add suffixes to title, product type, tags, or URL to differentiate copies.' },
  { icon: '💰', text: 'Set a new price for all duplicated products (optional).' },
  { icon: '📊', text: 'Duplicates are logged to Google Sheets for tracking.' },
  { icon: '✅', text: 'All duplicated products are created as DRAFT status.' },
]

const NEW_COLOR_TIPS = [
  { icon: '🎨', text: 'Search products by tag (e.g. SDCP) to find the product family.' },
  { icon: '✓', text: 'Select all products you want to launch new colors for.' },
  { icon: '🏷️', text: 'Add one or more colors — each gets its own name, value, and SKU map.' },
  { icon: '🔵', text: 'Enter RGB value (e.g. rgb(255,182,193)) — updates custom.product_variant_value.' },
  { icon: '🔖', text: 'SKU suffix is auto-generated from each color name (e.g. "Blush Pink" → BP).' },
  { icon: '🚀', text: 'Launch all colors at once — creates N colors × M products duplicates in one run.' },
]

const DUPE_PHASE_LABELS = ['', 'Fetch source', 'Duplicating', 'Update metadata', 'Update prices']
const DUPE_TOTAL_PHASES = 4

const COLOR_PHASE_LABELS = ['', 'Fetch source', 'Duplicate product', 'Set metafields', 'Update SKUs']
const COLOR_TOTAL_PHASES = 4

type ViewMode = 'duplicator' | 'new-color'
type FilterField = 'tag' | 'title' | 'status' | 'vendor' | 'product_type'
type FilterOperator = 'contains_all' | 'contains_any' | 'equals' | 'not_contains'

// ─── Interfaces ─────────────────────────────────────────────────────────────

interface FilterRule {
  id: string
  field: FilterField
  operator: FilterOperator
  value: string
}

interface Product {
  id: string
  gid: string
  title: string
  status: string
  vendor: string
  productType: string
  tags: string[]
  image: string | null
  variantCount: number
  handle: string
  price: string
  options: { name: string; values: string[] }[]
}

interface TransformSettings {
  titleSuffix: string
  productTypeSuffix: string
  tagSuffix: string
  urlSuffix: string
  newPrice: string
  sheetTabName: string
}

interface DuplicateBatch {
  tabName: string
  timestamp: string
  count: number
  originalPrice: string
  newPrice: string
}

interface ColorRow {
  id: string
  colorName: string
  colorValue: string
  skuSuffix: string
  editedSkus: Record<string, string>
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const FIELDS: { value: FilterField; label: string }[] = [
  { value: 'tag', label: 'Tag' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'product_type', label: 'Product Type' },
]

const OPERATORS: { value: FilterOperator; label: string }[] = [
  { value: 'contains_all', label: 'contains all of' },
  { value: 'contains_any', label: 'contains any of' },
  { value: 'equals', label: 'equals' },
  { value: 'not_contains', label: 'does not contain' },
]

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
  const [view, setView] = useState<ViewMode>('duplicator')

  // ── Shared: filters + search ──
  const [filters, setFilters] = useState<FilterRule[]>([
    { id: genId(), field: 'tag', operator: 'contains_all', value: '' },
  ])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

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
      setSearchError('Add at least one filter with a value')
      return
    }
    setLoading(true)
    setSearchError(null)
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
      setSearchError(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setLoading(false)
    }
  }, [filters])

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
    if (!transform.sheetTabName.trim()) { setError('Sheet tab name is required'); return }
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
            if (data.success > 0) { setSelected(new Set()); setShowTransform(false); fireConfetti() }
          } else if (ev?.includes('error')) {
            throw new Error(data.error)
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Duplicate failed')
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
      if (!row.colorName.trim()) { setNcError('All colors require a name'); return }
      if (!row.colorValue.trim()) { setNcError('All colors require a color value'); return }
      if (!row.skuSuffix.trim()) { setNcError('All colors require a SKU suffix'); return }
      if (!Object.keys(getRowFinalSkus(row)).length) { setNcError(`No SKUs for "${row.colorName}" — check tag prefix and sizes`); return }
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
            if (data.success > 0) { setNcSelected(new Set()); setShowColorForm(false); fireConfetti() }
          } else if (ev?.includes('error')) {
            throw new Error(data.error)
          }
        }
      }
    } catch (e) {
      setNcError(e instanceof Error ? e.message : 'Launch failed')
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
  // Shared product grid
  // ─────────────────────────────────────────────────────────────────────────

  const activeSelected = view === 'duplicator' ? selected : ncSelected
  const activeToggle = view === 'duplicator' ? toggleSelect : ncToggleSelect
  const activeToggleAll = view === 'duplicator' ? toggleSelectAll : ncToggleSelectAll

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4 sm:space-y-6 overflow-x-hidden">

      {/* ── Tab Toggle ── */}
      <div
        className="flex gap-1 p-1 rounded-xl w-full sm:w-auto sm:inline-flex"
        style={{ background: 'var(--bg-muted)', border: '1px solid var(--border)' }}
      >
        {(['duplicator', 'new-color'] as ViewMode[]).map(v => (
          <button
            key={v}
            onClick={() => switchView(v)}
            className="flex-1 sm:flex-none px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition"
            style={{
              background: view === v ? 'var(--surface)' : 'transparent',
              color: view === v ? 'var(--text)' : 'var(--text3)',
              boxShadow: view === v ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            {v === 'duplicator' ? '⧉ Duplicator' : '🎨 New Color Launch'}
          </button>
        ))}
      </div>

      {/* ── Search Card ── */}
      <Card
        icon="🔍"
        title="Multi-Filter"
        subtitle="Search by tag, title, status"
      >
        <div className="mb-3 sm:mb-4">
          <HelpTips
            tips={view === 'duplicator' ? DUPLICATE_TIPS : NEW_COLOR_TIPS}
            label="How does this work?"
          />
        </div>
        <div className="space-y-3 sm:space-y-4">
          <div className="space-y-2 sm:space-y-3">
            {filters.map(rule => (
              <div key={rule.id} className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
                <div className="flex gap-1.5 sm:gap-2">
                  <select
                    value={rule.field}
                    onChange={e => updateRule(rule.id, { field: e.target.value as FilterField })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {FIELDS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                  <select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as FilterOperator })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {OPERATORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  {filters.length > 1 && (
                    <button onClick={() => removeRule(rule.id)} className="sm:hidden p-2 rounded-lg hover:opacity-80 transition" style={{ color: 'var(--error)', background: 'rgba(239,68,68,0.1)' }}>✕</button>
                  )}
                </div>
                <div className="flex gap-1.5 sm:gap-2 flex-1">
                  <input
                    type="text"
                    value={rule.value}
                    onChange={e => updateRule(rule.id, { value: e.target.value })}
                    placeholder="Keywords..."
                    className="flex-1 px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    onKeyDown={e => { if (e.key === 'Enter') search() }}
                  />
                  {filters.length > 1 && (
                    <button onClick={() => removeRule(rule.id)} className="hidden sm:flex p-2.5 rounded-lg hover:opacity-80 transition items-center justify-center" style={{ color: 'var(--error)' }}>✕</button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3">
            <button onClick={addRule} className="text-xs sm:text-sm font-medium text-center sm:text-left" style={{ color: 'var(--accent)' }}>
              + Add Rule
            </button>
            <button
              onClick={search}
              disabled={loading}
              className="w-full sm:w-auto px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition"
              style={{ background: 'var(--accent)', color: '#fff', opacity: loading ? 0.6 : 1 }}
            >
              {loading ? 'Searching...' : 'Search'}
            </button>
          </div>
        </div>
      </Card>

      {/* ── Search error ── */}
      {searchError && (
        <div className="px-4 py-3 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>
          {searchError}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: DUPLICATOR                                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {view === 'duplicator' && (
        <>
          {error && (
            <div className="px-4 py-3 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>
              {error}
            </div>
          )}

          {duplicateResult && (
            <div className="space-y-2">
              <div className="px-4 py-3 rounded-lg text-sm" style={{ background: 'rgba(34,197,94,0.1)', color: 'var(--success)' }}>
                Duplicated {duplicateResult.success} product(s) as draft.
                {duplicateResult.failed > 0 && ` ${duplicateResult.failed} failed.`}
                {duplicateResult.sheetTab && ` Logged to sheet tab: ${duplicateResult.sheetTab}`}
              </div>
              {duplicateResult.errors && duplicateResult.errors.length > 0 && (
                <div className="px-4 py-3 rounded-lg text-sm space-y-1" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>
                  <p className="font-medium">Errors:</p>
                  <ul className="list-disc list-inside text-xs">
                    {duplicateResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {products.length > 0 && (
            <Card icon="📦" title="Results" subtitle={`${products.length} product(s) found`}>
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    <input type="checkbox" checked={selected.size === products.length && products.length > 0} onChange={toggleSelectAll} className="w-4 h-4 rounded" />
                    <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                      {products.length} product(s){selected.size > 0 && ` · ${selected.size} selected`}
                    </span>
                  </div>
                  <button
                    onClick={() => setShowTransform(s => !s)}
                    disabled={!selected.size}
                    className="px-4 py-2 rounded-lg text-sm font-semibold transition"
                    style={{ background: selected.size ? 'var(--accent)' : 'var(--border)', color: selected.size ? '#fff' : 'var(--text3)' }}
                  >
                    {showTransform ? 'Hide Settings' : `Configure Duplicate (${selected.size})`}
                  </button>
                </div>

                {showTransform && selected.size > 0 && (
                  <div className="p-3 sm:p-4 rounded-lg sm:rounded-xl border space-y-3 sm:space-y-4" style={{ background: 'var(--bg)', borderColor: 'var(--border)' }}>
                    <div>
                      <h3 className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--text)' }}>Transform Settings</h3>
                      <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text3)' }}>Applies to DUPLICATE only</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:gap-4">
                      {[
                        { label: 'Type Suffix', key: 'productTypeSuffix', placeholder: 'price test' },
                        { label: 'Add Tag', key: 'tagSuffix', placeholder: 'price-test' },
                        { label: 'URL Suffix', key: 'urlSuffix', placeholder: '-2' },
                        { label: 'New Price', key: 'newPrice', placeholder: '999' },
                      ].map(({ label, key, placeholder }) => (
                        <div key={key}>
                          <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text2)' }}>{label}</label>
                          <input
                            type="text"
                            value={transform[key as keyof TransformSettings]}
                            onChange={e => setTransform(t => ({ ...t, [key]: e.target.value }))}
                            placeholder={placeholder}
                            className="w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm"
                            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                          />
                        </div>
                      ))}
                      <div className="col-span-2">
                        <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text2)' }}>Sheet Tab Name *</label>
                        <input
                          type="text"
                          value={transform.sheetTabName}
                          onChange={e => setTransform(t => ({ ...t, sheetTabName: e.target.value }))}
                          placeholder="e.g. SDRST"
                          className="w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm"
                          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end pt-1 sm:pt-2">
                      <button
                        onClick={openConfirm}
                        disabled={duplicating || !transform.sheetTabName.trim()}
                        className="w-full sm:w-auto px-4 sm:px-6 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition"
                        style={{
                          background: transform.sheetTabName.trim() ? 'var(--accent)' : 'var(--border)',
                          color: transform.sheetTabName.trim() ? '#fff' : 'var(--text3)',
                          opacity: duplicating ? 0.6 : 1,
                        }}
                      >
                        {duplicating ? 'Duplicating…' : `Duplicate ${selected.size}`}
                      </button>
                    </div>

                    <AnimatePresence>
                      {duplicating && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                          className="rounded-xl border p-4 space-y-3"
                          style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-primary)' }}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{currentProductName || 'Starting…'}</p>
                              <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{phaseMessage || 'Preparing…'} · Product {doneProducts + 1} of {duplicatingTotal}</p>
                            </div>
                            <p className="text-lg font-bold tabular-nums" style={{ color: 'var(--accent-yellow)' }}>{dupePct}%</p>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-mid)' }}>
                            <motion.div
                              initial={{ width: 0 }} animate={{ width: `${dupePct}%` }} transition={{ duration: 0.3 }}
                              className="h-full rounded-full"
                              style={{ background: 'linear-gradient(90deg, var(--accent-yellow), var(--accent-sand))' }}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            {DUPE_PHASE_LABELS.slice(1).map((label, i) => {
                              const pn = i + 1; const active = pn === currentPhase; const done = pn < currentPhase
                              return (
                                <div key={pn} className="flex items-center gap-1.5 flex-1 min-w-0">
                                  <motion.div animate={{ scale: active ? 1.2 : 1 }} className="w-2 h-2 rounded-full flex-shrink-0 transition-colors duration-300" style={{ background: active ? 'var(--accent-yellow)' : done ? 'var(--success-alt)' : 'var(--border-mid)', boxShadow: active ? '0 0 6px rgba(240,198,30,0.6)' : 'none' }} />
                                  <span className="text-xs truncate" style={{ color: active ? 'var(--text-secondary)' : 'var(--text-tertiary)' }}>{label}</span>
                                </div>
                              )
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                <ProductGrid products={products} activeSelected={activeSelected} onToggle={activeToggle} />
              </div>
            </Card>
          )}

          {/* Batches */}
          <Card icon="📋" title="Duplicate Batches" subtitle="Click to view sheet content">
            {loadingBatches ? (
              <p className="text-sm" style={{ color: 'var(--text3)' }}>Loading...</p>
            ) : batches.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--text3)' }}>No duplicate batches yet</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
                {batches.map((b, i) => (
                  <div key={i} onClick={() => openBatchModal(b)} className="p-2 sm:p-3 rounded-lg border cursor-pointer transition hover:shadow-md" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-sm sm:text-base">📄</span>
                      <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{b.tabName}</p>
                    </div>
                    <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text3)' }}>{b.count} products</p>
                    <p className="text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--accent)' }}>₹{b.originalPrice} → ₹{b.newPrice}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: NEW COLOR LAUNCH                                            */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {view === 'new-color' && (
        <>
          {ncError && (
            <div className="px-4 py-3 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>
              {ncError}
            </div>
          )}

          {ncResult && (
            <div className="space-y-2">
              <div className="px-4 py-3 rounded-lg text-sm" style={{ background: 'rgba(34,197,94,0.1)', color: 'var(--success)' }}>
                Created {ncResult.success} product(s) as draft.
                {ncResult.failed > 0 && ` ${ncResult.failed} failed.`}
              </div>
              {ncResult.errors && ncResult.errors.length > 0 && (
                <div className="px-4 py-3 rounded-lg text-sm space-y-1" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>
                  <p className="font-medium">Errors:</p>
                  <ul className="list-disc list-inside text-xs">
                    {ncResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {products.length > 0 && (
            <Card icon="🎨" title="New Color Launch" subtitle={`${products.length} product(s) found`}>
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    <input type="checkbox" checked={ncSelected.size === products.length && products.length > 0} onChange={ncToggleSelectAll} className="w-4 h-4 rounded" />
                    <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                      {products.length} product(s){ncSelected.size > 0 && ` · ${ncSelected.size} selected`}
                    </span>
                  </div>
                  <button
                    onClick={() => setShowColorForm(s => !s)}
                    disabled={!ncSelected.size}
                    className="px-4 py-2 rounded-lg text-sm font-semibold transition"
                    style={{ background: ncSelected.size ? 'var(--accent)' : 'var(--border)', color: ncSelected.size ? '#fff' : 'var(--text3)' }}
                  >
                    {showColorForm ? 'Hide Colors' : `Add Colors (${ncSelected.size} products)`}
                  </button>
                </div>

                {/* ── Color Form ── */}
                {showColorForm && ncSelected.size > 0 && (
                  <div className="p-3 sm:p-4 rounded-xl border space-y-3" style={{ background: 'var(--bg)', borderColor: 'var(--border)' }}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--text)' }}>Color List</h3>
                        <p className="text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--text3)' }}>
                          {colorRows.length} color(s) × {ncSelected.size} product(s) = <strong style={{ color: 'var(--accent)' }}>{colorRows.length * ncSelected.size} duplicates</strong>
                          {tagPrefix && <span> · prefix: <span className="font-mono" style={{ color: 'var(--accent)' }}>{tagPrefix}</span></span>}
                        </p>
                      </div>
                    </div>

                    {/* Color rows */}
                    <div className="space-y-2">
                      {colorRows.map((row, rowIdx) => {
                        const swatch = parseRgbPreview(row.colorValue)
                        const finalSkus = getRowFinalSkus(row)
                        const isExpanded = !collapsedSkuRows.has(row.id)
                        const skuCount = Object.keys(finalSkus).length

                        return (
                          <div
                            key={row.id}
                            className="rounded-lg border overflow-hidden"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                          >
                            {/* Row header */}
                            <div className="flex items-center gap-2 px-3 py-2">
                              <span className="text-[10px] font-bold w-5 text-center flex-shrink-0" style={{ color: 'var(--text3)' }}>
                                {rowIdx + 1}
                              </span>

                              {/* Swatch */}
                              <div
                                className="w-6 h-6 rounded-full border flex-shrink-0 transition-all duration-200"
                                style={{
                                  background: swatch ?? 'transparent',
                                  borderColor: swatch ? 'var(--border-strong)' : 'var(--border)',
                                  backgroundImage: swatch ? 'none' : 'repeating-linear-gradient(45deg, var(--border) 0, var(--border) 2px, transparent 2px, transparent 6px)',
                                }}
                              />

                              {/* Color name */}
                              <input
                                type="text"
                                value={row.colorName}
                                onChange={e => {
                                  const name = e.target.value
                                  updateColorRow(row.id, {
                                    colorName: name,
                                    skuSuffix: name.trim() ? colorAbbr(name) : row.skuSuffix,
                                    editedSkus: name.trim() !== row.colorName.trim() ? {} : row.editedSkus,
                                  })
                                }}
                                placeholder="Color name…"
                                className="flex-1 min-w-0 px-2 py-1 rounded-md border text-xs"
                                style={{ background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
                              />

                              {/* RGB value */}
                              <input
                                type="text"
                                value={row.colorValue}
                                onChange={e => updateColorRow(row.id, { colorValue: e.target.value })}
                                placeholder="rgb(R,G,B)"
                                className="w-28 sm:w-36 px-2 py-1 rounded-md border text-xs font-mono"
                                style={{ background: 'var(--bg)', borderColor: swatch ? 'var(--border)' : row.colorValue ? 'var(--warning-mid)' : 'var(--border)', color: 'var(--text)' }}
                              />

                              {/* SKU suffix */}
                              <input
                                type="text"
                                value={row.skuSuffix}
                                onChange={e => updateColorRow(row.id, {
                                  skuSuffix: e.target.value.toUpperCase().replace(/[^A-Z]/g, ''),
                                  editedSkus: {},
                                })}
                                placeholder="BP"
                                maxLength={6}
                                className="w-12 px-2 py-1 rounded-md border text-xs font-mono uppercase text-center"
                                style={{ background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
                              />

                              {/* SKU toggle */}
                              {skuCount > 0 && (
                                <button
                                  onClick={() => toggleSkuRow(row.id)}
                                  className="text-[10px] px-2 py-1 rounded-md flex-shrink-0 transition font-medium"
                                  style={{ background: isExpanded ? 'var(--accent-soft)' : 'var(--bg-muted)', color: isExpanded ? 'var(--accent)' : 'var(--text3)' }}
                                >
                                  {isExpanded ? '▲ SKUs' : `▼ ${skuCount}`}
                                </button>
                              )}

                              {/* Remove */}
                              {colorRows.length > 1 && (
                                <button
                                  onClick={() => removeColorRow(row.id)}
                                  className="p-1 rounded-md flex-shrink-0 hover:opacity-80 transition"
                                  style={{ color: 'var(--error)', background: 'rgba(239,68,68,0.1)' }}
                                >
                                  <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3">
                                    <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"/>
                                  </svg>
                                </button>
                              )}
                            </div>

                            {/* SKU table (expanded) */}
                            {isExpanded && skuCount > 0 && (
                              <div className="px-3 pb-3 pt-1 border-t" style={{ borderColor: 'var(--border)' }}>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                  {allSizes.map(size => {
                                    const sku = finalSkus[size] ?? ''
                                    const isEditing = editingSkuCell?.rowId === row.id && editingSkuCell?.size === size
                                    return (
                                      <div
                                        key={size}
                                        className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border"
                                        style={{
                                          borderColor: isEditing ? 'var(--accent)' : 'var(--border)',
                                          background: isEditing ? 'var(--accent-soft)' : 'var(--bg)',
                                        }}
                                      >
                                        <span className="text-[10px] font-bold w-6 text-center flex-shrink-0" style={{ color: 'var(--text3)' }}>{size}</span>
                                        {isEditing ? (
                                          <input
                                            autoFocus
                                            type="text"
                                            value={row.editedSkus[size] ?? sku}
                                            onChange={e => updateColorRow(row.id, { editedSkus: { ...row.editedSkus, [size]: e.target.value.toUpperCase() } })}
                                            onBlur={() => setEditingSkuCell(null)}
                                            onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') setEditingSkuCell(null) }}
                                            className="flex-1 min-w-0 text-[10px] font-mono bg-transparent outline-none"
                                            style={{ color: 'var(--text)' }}
                                          />
                                        ) : (
                                          <button
                                            onClick={() => setEditingSkuCell({ rowId: row.id, size })}
                                            className="flex-1 min-w-0 text-left text-[10px] font-mono truncate hover:opacity-70 transition"
                                            style={{ color: sku ? 'var(--text)' : 'var(--text3)' }}
                                          >
                                            {sku || '—'}
                                          </button>
                                        )}
                                        <button
                                          onClick={() => setEditingSkuCell({ rowId: row.id, size })}
                                          className="flex-shrink-0 opacity-40 hover:opacity-100 transition"
                                          style={{ color: 'var(--text3)' }}
                                        >
                                          <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3">
                                            <path d="M11.013 1.427a1.75 1.75 0 0 1 2.474 0l1.086 1.086a1.75 1.75 0 0 1 0 2.474l-8.61 8.61c-.21.21-.47.364-.756.445l-3.251.93a.75.75 0 0 1-.927-.928l.929-3.25c.081-.286.235-.547.445-.758l8.61-8.61Zm1.414 1.06a.25.25 0 0 0-.354 0L10.811 3.75l1.439 1.44 1.263-1.263a.25.25 0 0 0 0-.354l-1.086-1.086ZM11.189 6.25 9.75 4.81 3.44 11.12a.558.558 0 0 0-.107.181l-.652 2.281 2.28-.651a.558.558 0 0 0 .182-.107L11.19 6.25Z"/>
                                          </svg>
                                        </button>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {/* Add color button */}
                    <button
                      onClick={addColorRow}
                      className="w-full py-2 rounded-lg border-dashed border text-xs font-medium transition hover:opacity-80"
                      style={{ borderColor: 'var(--accent)', color: 'var(--accent)', background: 'transparent' }}
                    >
                      + Add Another Color
                    </button>

                    {/* Launch button */}
                    <div className="flex justify-end pt-1">
                      <button
                        onClick={openNcConfirm}
                        disabled={ncDuplicating}
                        className="w-full sm:w-auto px-4 sm:px-6 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition"
                        style={{
                          background: 'var(--accent)',
                          color: '#fff',
                          opacity: ncDuplicating ? 0.6 : 1,
                        }}
                      >
                        {ncDuplicating
                          ? `Launching… (${ncDoneProducts}/${ncTotal})`
                          : `Launch ${colorRows.length} color(s) × ${ncSelected.size} product(s)`}
                      </button>
                    </div>

                    {/* Progress bar */}
                    <AnimatePresence>
                      {ncDuplicating && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                          className="rounded-xl border p-4 space-y-3"
                          style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-primary)' }}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{ncCurrentProduct || 'Starting…'}</p>
                                {ncCurrentColor && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded font-medium" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                                    {ncCurrentColor}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                                {ncPhaseMsg || 'Preparing…'}
                                {ncColorTotal > 1 && ` · Color ${ncColorIndex}/${ncColorTotal}`}
                                {` · ${ncDoneProducts + 1}/${ncTotal}`}
                              </p>
                            </div>
                            <p className="text-lg font-bold tabular-nums" style={{ color: 'var(--accent-yellow)' }}>{ncPct}%</p>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-mid)' }}>
                            <motion.div
                              initial={{ width: 0 }} animate={{ width: `${ncPct}%` }} transition={{ duration: 0.3 }}
                              className="h-full rounded-full"
                              style={{ background: 'linear-gradient(90deg, var(--accent-yellow), var(--accent-sand))' }}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            {COLOR_PHASE_LABELS.slice(1).map((label, i) => {
                              const pn = i + 1; const active = pn === ncPhase; const done = pn < ncPhase
                              return (
                                <div key={pn} className="flex items-center gap-1.5 flex-1 min-w-0">
                                  <motion.div animate={{ scale: active ? 1.2 : 1 }} className="w-2 h-2 rounded-full flex-shrink-0 transition-colors duration-300" style={{ background: active ? 'var(--accent-yellow)' : done ? 'var(--success-alt)' : 'var(--border-mid)', boxShadow: active ? '0 0 6px rgba(240,198,30,0.6)' : 'none' }} />
                                  <span className="text-xs truncate" style={{ color: active ? 'var(--text-secondary)' : 'var(--text-tertiary)' }}>{label}</span>
                                </div>
                              )
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                <ProductGrid products={products} activeSelected={activeSelected} onToggle={activeToggle} />
              </div>
            </Card>
          )}
        </>
      )}

      {/* ─── Duplicator confirm modal ─── */}
      <AnimatePresence>
        {showConfirm && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowConfirm(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="w-full max-w-lg rounded-2xl p-5 space-y-4" style={{ background: 'var(--surface)' }} onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--warning-mid)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 flex-shrink-0">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
                <p className="font-bold text-base" style={{ color: 'var(--text)' }}>Confirm Duplicate</p>
              </div>
              <p className="text-sm" style={{ color: 'var(--text2)' }}>
                Creates <strong style={{ color: 'var(--text)' }}>{selected.size} product(s)</strong> as <strong style={{ color: 'var(--text)' }}>DRAFT</strong> in Shopify.
              </p>
              <div className="p-3 rounded-xl text-xs space-y-1.5" style={{ background: 'var(--bg)' }}>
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
                    <span style={{ color: 'var(--text3)' }}>{k}:</span>
                    <span style={{ color: k === 'Sheet tab' ? 'var(--accent)' : 'var(--text)' }}>{v}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1">
                {selectedProducts.slice(0, 3).map((p, i) => (
                  <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text2)' }}>
                    <span style={{ color: 'var(--text3)' }}>·</span>
                    <span className="flex-1 truncate">{p.title}</span>
                    {p.price && <span style={{ color: 'var(--text3)' }}>₹{p.price}</span>}
                  </p>
                ))}
                {selected.size > 3 && <p className="text-xs" style={{ color: 'var(--text3)' }}>… and {selected.size - 3} more</p>}
              </div>
              <div className="flex gap-3">
                <button onClick={() => setShowConfirm(false)} className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold border transition hover:opacity-80" style={{ borderColor: 'var(--border)', color: 'var(--text2)', background: 'transparent' }}>Cancel</button>
                <motion.button onClick={runDuplicate} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold transition" style={{ background: 'var(--accent)', color: '#fff' }}>Yes, duplicate now</motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── New Color confirm modal ─── */}
      <AnimatePresence>
        {ncShowConfirm && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setNcShowConfirm(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="w-full max-w-lg rounded-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto" style={{ background: 'var(--surface)' }} onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--warning-mid)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 flex-shrink-0">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
                <p className="font-bold text-base" style={{ color: 'var(--text)' }}>Confirm New Color Launch</p>
              </div>

              <p className="text-sm" style={{ color: 'var(--text2)' }}>
                Creates <strong style={{ color: 'var(--accent)' }}>{colorRows.length * ncSelected.size} duplicate(s)</strong> as DRAFT —{' '}
                <strong>{colorRows.length}</strong> color(s) × <strong>{ncSelected.size}</strong> product(s).
                Each duplicate: swaps color in title, removes media, sets metafields + SKUs + tags.
              </p>

              {/* Color summary */}
              <div className="space-y-2">
                {colorRows.map((row, i) => {
                  const swatch = parseRgbPreview(row.colorValue)
                  const finalSkus = getRowFinalSkus(row)
                  return (
                    <div key={row.id} className="flex items-center gap-3 p-2.5 rounded-xl" style={{ background: 'var(--bg)' }}>
                      <div className="w-8 h-8 rounded-full border-2 flex-shrink-0" style={{ background: swatch ?? 'var(--border)', borderColor: 'var(--border-strong)' }} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold" style={{ color: 'var(--text3)' }}>#{i + 1}</span>
                          <p className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{row.colorName}</p>
                        </div>
                        <p className="text-xs font-mono truncate" style={{ color: 'var(--text3)' }}>{row.colorValue}</p>
                      </div>
                      <div className="flex flex-wrap gap-1 max-w-[140px] justify-end">
                        {Object.values(finalSkus).slice(0, 3).map((sku, si) => (
                          <span key={si} className="text-[9px] px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>{sku}</span>
                        ))}
                        {Object.keys(finalSkus).length > 3 && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--bg-muted)', color: 'var(--text3)' }}>+{Object.keys(finalSkus).length - 3}</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Products preview */}
              <div className="space-y-1">
                {ncSelectedProducts.slice(0, 3).map((p, i) => (
                  <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text2)' }}>
                    <span style={{ color: 'var(--text3)' }}>·</span>
                    <span className="flex-1 truncate">{p.title}</span>
                    {p.price && <span style={{ color: 'var(--text3)' }}>₹{p.price}</span>}
                  </p>
                ))}
                {ncSelected.size > 3 && <p className="text-xs" style={{ color: 'var(--text3)' }}>… and {ncSelected.size - 3} more</p>}
              </div>

              <div className="flex gap-3">
                <button onClick={() => setNcShowConfirm(false)} className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold border transition hover:opacity-80" style={{ borderColor: 'var(--border)', color: 'var(--text2)', background: 'transparent' }}>Cancel</button>
                <motion.button onClick={runNewColor} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold transition" style={{ background: 'var(--accent)', color: '#fff' }}>
                  Yes, launch {colorRows.length * ncSelected.size}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Batch content modal ─── */}
      {selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={closeBatchModal}>
          <div className="w-full max-w-3xl max-h-[80vh] rounded-2xl overflow-hidden flex flex-col" style={{ background: 'var(--surface)' }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--border)' }}>
              <div>
                <h2 className="text-lg font-bold" style={{ color: 'var(--text)' }}>{selectedBatch.tabName}</h2>
                <p className="text-xs" style={{ color: 'var(--text3)' }}>{selectedBatch.count} products · ₹{selectedBatch.originalPrice} → ₹{selectedBatch.newPrice}</p>
              </div>
              <button onClick={closeBatchModal} className="p-2 rounded-lg hover:opacity-70" style={{ color: 'var(--text2)' }}>✕</button>
            </div>
            <div className="flex-1 overflow-auto p-6">
              {loadingBatchContent ? (
                <p className="text-sm" style={{ color: 'var(--text3)' }}>Loading sheet content...</p>
              ) : batchContent ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2 p-3 rounded-lg text-xs font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                    <span className="truncate">{batchContent.header[0] || 'Original URL'}</span>
                    <span className="truncate">{batchContent.header[1] || 'New URL'}</span>
                  </div>
                  {batchContent.rows.map((row, i) => (
                    <div key={i} className="grid grid-cols-2 gap-2 p-3 rounded-lg border text-xs" style={{ borderColor: 'var(--border)' }}>
                      <a href={row[0]} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" style={{ color: 'var(--accent)' }}>{row[0]?.replace('https://saadaa.in/products/', '') || '-'}</a>
                      <a href={row[1]} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" style={{ color: 'var(--accent)' }}>{row[1]?.replace('https://saadaa.in/products/', '') || '-'}</a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm" style={{ color: 'var(--text3)' }}>No content found</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Shared Product Grid ──────────────────────────────────────────────────────

function ProductGrid({
  products,
  activeSelected,
  onToggle,
}: {
  products: Product[]
  activeSelected: Set<string>
  onToggle: (gid: string) => void
}) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
      {products.map(p => (
        <div
          key={p.gid}
          onClick={() => onToggle(p.gid)}
          className="flex flex-col p-2 sm:p-3 rounded-lg border cursor-pointer transition hover:border-[var(--accent)]"
          style={{
            borderColor: activeSelected.has(p.gid) ? 'var(--accent)' : 'var(--border)',
            background: activeSelected.has(p.gid) ? 'var(--accent-soft)' : 'transparent',
          }}
        >
          <div className="flex items-start gap-2 mb-2">
            <input
              type="checkbox"
              checked={activeSelected.has(p.gid)}
              onChange={() => onToggle(p.gid)}
              onClick={e => e.stopPropagation()}
              className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded mt-0.5"
            />
            {p.image ? (
              <img src={p.image} alt="" className="w-10 h-10 sm:w-12 sm:h-12 rounded object-cover flex-shrink-0" style={{ background: 'var(--border)' }} />
            ) : (
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded flex items-center justify-center text-[10px] flex-shrink-0" style={{ background: 'var(--border)', color: 'var(--text3)' }}>No img</div>
            )}
          </div>
          <p className="text-xs sm:text-sm font-medium line-clamp-2 mb-1" style={{ color: 'var(--text)' }}>{p.title}</p>
          <p className="text-[10px] sm:text-xs truncate mb-1" style={{ color: 'var(--text3)' }}>{p.vendor || p.productType || `${p.variantCount}v`}</p>
          <div className="flex items-center justify-between mt-auto pt-1">
            <span className="text-[10px] sm:text-xs px-1.5 py-0.5 rounded font-medium" style={{ background: p.status === 'ACTIVE' ? 'rgba(34,197,94,0.15)' : 'rgba(156,163,175,0.15)', color: p.status === 'ACTIVE' ? 'var(--success)' : 'var(--text3)' }}>
              {p.status === 'ACTIVE' ? '●' : '○'}
            </span>
            {p.price && <span className="text-[10px] sm:text-xs font-medium" style={{ color: 'var(--text2)' }}>₹{p.price}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}
