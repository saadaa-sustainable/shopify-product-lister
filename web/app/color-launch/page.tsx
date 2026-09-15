'use client'

import { useState, useCallback, useEffect, useMemo } from 'react'
import { Check, Palette, Tag, Droplet, Bookmark, Rocket } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { extractTagPrefix } from '@/lib/sku-generator'
import { celebrateSuccess } from '@/lib/celebration'
import { ProductFilter } from '@/components/duplicate/ProductFilter'
import { ColorLaunchView } from '@/components/duplicate/ColorLaunchView'
import { ColorLaunchHistory } from '@/components/duplicate/ColorLaunchHistory'
import type { FilterRule, Product, ColorRow } from '@/components/duplicate/types'
import type { LaunchRun } from '@/lib/color-launch-history'
import type { LiveProduct } from '@/app/api/shopify/color-launch-history/route'

const ICON_CLASS = 'w-4 h-4'

const NEW_COLOR_TIPS = [
  { icon: <Palette className={ICON_CLASS} aria-hidden="true" />, text: 'Search products by tag (e.g. SDCP) to find the product family.' },
  { icon: <Check className={ICON_CLASS} aria-hidden="true" />, text: 'Select ONE product from the family — every family member gets the new colours through custom.product_variants.' },
  { icon: <Tag className={ICON_CLASS} aria-hidden="true" />, text: 'Add one or more colors. Each gets its own name, value, and SKU map.' },
  { icon: <Droplet className={ICON_CLASS} aria-hidden="true" />, text: 'Enter an RGB value, such as rgb(255,182,193), to update custom.product_variant_value.' },
  { icon: <Bookmark className={ICON_CLASS} aria-hidden="true" />, text: 'SKU suffix is auto-generated from each color name (e.g. "Blush Pink" → BP).' },
  { icon: <Rocket className={ICON_CLASS} aria-hidden="true" />, text: 'Launch all colors at once to create N colors × M product duplicates in one run.' },
]

const COLOR_PHASE_LABELS = ['', 'Fetch source', 'Duplicate product', 'Set metafields', 'Update SKUs']
const COLOR_TOTAL_PHASES = 4

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

function newColorRow(): ColorRow {
  return { id: genId(), colorName: '', colorValue: '', skuSuffix: '', editedSkus: {} }
}

function parseRgbPreview(val: string): string | null {
  const clean = val.trim()
  if (!clean) return null
  if (/^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/i.test(clean)) return clean
  if (/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*[\d.]+\s*\)$/i.test(clean)) return clean
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(clean)) return clean
  return null
}


export default function ColorLaunchPage() {
  const toast = useToast()

  const [filters, setFilters] = useState<FilterRule[]>([
    { id: genId(), field: 'tag', operator: 'contains_all', value: '' },
  ])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(false)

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


  // ── History ──
  const [history, setHistory] = useState<LaunchRun[]>([])
  const [liveProducts, setLiveProducts] = useState<Record<string, LiveProduct>>({})
  const [storeBase, setStoreBase] = useState('https://saadaa.in/products/')
  const [loadingHistory, setLoadingHistory] = useState(true)
  const loadHistory = useCallback(async () => {
    try {
      const r = await fetch('/api/shopify/color-launch-history', { cache: 'no-store' })
      const d = await r.json()
      if (r.ok) { setHistory(d.history ?? []); setLiveProducts(d.products ?? {}); if (d.storeBase) setStoreBase(d.storeBase) }
    } catch { /* history is a nicety */ } finally { setLoadingHistory(false) }
  }, [])
  useEffect(() => { void loadHistory() }, [loadHistory])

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


  const search = useCallback(async () => {
    const validFilters = filters.filter(f => f.value.trim())
    if (!validFilters.length) {
      toast.show('Add at least one filter with a value', { tone: 'error' })
      return
    }
    setLoading(true)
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
      if (!Object.keys(getRowFinalSkus(row)).length) { setNcError(`No SKUs for "${row.colorName}". Check the tag prefix and sizes.`); toast.show(`No SKUs for "${row.colorName}". Check the tag prefix and sizes.`, { tone: 'error' }); return }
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
              setNcSelected(new Set()); setShowColorForm(false); void celebrateSuccess(); void loadHistory()
              toast.show(`Created ${data.success} product(s) as draft${data.failed > 0 ? `, ${data.failed} failed` : ''}`, { tone: 'success' })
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


  return (
    <div className="space-y-4 sm:space-y-6 overflow-x-hidden">
      <div className="solid-card p-4 sm:p-5 transition-transform duration-200 hover:-translate-y-0.5">
        <ProductFilter
          filters={filters}
          loading={loading}
          tips={NEW_COLOR_TIPS}
          onUpdateRule={updateRule}
          onAddRule={addRule}
          onRemoveRule={removeRule}
          onSearch={search}
        />
      </div>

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

      <ColorLaunchHistory history={history} products={liveProducts} storeBase={storeBase} loading={loadingHistory} />

      {/* ─── New Color confirm modal ─── */}
      <Modal open={ncShowConfirm} onClose={() => setNcShowConfirm(false)} title="Confirm New Color Launch">
        <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
          Creates <strong style={{ color: 'var(--text-link)' }}>{colorRows.length * ncSelected.size} duplicate(s)</strong> as DRAFT.{' '}
          <strong>{colorRows.length}</strong> color(s) × <strong>{ncSelected.size}</strong> product(s).
          {ncSelected.size > 1 && <> <strong style={{ color: 'var(--warning-text)' }}>Select ONE product per colour family</strong> — every family member gets the new colours automatically; extra members from the same family are skipped.</>}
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
                    <span className="text-xs font-bold" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>#{i + 1}</span>
                    <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{row.colorName}</p>
                  </div>
                  <p className="text-xs font-mono truncate" style={{ color: 'var(--text-tertiary)' }}>{row.colorValue}</p>
                </div>
                <div className="flex flex-wrap gap-1 max-w-[140px] justify-end">
                  {Object.values(finalSkus).slice(0, 3).map((sku, si) => (
                    <span key={si} className="text-xs px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>{sku}</span>
                  ))}
                  {Object.keys(finalSkus).length > 3 && (
                    <span className="text-xs px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--bg-muted)', color: 'var(--text-tertiary)' }}>+{Object.keys(finalSkus).length - 3}</span>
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
              <span className="sr-only">Product:</span>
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

    </div>
  )
}
