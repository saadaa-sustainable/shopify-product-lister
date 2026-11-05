'use client'

import { useState, useCallback, useEffect, useMemo } from 'react'
import { Check, Palette, Tag, Droplet, Bookmark, Rocket } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { extractTagPrefix, colorAbbr } from '@/lib/sku-generator'
import { celebrateSuccess } from '@/lib/celebration'
import { ProductFilter } from '@/components/duplicate/ProductFilter'
import { PageHero, StickyTabs } from '@/components/kit'
import { ColorLaunchView } from '@/components/duplicate/ColorLaunchView'
import { ColorLaunchHistory } from '@/components/duplicate/ColorLaunchHistory'
import { FamilyPreview } from '@/components/duplicate/FamilyPreview'
import type { FamilyGroup } from '@/app/api/shopify/color-family/route'
import { colorGroup } from '@/lib/color'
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
  { icon: <Rocket className={ICON_CLASS} aria-hidden="true" />, text: 'Launch all colors at once. Expand SKUs to set the colour-filter tag and opening stock per size.' },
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


const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })

/** Hero art: a launch's real colours fanned out like a swatch deck, with names + SKU codes. */
function LaunchFan({ run }: { run: LaunchRun }) {
  const cols = run.colors.slice(0, 7)
  const step = cols.length > 1 ? Math.min(17, 68 / (cols.length - 1)) : 0
  const start = -step * (cols.length - 1) / 2
  return (
    <div className="mx-auto w-full max-w-[420px]">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="k-cap">Biggest launch so far</span>
        <span className="text-[11.5px] text-[var(--k-mute)]">{run.family ? `${run.family} · ` : ''}{dayMonth(run.ts)} · {run.colors.length} colours</span>
      </div>
      <svg viewBox="0 0 400 176" className="block h-auto w-full" role="img" aria-label={`${run.colors.length} colours launched${run.family ? ` on ${run.family}` : ''}: ${run.colors.map(c => c.name).join(', ')}`}>
        <defs><filter id="cl-sh"><feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#8C5A2B" floodOpacity=".22" /></filter></defs>
        <ellipse cx="200" cy="120" rx="170" ry="60" fill="var(--k-halo)" opacity=".7" />
        {cols.map((c, i) => (
          <rect key={i} x="176" y="18" width="48" height="142" rx="11" fill={c.value} stroke="var(--k-paper)" strokeWidth="3" filter="url(#cl-sh)"
            transform={`rotate(${start + i * step} 200 160)`} />
        ))}
      </svg>
      <div className="mt-1.5 flex flex-wrap justify-center gap-x-[10px] gap-y-1 text-[11.5px] font-semibold text-[var(--k-ink-3)]">
        {cols.map((c, i) => (
          <span key={i} className="inline-flex items-center gap-[4px]">
            <span className="inline-block h-2.5 w-2.5 rounded-full shadow-[inset_0_0_0_1px_rgba(22,21,19,.25)]" style={{ background: c.value }} />
            {c.name}
          </span>
        ))}
      </div>
    </div>
  )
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


  // ── Families of the selected products (drives the preview, the duplicate-colour guard
  //     and the one-source-per-family rule) ──
  const [families, setFamilies] = useState<FamilyGroup[]>([])
  const [loadingFamilies, setLoadingFamilies] = useState(false)
  const [familyCode, setFamilyCode] = useState('')

  // ── Colour library: every colour the shop already uses, by name → rgb. Typing a name that
  //    exists fills the value in, so only genuinely new colours need an rgb typed by hand. ──
  const [library, setLibrary] = useState<Record<string, string>>({})
  useEffect(() => {
    let cancelled = false
    fetch('/api/shopify/colors')
      .then(r => r.json())
      .then((d: { colors?: { name: string; rgb: string }[] }) => {
        if (cancelled || !d.colors) return
        setLibrary(Object.fromEntries(d.colors.filter(c => c.name && c.rgb).map(c => [c.name.trim().toLowerCase(), c.rgb.trim()])))
      })
      .catch(() => { /* typing the value by hand still works */ })
    return () => { cancelled = true }
  }, [])

  // ── History ──
  const [history, setHistory] = useState<LaunchRun[]>([])
  const [liveProducts, setLiveProducts] = useState<Record<string, LiveProduct>>({})
  const [storeBase, setStoreBase] = useState('https://saadaa.in/products/')
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [busyRun, setBusyRun] = useState<string | null>(null)
  const loadHistory = useCallback(async () => {
    try {
      const r = await fetch('/api/shopify/color-launch-history', { cache: 'no-store' })
      const d = await r.json()
      if (r.ok) { setHistory(d.history ?? []); setLiveProducts(d.products ?? {}); if (d.storeBase) setStoreBase(d.storeBase) }
    } catch { /* history is a nicety */ } finally { setLoadingHistory(false) }
  }, [])
  useEffect(() => { void loadHistory() }, [loadHistory])

  // Ask Shopify which families the current selection spans. Debounced — selecting a few
  // products in a row should cost one request, not one per click.
  const selectedKey = Array.from(ncSelected).sort().join(',')
  useEffect(() => {
    if (!selectedKey) { setFamilies([]); return }
    let cancelled = false
    setLoadingFamilies(true)
    const t = setTimeout(async () => {
      try {
        const r = await fetch('/api/shopify/color-family', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productIds: selectedKey.split(',') }),
        })
        const d = await r.json()
        if (!cancelled && r.ok) setFamilies(d.families ?? [])
      } catch { /* preview only */ } finally { if (!cancelled) setLoadingFamilies(false) }
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [selectedKey])

  /** One source per family — the route skips the rest, so the UI says so up front. */
  const sourceIds = useMemo(() => new Set(families.map(f => f.key)), [families])
  const redundant = useMemo(
    () => families.reduce((n, f) => n + Math.max(0, f.requested.length - 1), 0),
    [families]
  )
  const pendingColors = useMemo(
    () => colorRows.map(r => r.colorName.trim().toLowerCase()).filter(Boolean),
    [colorRows]
  )
  /** Colour names already live in one of the selected families. */
  const clashingColors = useMemo(() => {
    const existing = new Set(families.flatMap(f => f.members.map(m => (m.colorName || '').trim().toLowerCase())).filter(Boolean))
    return pendingColors.filter(c => existing.has(c))
  }, [families, pendingColors])

  /** Drops every selection that is a duplicate of another — keeps each family's source. */
  const keepOnePerFamily = useCallback(() => {
    setNcSelected(new Set(families.map(f => f.key)))
    toast.show(`Kept ${families.length} source product(s), one per family`, { tone: 'success' })
  }, [families, toast])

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
    setColorRows(rows => rows.map(r => {
      if (r.id !== id) return r
      const next = { ...r, ...updates }
      // Typing the value by hand wins for good; the library never overwrites it again.
      // An explicit valueAuto (set when a library colour is picked) is left alone.
      if (updates.valueAuto !== undefined) { /* caller decided */ }
      else if (updates.colorValue !== undefined) next.valueAuto = false
      else if (updates.colorName !== undefined) {
        const known = library[updates.colorName.trim().toLowerCase()]
        if (known && (r.valueAuto || !r.colorValue.trim())) { next.colorValue = known; next.valueAuto = true }
        else if (!known && r.valueAuto) { next.colorValue = ''; next.valueAuto = false }
      }
      return next
    }))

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


  const searchWith = useCallback(async (rules: FilterRule[]) => {
    const validFilters = rules.filter(f => f.value.trim())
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
      const found: Product[] = data.products ?? []
      setProducts(found)
      // Pre-select one source: the first live product. The launch only needs one member of
      // the family, and the preview below shows which family that is.
      const first = found.find(p => p.status?.toUpperCase() === 'ACTIVE') ?? found[0]
      setNcSelected(first ? new Set([first.gid]) : new Set())
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  const search = useCallback(() => searchWith(filters), [searchWith, filters])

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
    if (clashingColors.length) {
      const msg = `Already in this family: ${clashingColors.join(', ')}. Rename or remove that colour.`
      setNcError(msg); toast.show(msg, { tone: 'error' }); return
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
            ...(r.group ? { group: r.group } : {}),
            stock: Object.fromEntries(Object.entries(r.stock ?? {}).map(([k, v]) => [k, Number(v) || 0])),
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


  // ── History actions ──
  const runAction = async (run: LaunchRun, action: 'undo' | 'activate') => {
    const label = action === 'undo'
      ? `Delete the ${run.created.length} draft(s) this run created? Only empty drafts can be removed, and the family list is rewritten without them.`
      : `Set ${run.created.length} product(s) live and remove their PAUSE tag?`
    if (!window.confirm(label)) return
    setBusyRun(run.id)
    try {
      const r = await fetch('/api/shopify/color-launch-history', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, runId: run.id }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Failed')
      toast.show(action === 'undo' ? `Deleted ${d.done} draft(s)` : `${d.done} product(s) live`, { tone: 'success' })
      if (d.errors?.length) toast.show(`${d.errors.length} product(s) had problems`, { tone: 'error' })
      await loadHistory()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
    } finally { setBusyRun(null) }
  }

  const uploadImage = async (productId: string, file: File) => {
    const attachment = await new Promise<string>((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result).split(',')[1] ?? '')
      fr.onerror = () => rej(new Error('Could not read that file'))
      fr.readAsDataURL(file)
    })
    try {
      const r = await fetch('/api/shopify/upload-image', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: productId.split('/').pop(), attachment, filename: file.name }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(typeof d.error === 'string' ? d.error : 'Upload failed')
      toast.show(`${file.name} added`, { tone: 'success' })
      await loadHistory()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Upload failed', { tone: 'error' })
    }
  }

  // Hero art: the run that added the most colours, as a fan of its real swatches.
  const biggest = history.reduce<LaunchRun | null>((a, r) => (r.colors.length > (a?.colors.length ?? 1) ? r : a), null)

  const findFamily = (e: React.FormEvent) => {
    e.preventDefault()
    const code = familyCode.trim().toUpperCase()
    if (!code) return
    const rule: FilterRule = { id: genId(), field: 'tag', operator: 'contains_all', value: code }
    setFilters([rule])
    void searchWith([rule])
  }

  return (
    <div className="space-y-6">
      <PageHero
        glyph="spark"
        kicker="Create · New colour launch"
        title="Launch new colours"
        count={loadingHistory ? undefined : `${history.length} run${history.length === 1 ? '' : 's'}`}
        text="One source product per family, one copy per new colour. The family's colour list is rewritten on every product, and each run can be set live or undone."
        actions={
          /* Family code shortcut — the tag prefix is how everyone refers to a family anyway. */
          <form className="flex flex-wrap gap-2" onSubmit={findFamily}>
            <label htmlFor="family-code" className="flex min-h-[42px] items-center gap-2 rounded-[14px] border border-[var(--k-line)] bg-[var(--k-paper)] px-3 focus-within:border-[var(--k-y-line)] focus-within:shadow-[0_0_0_3px_var(--k-halo)]">
              <span className="k-cap">Family</span>
              <input
                id="family-code"
                value={familyCode}
                onChange={e => setFamilyCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="SDVPK"
                className="w-[96px] border-0 bg-transparent font-[family-name:var(--k-mono)] text-[14px] text-[var(--k-ink)] outline-none"
              />
            </label>
            <button type="submit" className="k-btn k-btn--y" disabled={!familyCode.trim() || loading}>Find family</button>
          </form>
        }
        art={biggest ? <LaunchFan run={biggest} /> : undefined}
      />

      <StickyTabs items={[
        { id: 'search', label: 'Search' },
        ...(families.length ? [{ id: 'family', label: tagPrefix ? `Family · ${tagPrefix}` : 'Family' }] : []),
        ...(showColorForm && ncSelected.size ? [{ id: 'colours', label: 'Colour list', count: colorRows.length }] : []),
        { id: 'history', label: 'Launch history', count: loadingHistory ? undefined : history.length },
      ]} />

      <div className="flex flex-wrap items-start gap-[18px]">
        <div className="flex min-w-0 flex-col gap-4" style={{ flex: '999 1 520px' }}>
          <div id="search" className="scroll-mt-16">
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
            between={<>
              <FamilyPreview families={families} loading={loadingFamilies} pendingColors={pendingColors} sourceIds={sourceIds} code={tagPrefix} />
              {redundant > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-[14px] px-4 py-3 text-sm" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
                  <span>{redundant} selected product{redundant === 1 ? ' is' : 's are'} in a family you already picked. Only one source per family is used.</span>
                  <button type="button" className="k-btn" onClick={keepOnePerFamily}>Keep one per family</button>
                </div>
              )}
            </>}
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
            library={library}
            onPickLibraryColor={(rowId, o) => updateColorRow(rowId, {
              colorName: o.name,
              colorValue: o.rgb,
              valueAuto: true,
              skuSuffix: colorAbbr(o.name),
              editedSkus: {},
            })}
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
        </div>

        <aside id="history" className="min-w-0 scroll-mt-16" style={{ flex: '1 1 340px' }}>
          <ColorLaunchHistory
            history={history}
            products={liveProducts}
            storeBase={storeBase}
            loading={loadingHistory}
            busyRun={busyRun}
            onUndo={run => void runAction(run, 'undo')}
            onActivate={run => void runAction(run, 'activate')}
            onUploadImage={uploadImage}
          />
        </aside>
      </div>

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
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>#{i + 1}</span>
                    <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{row.colorName}</p>
                  </div>
                  <p className="text-xs font-mono truncate" style={{ color: 'var(--text-tertiary)' }}>
                    {row.colorValue}
                    <span className="ml-2 font-sans">tag {row.group || colorGroup(row.colorName, row.colorValue) || '—'}</span>
                    <span className="ml-2 font-sans">stock {Object.values(row.stock ?? {}).reduce((n, v) => n + (Number(v) || 0), 0)}</span>
                  </p>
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
