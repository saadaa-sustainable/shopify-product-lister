'use client'

import { useState, useCallback, useEffect, useMemo } from 'react'
import Card from '@/components/ui/Card'
import HelpTips from '@/components/ui/HelpTips'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import ProgressOverlay from '@/components/ui/ProgressOverlay'
import { motion, AnimatePresence } from 'framer-motion'
import { spring, fadeUp, fadeScale, listItem, stagger } from '@/lib/motion'
import {
  IconSearch, IconCopy, IconTag, IconLayers, IconFile, IconX, IconPlus,
  IconLoader, IconAlert, IconCheck, IconImage, IconChevronDown,
} from '@/components/ui/icons'
import { useBrand } from '@/context/brand'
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
  const brand = useBrand()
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
  const [dupeStartedAt, setDupeStartedAt] = useState(0)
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
  const [ncStartedAt, setNcStartedAt] = useState(0)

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
    setDupeStartedAt(Date.now())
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
    setNcStartedAt(Date.now())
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
    <motion.div
      variants={stagger(0.08)}
      initial="hidden"
      animate="visible"
      className="space-y-4 sm:space-y-6 overflow-x-hidden"
    >

      {/* ── Tab Toggle ── */}
      <motion.div
        variants={fadeUp}
        className="flex gap-1 p-1 rounded-xl w-full sm:w-auto sm:inline-flex"
        style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-primary)' }}
      >
        {(['duplicator', 'new-color'] as ViewMode[]).map(v => (
          <motion.button
            key={v}
            onClick={() => switchView(v)}
            whileTap={{ scale: 0.97 }}
            className="flex-1 sm:flex-none px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-1.5"
            style={{
              background: view === v ? 'var(--bg-surface)' : 'transparent',
              color: view === v ? 'var(--text-primary)' : 'var(--text-tertiary)',
              boxShadow: view === v ? 'var(--shadow-xs)' : 'none',
            }}
          >
            {v === 'duplicator' ? <IconCopy size={14} /> : <IconTag size={14} />}
            {v === 'duplicator' ? 'Duplicator' : 'New Color Launch'}
          </motion.button>
        ))}
      </motion.div>

      {/* ── Search Card ── */}
      <Card
        icon={<IconSearch size={18} />}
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
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-[10px] border text-xs sm:text-sm"
                    style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}
                  >
                    {FIELDS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                  <select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as FilterOperator })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-[10px] border text-xs sm:text-sm"
                    style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}
                  >
                    {OPERATORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="sm:hidden p-2 rounded-lg transition hover:opacity-80 flex items-center justify-center"
                      style={{ color: 'var(--error-text)', background: 'var(--error-bg)' }}
                      aria-label="Remove rule"
                    >
                      <IconX size={14} />
                    </button>
                  )}
                </div>
                <div className="flex gap-1.5 sm:gap-2 flex-1">
                  <input
                    type="text"
                    value={rule.value}
                    onChange={e => updateRule(rule.id, { value: e.target.value })}
                    placeholder="Keywords..."
                    className="input flex-1 text-xs sm:text-sm"
                    onKeyDown={e => { if (e.key === 'Enter') search() }}
                  />
                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="hidden sm:flex p-2.5 rounded-lg transition hover:opacity-80 items-center justify-center"
                      style={{ color: 'var(--error-text)' }}
                      aria-label="Remove rule"
                    >
                      <IconX size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3">
            <button
              onClick={addRule}
              className="btn-ghost text-xs sm:text-sm flex items-center justify-center sm:justify-start gap-1.5"
              style={{ color: 'var(--accent-text)' }}
            >
              <IconPlus size={14} /> Add Rule
            </button>
            <button
              onClick={search}
              disabled={loading}
              className="btn-primary w-full sm:w-auto text-xs sm:text-sm flex items-center justify-center gap-2"
            >
              {loading
                ? <><span className="spin inline-flex"><IconLoader size={14} /></span> Searching…</>
                : <><IconSearch size={14} /> Search</>}
            </button>
          </div>
        </div>
      </Card>

      {/* ── Search error ── */}
      <AnimatePresence>
        {searchError && (
          <motion.div
            variants={fadeUp} initial="hidden" animate="visible" exit="hidden"
            className="tag-error flex items-center gap-2 px-4 py-3 rounded-[10px] text-sm"
          >
            <IconAlert size={16} className="shrink-0" />
            {searchError}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Search skeleton (first search only) ── */}
      {loading && products.length === 0 && (
        <div className="panel p-3 sm:p-5 space-y-3">
          <div className="skeleton h-4 w-40" />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="skeleton h-28" />
            ))}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: DUPLICATOR                                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {view === 'duplicator' && (
        <>
          <AnimatePresence>
            {error && (
              <motion.div
                variants={fadeUp} initial="hidden" animate="visible" exit="hidden"
                className="tag-error flex items-center gap-2 px-4 py-3 rounded-[10px] text-sm"
              >
                <IconAlert size={16} className="shrink-0" />
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          {duplicateResult && (
            <div className="space-y-2">
              <div className="flex items-start gap-2 px-4 py-3 rounded-[10px] text-sm" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
                <IconCheck size={16} className="shrink-0 mt-0.5" />
                <span>
                  Duplicated <strong className="mono-num">{duplicateResult.success}</strong> product(s) as draft.
                  {duplicateResult.failed > 0 && <> <strong className="mono-num">{duplicateResult.failed}</strong> failed.</>}
                  {duplicateResult.sheetTab && <> Logged to sheet tab: <span className="mono-num">{duplicateResult.sheetTab}</span></>}
                </span>
              </div>
              {duplicateResult.errors && duplicateResult.errors.length > 0 && (
                <div className="tag-error px-4 py-3 rounded-[10px] text-sm space-y-1">
                  <p className="microlabel" style={{ color: 'var(--error-text)' }}>Errors</p>
                  <ul className="list-disc list-inside text-xs">
                    {duplicateResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {products.length > 0 && (
            <Card icon={<IconLayers size={18} />} title="Results" subtitle={`${products.length} product(s) found`} accent>
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selected.size === products.length && products.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded"
                      style={{ accentColor: 'var(--accent)' }}
                    />
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      <span className="mono-num">{products.length}</span> product(s)
                      {selected.size > 0 && <> · <span className="mono-num" style={{ color: 'var(--accent-text)' }}>{selected.size}</span> selected</>}
                    </span>
                  </div>
                  <button
                    onClick={() => setShowTransform(s => !s)}
                    disabled={!selected.size}
                    className="btn-primary text-sm"
                  >
                    {showTransform ? 'Hide Settings' : <>Configure Duplicate (<span className="mono-num">{selected.size}</span>)</>}
                  </button>
                </div>

                <AnimatePresence>
                  {showTransform && selected.size > 0 && (
                    <motion.div
                      variants={fadeUp} initial="hidden" animate="visible" exit="hidden"
                      className="card-muted space-y-3 sm:space-y-4"
                    >
                      <div>
                        <p className="microlabel">Transform settings</p>
                        <p className="text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>Applies to DUPLICATE only</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:gap-4">
                        {[
                          { label: 'Type Suffix', key: 'productTypeSuffix', placeholder: 'price test' },
                          { label: 'Add Tag', key: 'tagSuffix', placeholder: 'price-test' },
                          { label: 'URL Suffix', key: 'urlSuffix', placeholder: '-2' },
                          { label: 'New Price', key: 'newPrice', placeholder: '999' },
                        ].map(({ label, key, placeholder }) => (
                          <div key={key}>
                            <label className="microlabel block mb-1">{label}</label>
                            <input
                              type="text"
                              value={transform[key as keyof TransformSettings]}
                              onChange={e => setTransform(t => ({ ...t, [key]: e.target.value }))}
                              placeholder={placeholder}
                              className="input text-xs sm:text-sm"
                            />
                          </div>
                        ))}
                        <div className="col-span-2">
                          <label className="microlabel block mb-1">Sheet Tab Name *</label>
                          <input
                            type="text"
                            value={transform.sheetTabName}
                            onChange={e => setTransform(t => ({ ...t, sheetTabName: e.target.value }))}
                            placeholder="e.g. SDRST"
                            className="input text-xs sm:text-sm"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end pt-1 sm:pt-2">
                        <button
                          onClick={openConfirm}
                          disabled={duplicating || !transform.sheetTabName.trim()}
                          className="btn-primary w-full sm:w-auto text-xs sm:text-sm flex items-center justify-center gap-2"
                        >
                          {duplicating
                            ? <><span className="spin inline-flex"><IconLoader size={14} /></span> Duplicating…</>
                            : <><IconCopy size={14} /> Duplicate <span className="mono-num">{selected.size}</span></>}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <ProductGrid products={products} activeSelected={activeSelected} onToggle={activeToggle} />
              </div>
            </Card>
          )}

          {/* Batches */}
          <Card icon={<IconFile size={18} />} title="Duplicate Batches" subtitle="Click to view sheet content">
            {loadingBatches ? (
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="skeleton h-20" />
                ))}
              </div>
            ) : batches.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <span style={{ color: 'var(--text-tertiary)' }}><IconFile size={24} /></span>
                <p className="microlabel">No batches yet</p>
                <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Run a duplicate to log the first batch here.</p>
              </div>
            ) : (
              <motion.div
                variants={stagger(0.04)} initial="hidden" animate="visible"
                className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3"
              >
                {batches.map((b, i) => (
                  <motion.div
                    key={i}
                    variants={listItem}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.97 }}
                    transition={spring}
                    onClick={() => openBatchModal(b)}
                    className="panel spotlight p-2 sm:p-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="shrink-0" style={{ color: 'var(--accent-text)' }}><IconFile size={14} /></span>
                      <p className="mono-num text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{b.tabName}</p>
                    </div>
                    <p className="microlabel">{b.count} products</p>
                    <p className="mono-num text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--accent-text)' }}>₹{b.originalPrice} → ₹{b.newPrice}</p>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </Card>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: NEW COLOR LAUNCH                                            */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {view === 'new-color' && (
        <>
          <AnimatePresence>
            {ncError && (
              <motion.div
                variants={fadeUp} initial="hidden" animate="visible" exit="hidden"
                className="tag-error flex items-center gap-2 px-4 py-3 rounded-[10px] text-sm"
              >
                <IconAlert size={16} className="shrink-0" />
                {ncError}
              </motion.div>
            )}
          </AnimatePresence>

          {ncResult && (
            <div className="space-y-2">
              <div className="flex items-start gap-2 px-4 py-3 rounded-[10px] text-sm" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
                <IconCheck size={16} className="shrink-0 mt-0.5" />
                <span>
                  Created <strong className="mono-num">{ncResult.success}</strong> product(s) as draft.
                  {ncResult.failed > 0 && <> <strong className="mono-num">{ncResult.failed}</strong> failed.</>}
                </span>
              </div>
              {ncResult.errors && ncResult.errors.length > 0 && (
                <div className="tag-error px-4 py-3 rounded-[10px] text-sm space-y-1">
                  <p className="microlabel" style={{ color: 'var(--error-text)' }}>Errors</p>
                  <ul className="list-disc list-inside text-xs">
                    {ncResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {products.length > 0 && (
            <Card icon={<IconTag size={18} />} title="New Color Launch" subtitle={`${products.length} product(s) found`} accent>
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={ncSelected.size === products.length && products.length > 0}
                      onChange={ncToggleSelectAll}
                      className="w-4 h-4 rounded"
                      style={{ accentColor: 'var(--accent)' }}
                    />
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      <span className="mono-num">{products.length}</span> product(s)
                      {ncSelected.size > 0 && <> · <span className="mono-num" style={{ color: 'var(--accent-text)' }}>{ncSelected.size}</span> selected</>}
                    </span>
                  </div>
                  <button
                    onClick={() => setShowColorForm(s => !s)}
                    disabled={!ncSelected.size}
                    className="btn-primary text-sm"
                  >
                    {showColorForm ? 'Hide Colors' : <>Add Colors (<span className="mono-num">{ncSelected.size}</span> products)</>}
                  </button>
                </div>

                {/* ── Color Form ── */}
                <AnimatePresence>
                  {showColorForm && ncSelected.size > 0 && (
                    <motion.div
                      variants={fadeUp} initial="hidden" animate="visible" exit="hidden"
                      className="card-muted space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="microlabel">Color list</p>
                          <p className="text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                            <span className="mono-num">{colorRows.length}</span> color(s) × <span className="mono-num">{ncSelected.size}</span> product(s) ={' '}
                            <strong className="mono-num" style={{ color: 'var(--accent-text)' }}>{colorRows.length * ncSelected.size} duplicates</strong>
                            {tagPrefix && <span> · prefix: <span className="mono-num" style={{ color: 'var(--accent-text)' }}>{tagPrefix}</span></span>}
                          </p>
                        </div>
                      </div>

                      {/* Color rows */}
                      <div className="space-y-2">
                        <AnimatePresence initial={false}>
                          {colorRows.map((row, rowIdx) => {
                            const swatch = parseRgbPreview(row.colorValue)
                            const finalSkus = getRowFinalSkus(row)
                            const isExpanded = !collapsedSkuRows.has(row.id)
                            const skuCount = Object.keys(finalSkus).length

                            return (
                              <motion.div
                                key={row.id}
                                variants={listItem}
                                initial="hidden"
                                animate="visible"
                                exit={{ opacity: 0, y: -8 }}
                                className="rounded-[10px] border overflow-hidden"
                                style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}
                              >
                                {/* Row header */}
                                <div className="flex items-center gap-2 px-3 py-2">
                                  <span className="mono-num text-[10px] font-bold w-5 text-center flex-shrink-0" style={{ color: 'var(--text-tertiary)' }}>
                                    {rowIdx + 1}
                                  </span>

                                  {/* Swatch */}
                                  <div
                                    className="w-6 h-6 rounded-full border flex-shrink-0 transition-all duration-200"
                                    style={{
                                      background: swatch ?? 'transparent',
                                      borderColor: swatch ? 'var(--border-strong)' : 'var(--border-primary)',
                                      backgroundImage: swatch ? 'none' : 'repeating-linear-gradient(45deg, var(--border-primary) 0, var(--border-primary) 2px, transparent 2px, transparent 6px)',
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
                                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}
                                  />

                                  {/* RGB value */}
                                  <input
                                    type="text"
                                    value={row.colorValue}
                                    onChange={e => updateColorRow(row.id, { colorValue: e.target.value })}
                                    placeholder="rgb(R,G,B)"
                                    className="mono-num w-28 sm:w-36 px-2 py-1 rounded-md border text-xs"
                                    style={{ background: 'var(--bg-surface)', borderColor: swatch ? 'var(--border-primary)' : row.colorValue ? 'var(--warning-mid)' : 'var(--border-primary)', color: 'var(--text-primary)' }}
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
                                    className="mono-num w-12 px-2 py-1 rounded-md border text-xs uppercase text-center"
                                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}
                                  />

                                  {/* SKU toggle */}
                                  {skuCount > 0 && (
                                    <button
                                      onClick={() => toggleSkuRow(row.id)}
                                      className="mono-num text-[10px] px-2 py-1 rounded-md flex-shrink-0 transition font-medium flex items-center gap-1"
                                      style={{ background: isExpanded ? 'var(--accent-soft)' : 'var(--bg-muted)', color: isExpanded ? 'var(--accent-text)' : 'var(--text-tertiary)' }}
                                    >
                                      <IconChevronDown
                                        size={10}
                                        style={{ transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform var(--dur-fast) var(--ease-out)' }}
                                      />
                                      {isExpanded ? 'SKUs' : skuCount}
                                    </button>
                                  )}

                                  {/* Remove */}
                                  {colorRows.length > 1 && (
                                    <button
                                      onClick={() => removeColorRow(row.id)}
                                      className="p-1 rounded-md flex-shrink-0 hover:opacity-80 transition"
                                      style={{ color: 'var(--error-text)', background: 'var(--error-bg)' }}
                                      aria-label="Remove color"
                                    >
                                      <IconX size={12} />
                                    </button>
                                  )}
                                </div>

                                {/* SKU table (expanded) */}
                                {isExpanded && skuCount > 0 && (
                                  <div className="px-3 pb-3 pt-1 border-t" style={{ borderColor: 'var(--border-soft)' }}>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                      {allSizes.map(size => {
                                        const sku = finalSkus[size] ?? ''
                                        const isEditing = editingSkuCell?.rowId === row.id && editingSkuCell?.size === size
                                        return (
                                          <div
                                            key={size}
                                            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border"
                                            style={{
                                              borderColor: isEditing ? 'var(--accent)' : 'var(--border-primary)',
                                              background: isEditing ? 'var(--accent-soft)' : 'var(--bg-surface)',
                                            }}
                                          >
                                            <span className="microlabel w-6 text-center flex-shrink-0">{size}</span>
                                            {isEditing ? (
                                              <input
                                                autoFocus
                                                type="text"
                                                value={row.editedSkus[size] ?? sku}
                                                onChange={e => updateColorRow(row.id, { editedSkus: { ...row.editedSkus, [size]: e.target.value.toUpperCase() } })}
                                                onBlur={() => setEditingSkuCell(null)}
                                                onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') setEditingSkuCell(null) }}
                                                className="mono-num flex-1 min-w-0 text-[10px] bg-transparent outline-none"
                                                style={{ color: 'var(--text-primary)' }}
                                              />
                                            ) : (
                                              <button
                                                onClick={() => setEditingSkuCell({ rowId: row.id, size })}
                                                className="mono-num flex-1 min-w-0 text-left text-[10px] truncate hover:opacity-70 transition"
                                                style={{ color: sku ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                                              >
                                                {sku || '—'}
                                              </button>
                                            )}
                                            <button
                                              onClick={() => setEditingSkuCell({ rowId: row.id, size })}
                                              className="flex-shrink-0 opacity-40 hover:opacity-100 transition"
                                              style={{ color: 'var(--text-tertiary)' }}
                                              aria-label={`Edit SKU for ${size}`}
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
                              </motion.div>
                            )
                          })}
                        </AnimatePresence>
                      </div>

                      {/* Add color button */}
                      <button
                        onClick={addColorRow}
                        className="w-full py-2 rounded-[10px] text-xs font-medium transition hover:opacity-80 flex items-center justify-center gap-1.5"
                        style={{ border: '1px dashed var(--accent)', color: 'var(--accent-text)', background: 'transparent' }}
                      >
                        <IconPlus size={14} /> Add Another Color
                      </button>

                      {/* Launch button */}
                      <div className="flex justify-end pt-1">
                        <button
                          onClick={openNcConfirm}
                          disabled={ncDuplicating}
                          className="btn-primary w-full sm:w-auto text-xs sm:text-sm flex items-center justify-center gap-2"
                        >
                          {ncDuplicating
                            ? <><span className="spin inline-flex"><IconLoader size={14} /></span> Launching… (<span className="mono-num">{ncDoneProducts}/{ncTotal}</span>)</>
                            : <>Launch <span className="mono-num">{colorRows.length}</span> color(s) × <span className="mono-num">{ncSelected.size}</span> product(s)</>}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <ProductGrid products={products} activeSelected={activeSelected} onToggle={activeToggle} />
              </div>
            </Card>
          )}
        </>
      )}

      {/* ─── Duplicator confirm gate (spec §7.1) ─── */}
      <ConfirmDialog
        open={showConfirm}
        title={`Duplicate ${selected.size} product(s) as DRAFT?`}
        message={`This writes ${selected.size} duplicate(s) to the LIVE ${brand.label} store.`}
        details={[
          `${selected.size} product(s) → DRAFT`,
          `Store: ${brand.storeDomain}`,
          `Type suffix: ${transform.productTypeSuffix || '(none)'}`,
          `Add tag: ${transform.tagSuffix || '(none)'}`,
          `URL suffix: ${transform.urlSuffix}`,
          `New price: ${transform.newPrice ? `₹${transform.newPrice}` : '(keep original)'}`,
          'Compare-at: base price × 2',
          ...(transform.tagSuffix ? [`product_variants: all products tagged "${transform.tagSuffix}"`] : []),
          `Sheet tab: ${transform.sheetTabName}`,
          ...selectedProducts.slice(0, 3).map(p => `${p.title}${p.price ? ` — ₹${p.price}` : ''}`),
          ...(selected.size > 3 ? [`… and ${selected.size - 3} more`] : []),
        ]}
        confirmLabel={`Duplicate ${selected.size} product(s)`}
        loading={duplicating}
        onConfirm={runDuplicate}
        onCancel={() => setShowConfirm(false)}
      />

      {/* ─── New Color confirm gate (spec §7.1) ─── */}
      <ConfirmDialog
        open={ncShowConfirm}
        title={`Launch ${colorRows.length * ncSelected.size} color duplicate(s)?`}
        message={`${colorRows.length} color(s) × ${ncSelected.size} product(s), created as DRAFT in the LIVE ${brand.label} store. Each duplicate swaps the color in the title, removes media, and sets metafields + SKUs + tags.`}
        details={[
          `${colorRows.length * ncSelected.size} duplicate(s) → DRAFT`,
          `Store: ${brand.storeDomain}`,
          ...colorRows.map((row, i) => {
            const skus = Object.values(getRowFinalSkus(row))
            return `#${i + 1} ${row.colorName} · ${row.colorValue} · ${skus.slice(0, 2).join(', ')}${skus.length > 2 ? ` +${skus.length - 2}` : ''}`
          }),
          ...ncSelectedProducts.slice(0, 3).map(p => `${p.title}${p.price ? ` — ₹${p.price}` : ''}`),
          ...(ncSelected.size > 3 ? [`… and ${ncSelected.size - 3} more product(s)`] : []),
        ]}
        confirmLabel={`Launch ${colorRows.length * ncSelected.size}`}
        loading={ncDuplicating}
        onConfirm={runNewColor}
        onCancel={() => setNcShowConfirm(false)}
      />

      {/* ─── Duplicator progress (spec §7.2) ─── */}
      <ProgressOverlay
        open={duplicating}
        title="Duplicating products"
        current={doneProducts * DUPE_TOTAL_PHASES + currentPhase}
        total={duplicatingTotal * DUPE_TOTAL_PHASES}
        phase={
          duplicatingTotal
            ? `${currentProductName || 'Starting…'} · product ${Math.min(doneProducts + 1, duplicatingTotal)}/${duplicatingTotal} · ${phaseMessage || 'Preparing…'}`
            : phaseMessage || 'Preparing…'
        }
        items={DUPE_PHASE_LABELS.slice(1, Math.max(currentPhase, 0) + 1).map((label, i) => ({
          label,
          status: i + 1 < currentPhase ? ('done' as const) : ('active' as const),
        }))}
        startedAt={dupeStartedAt || undefined}
      />

      {/* ─── New Color progress (spec §7.2) ─── */}
      <ProgressOverlay
        open={ncDuplicating}
        title="Launching new colors"
        current={ncDoneProducts * COLOR_TOTAL_PHASES + ncPhase}
        total={ncTotal * COLOR_TOTAL_PHASES}
        phase={
          ncTotal
            ? `${ncCurrentProduct || 'Starting…'}${ncCurrentColor ? ` · ${ncCurrentColor}` : ''}${ncColorTotal > 1 ? ` · color ${ncColorIndex}/${ncColorTotal}` : ''} · ${Math.min(ncDoneProducts + 1, ncTotal)}/${ncTotal} · ${ncPhaseMsg || 'Preparing…'}`
            : ncPhaseMsg || 'Preparing…'
        }
        items={COLOR_PHASE_LABELS.slice(1, Math.max(ncPhase, 0) + 1).map((label, i) => ({
          label,
          status: i + 1 < ncPhase ? ('done' as const) : ('active' as const),
        }))}
        startedAt={ncStartedAt || undefined}
      />

      {/* ─── Batch content modal ─── */}
      <AnimatePresence>
        {selectedBatch && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 flex items-center justify-center p-4"
            style={{
              zIndex: 'var(--z-modal)' as unknown as number,
              background: 'var(--glass-bg)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
            }}
            onClick={closeBatchModal}
          >
            <motion.div
              variants={fadeScale}
              initial="hidden"
              animate="visible"
              exit="hidden"
              className="panel panel-hud w-full max-w-3xl max-h-[80vh] overflow-hidden flex flex-col"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--border-soft)' }}>
                <div className="min-w-0">
                  <p className="microlabel mb-0.5">Duplicate batch</p>
                  <h2 className="mono-num text-lg font-bold truncate" style={{ color: 'var(--text-primary)' }}>{selectedBatch.tabName}</h2>
                  <p className="mono-num text-xs" style={{ color: 'var(--text-tertiary)' }}>
                    {selectedBatch.count} products · ₹{selectedBatch.originalPrice} → ₹{selectedBatch.newPrice}
                  </p>
                </div>
                <button onClick={closeBatchModal} className="btn-ghost p-2" aria-label="Close">
                  <IconX size={16} />
                </button>
              </div>
              <div className="flex-1 overflow-auto p-6">
                {loadingBatchContent ? (
                  <div className="space-y-2">
                    <div className="skeleton h-9" />
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="skeleton h-10" />
                    ))}
                  </div>
                ) : batchContent ? (
                  <motion.div variants={stagger(0.03)} initial="hidden" animate="visible" className="space-y-2">
                    <div className="grid grid-cols-2 gap-2 p-3 rounded-lg" style={{ background: 'var(--accent-soft)' }}>
                      <span className="microlabel truncate" style={{ color: 'var(--accent-text)' }}>{batchContent.header[0] || 'Original URL'}</span>
                      <span className="microlabel truncate" style={{ color: 'var(--accent-text)' }}>{batchContent.header[1] || 'New URL'}</span>
                    </div>
                    {batchContent.rows.map((row, i) => (
                      <motion.div
                        key={i}
                        variants={listItem}
                        className="grid grid-cols-2 gap-2 p-3 rounded-lg border text-xs"
                        style={{ borderColor: 'var(--border-primary)' }}
                      >
                        <a href={row[0]} target="_blank" rel="noopener noreferrer" className="mono-num truncate hover:underline" style={{ color: 'var(--accent-text)' }}>{row[0]?.replace('https://saadaa.in/products/', '') || '-'}</a>
                        <a href={row[1]} target="_blank" rel="noopener noreferrer" className="mono-num truncate hover:underline" style={{ color: 'var(--accent-text)' }}>{row[1]?.replace('https://saadaa.in/products/', '') || '-'}</a>
                      </motion.div>
                    ))}
                  </motion.div>
                ) : (
                  <div className="flex flex-col items-center gap-2 py-8 text-center">
                    <span style={{ color: 'var(--text-tertiary)' }}><IconFile size={24} /></span>
                    <p className="microlabel">No content found</p>
                    <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>This sheet tab has no logged rows.</p>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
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
    <motion.div
      variants={stagger(0.03)}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3"
    >
      {products.map(p => {
        const isSel = activeSelected.has(p.gid)
        return (
          <motion.div
            key={p.gid}
            variants={listItem}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            transition={spring}
            onClick={() => onToggle(p.gid)}
            className="panel spotlight flex flex-col p-2 sm:p-3 cursor-pointer"
            style={{
              borderColor: isSel ? 'var(--accent)' : 'var(--border-primary)',
              background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
            }}
          >
            <div className="flex items-start gap-2 mb-2">
              <input
                type="checkbox"
                checked={isSel}
                onChange={() => onToggle(p.gid)}
                onClick={e => e.stopPropagation()}
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded mt-0.5"
                style={{ accentColor: 'var(--accent)' }}
              />
              {p.image ? (
                <img src={p.image} alt="" className="w-10 h-10 sm:w-12 sm:h-12 rounded object-cover flex-shrink-0" style={{ background: 'var(--bg-muted)' }} />
              ) : (
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded flex items-center justify-center flex-shrink-0" style={{ background: 'var(--bg-muted)', color: 'var(--text-tertiary)' }}>
                  <IconImage size={16} />
                </div>
              )}
            </div>
            <p className="text-xs sm:text-sm font-medium line-clamp-2 mb-1" style={{ color: 'var(--text-primary)' }}>{p.title}</p>
            <p className="text-[10px] sm:text-xs truncate mb-1" style={{ color: 'var(--text-tertiary)' }}>{p.vendor || p.productType || `${p.variantCount}v`}</p>
            <div className="flex items-center justify-between mt-auto pt-1">
              <span
                className={`tag ${p.status === 'ACTIVE' ? 'tag-success' : ''}`}
                style={{ fontSize: '9px', padding: '1px 6px' }}
              >
                {p.status}
              </span>
              {p.price && <span className="mono-num text-[10px] sm:text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>₹{p.price}</span>}
            </div>
          </motion.div>
        )
      })}
    </motion.div>
  )
}
