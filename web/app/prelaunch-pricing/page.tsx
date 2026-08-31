'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import * as XLSX from 'xlsx'
import { Search, Tag as TagIcon, Eraser, CheckCircle2, History, RotateCcw, FileCode2, Plus, Trash2, Download, Upload, Layers, LayoutTemplate, AlertTriangle, ClipboardCheck, FileCog, Rocket } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { Tag } from '@/components/ui/Tag'
import { groupByTag, NO_TAG } from '@/lib/prelaunch'

interface TaggedProduct {
  id: string
  title: string
  handle: string
  status: string
  productType: string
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

interface Row {
  id: number
  tag: string
  price: string
  compareAt: string
  count: number | null
}

const MAX_ROWS = 10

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
  fetch('/cart.js') -> handles -> Storefront metafield query -> window.__sdPl[title] = { price, cmp }
}
// in the item loop, before the static list:
const plEntry = window.__sdPl[productName.toLowerCase()];
if (plEntry && plEntry.cmp > price) { inject MRP + % OFF from plEntry; skip static list }`,
  },
]

const inr = (v: string | number | null) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN')}`)
const when = (ts: string) => new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

const inputClass =
  'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

const rowValid = (r: Row) =>
  r.tag.trim() !== '' && Number(r.price) > 0 && (r.compareAt === '' || Number(r.compareAt) > Number(r.price))

interface SurfaceRow {
  file: string
  label: string
  kind: 'section' | 'snippet'
  templates: string[]
  status: 'live' | 'missing' | 'absent'
}

interface ChecklistProduct {
  id: string
  title: string
  handle: string
  status: string
  image: string | null
  totalInventory: number
  templateSuffix: string
  styleTag: string | null
  price: string | null
  compareAt: string | null
  prelaunchPrice: string | null
  prelaunchCompare: string | null
}

interface ChecklistCounts {
  priced: number
  templated: number
  pricedNotTemplated: number
  templatedNotPriced: number
}

type ChecklistAction = 'restore-price' | 'default-template' | 'end-prelaunch'

function ChecklistTile({ p }: { p: ChecklistProduct }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)]">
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
        {p.prelaunchPrice && (
          <p className="rounded-md bg-[var(--success-bg,#e8f5ee)] px-1.5 py-1 text-[11px] font-bold text-[var(--success-mid)]">
            LIVE {inr(p.prelaunchPrice)}
            {p.prelaunchCompare && <s className="ml-1 font-normal opacity-70">{inr(p.prelaunchCompare)}</s>}
          </p>
        )}
        <p className="text-[11px] text-[var(--text-mid)]">
          <FileCog className="mr-1 inline h-3 w-3" aria-hidden="true" />
          {p.templateSuffix === '' ? 'Default template' : p.templateSuffix}
        </p>
      </div>
    </li>
  )
}

export default function PrelaunchPricingPage() {
  const toast = useToast()
  const idRef = useRef(1)
  const fileRef = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<Row[]>([{ id: 0, tag: '', price: '', compareAt: '', count: null }])
  const [previews, setPreviews] = useState<Record<string, TaggedProduct[]>>({})
  const [loading, setLoading] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<
    | { kind: 'apply-all' }
    | { kind: 'clear'; tag: string }
    | { kind: 'checklist'; action: ChecklistAction; tag: string; ids: string[] }
    | null
  >(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [active, setActive] = useState<HistoryEntry[]>([])
  const [view, setView] = useState<'tool' | 'checklist' | 'code' | 'surfaces'>('tool')
  const [surfaces, setSurfaces] = useState<SurfaceRow[] | null>(null)
  const [surfaceMeta, setSurfaceMeta] = useState<{ theme: string; liveCount: number; total: number } | null>(null)
  const [surfacesBusy, setSurfacesBusy] = useState(false)
  const [checklist, setChecklist] = useState<ChecklistProduct[] | null>(null)
  const [checkCounts, setCheckCounts] = useState<ChecklistCounts | null>(null)
  const [checkBusy, setCheckBusy] = useState(false)

  const loadHistory = useCallback(() => {
    fetch('/api/shopify/prelaunch-pricing?history=1')
      .then(r => r.json())
      .then(j => { if (j.history) { setHistory(j.history); setActive(j.active || []) } })
      .catch(() => {})
  }, [])
  useEffect(() => { loadHistory() }, [loadHistory])

  const setRow = (id: number, patch: Partial<Row>) =>
    setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)))
  const addRow = () =>
    setRows(rs => (rs.length >= MAX_ROWS ? rs : [...rs, { id: ++idRef.current, tag: '', price: '', compareAt: '', count: null }]))
  const removeRow = (id: number) =>
    setRows(rs => (rs.length <= 1 ? rs : rs.filter(r => r.id !== id)))

  const previewRow = async (r: Row) => {
    const t = r.tag.trim()
    if (!t) { toast.show('Enter a style tag first', { tone: 'error' }); return }
    setLoading(t)
    try {
      const res = await fetch(`/api/shopify/prelaunch-pricing?tag=${encodeURIComponent(t)}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Preview failed')
      setRow(r.id, { count: json.count })
      setPreviews(prev => ({ ...prev, [t]: json.products }))
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Preview failed', { tone: 'error' })
    } finally {
      setLoading(null)
    }
  }

  const previewAll = async () => {
    const targets = rows.filter(r => r.tag.trim() !== '')
    if (!targets.length) { toast.show('Add at least one style tag', { tone: 'error' }); return }
    setLoading('__all__')
    try {
      for (const r of targets) {
        const t = r.tag.trim()
        const res = await fetch(`/api/shopify/prelaunch-pricing?tag=${encodeURIComponent(t)}`)
        const json = await res.json()
        if (!res.ok) throw new Error(`${t}: ${json.error || 'preview failed'}`)
        setRow(r.id, { count: json.count })
        setPreviews(prev => ({ ...prev, [t]: json.products }))
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Preview failed', { tone: 'error' })
    } finally {
      setLoading(null)
    }
  }

  const applyOne = async (r: Row): Promise<number> => {
    const res = await fetch('/api/shopify/prelaunch-pricing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'apply', tag: r.tag.trim(), price: r.price, compareAt: r.compareAt }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(`${r.tag}: ${json.error || 'apply failed'}`)
    return json.count
  }

  const applyAll = async () => {
    setConfirm(null)
    const valid = rows.filter(rowValid)
    setBusy('apply-all')
    let done = 0
    try {
      for (const r of valid) {
        const count = await applyOne(r)
        done++
        toast.show(`${r.tag}: pre-launch price set on ${count} product(s)`, { tone: 'success' })
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Batch stopped', { tone: 'error' })
    } finally {
      setBusy(null)
      loadHistory()
      for (const r of valid) if (previews[r.tag.trim()]) previewRow(r)
      if (done === valid.length && done > 0) toast.show(`Batch done — ${done} tag(s) applied`, { tone: 'success' })
    }
  }

  const clearTag = async (tag: string) => {
    setConfirm(null)
    setBusy('clear:' + tag)
    try {
      const res = await fetch('/api/shopify/prelaunch-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear', tag }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Restore failed')
      toast.show(`${tag}: real price restored on ${json.count} product(s)`, { tone: 'success' })
      if (json.history) { setHistory(json.history); setActive(json.active || []) }
      const row = rows.find(r => r.tag.trim() === tag)
      if (row && previews[tag]) previewRow(row)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Restore failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['tag', 'launch_price', 'compare_at'],
      ['SMCHS', 999, 2399],
      ['SDCES', 999, 2399],
    ])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'prelaunch')
    XLSX.writeFile(wb, 'prelaunch-template.xlsx')
  }

  const importFile = async (file: File) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer())
      const ws = wb.Sheets[wb.SheetNames[0]]
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })
      const parsed: Row[] = raw
        .map(r => {
          const lower: Record<string, unknown> = {}
          Object.keys(r).forEach(k => { lower[k.toLowerCase().trim()] = r[k] })
          return {
            id: ++idRef.current,
            tag: String(lower['tag'] ?? '').toUpperCase().trim(),
            price: String(lower['launch_price'] ?? lower['price'] ?? '').replace(/[^\d.]/g, ''),
            compareAt: String(lower['compare_at'] ?? lower['compareat'] ?? '').replace(/[^\d.]/g, ''),
            count: null,
          }
        })
        .filter(r => r.tag !== '')
      if (!parsed.length) { toast.show('No rows with a tag column found', { tone: 'error' }); return }
      if (parsed.length > MAX_ROWS) toast.show(`File has ${parsed.length} rows — keeping the first ${MAX_ROWS}`, { tone: 'info' })
      setRows(parsed.slice(0, MAX_ROWS))
      toast.show(`Imported ${Math.min(parsed.length, MAX_ROWS)} row(s)`, { tone: 'success' })
    } catch {
      toast.show('Could not read that file — use the XLSX template or a CSV with tag, launch_price, compare_at', { tone: 'error' })
    }
  }

  // Read coverage from the PUBLISHED theme, not from this file's own list — a patch that was
  // never pushed has to look different from one that is live.
  const loadSurfaces = useCallback(async () => {
    setSurfacesBusy(true)
    try {
      const res = await fetch('/api/shopify/prelaunch-templates')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      setSurfaces(json.surfaces as SurfaceRow[])
      setSurfaceMeta({ theme: json.theme, liveCount: json.liveCount, total: json.total })
    } catch {
      toast.show('Could not read the live theme', { tone: 'error' })
    } finally {
      setSurfacesBusy(false)
    }
  }, [toast])

  const loadChecklist = useCallback(async () => {
    setCheckBusy(true)
    try {
      const res = await fetch('/api/shopify/prelaunch-checklist')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      setChecklist(json.products as ChecklistProduct[])
      setCheckCounts(json.counts as ChecklistCounts)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the checklist', { tone: 'error' })
    } finally {
      setCheckBusy(false)
    }
  }, [toast])

  const runChecklist = async (action: ChecklistAction, tag: string, ids: string[]) => {
    setConfirm(null)
    setBusy('checklist:' + action + ':' + tag)
    try {
      const res = await fetch('/api/shopify/prelaunch-checklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ids, tag: tag === NO_TAG ? undefined : tag }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')
      toast.show(
        action === 'restore-price' ? `${tag}: real price restored on ${json.count} product(s)`
          : action === 'default-template' ? `${tag}: ${json.count} product(s) back on the default template`
          : `${tag}: pre-launch ended on ${json.count} product(s)`,
        { tone: 'success' })
      await loadChecklist()
      loadHistory()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => { if (view === 'surfaces' && surfaces === null && !surfacesBusy) void loadSurfaces() }, [view, surfaces, surfacesBusy, loadSurfaces])
  useEffect(() => { if (view === 'checklist' && checklist === null && !checkBusy) void loadChecklist() }, [view, checklist, checkBusy, loadChecklist])

  const validRows = rows.filter(rowValid)
  const applyLabel = validRows.length > 1 ? `Apply all (${validRows.length} tags)` : 'Apply'

  return (
    <div className="mx-auto max-w-[1480px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">

      <div className="flex gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-1 sm:w-fit">
        {([['tool', 'Pricing tool'], ['checklist', 'Pre-launch checklist'], ['surfaces', 'Templates'], ['code', 'Theme changes']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition-colors sm:flex-none ${view === id ? 'bg-[var(--bg-white)] shadow-sm' : 'text-[var(--text-mid)] hover:text-[var(--text-primary)]'}`}
          >
            {id === 'code' ? <FileCode2 className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
            {id === 'surfaces' ? <LayoutTemplate className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
            {id === 'checklist' ? <ClipboardCheck className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
            {label}
          </button>
        ))}
      </div>

      {view === 'checklist' && (() => {
        const priced = (checklist ?? []).filter(p => p.prelaunchPrice != null)
        const templated = (checklist ?? []).filter(p => p.templateSuffix === 'pre-launch')
        const pricedGroups = groupByTag(priced)
        const templatedGroups = groupByTag(templated)
        const tagsInBoth = new Set(templatedGroups.map(g => g.tag))
        const drift = (checkCounts?.pricedNotTemplated ?? 0) + (checkCounts?.templatedNotPriced ?? 0)
        const groupBusy = (action: ChecklistAction, tag: string) => busy === 'checklist:' + action + ':' + tag

        return (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="max-w-3xl text-sm text-[var(--text-mid)]">
                Everything a pre-launch leaves behind, read live from Shopify. Ending a launch means undoing
                both halves: the <b>display price</b> (metafields) and the <b>pre-launch PDP template</b>
                {' '}(countdown, notify-me, no add-to-cart). Archived products are hidden.
              </p>
              <button
                type="button"
                onClick={() => void loadChecklist()}
                disabled={checkBusy || busy !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--brand-tint)]"
              >
                {checkBusy ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Re-check
              </button>
            </div>

            {checkCounts && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {([
                  ['Price applied', checkCounts.priced],
                  ['On pre-launch template', checkCounts.templated],
                  ['Priced, normal template', checkCounts.pricedNotTemplated],
                  ['Pre-launch template, real price', checkCounts.templatedNotPriced],
                ] as const).map(([label, n], i) => (
                  <div key={label} className={`rounded-2xl border p-3 ${i > 1 && n > 0 ? 'border-[var(--warning-mid,#b45309)] bg-[var(--warning-bg,#fef6e7)]' : 'border-[var(--border-primary)] bg-[var(--bg-white)]'}`}>
                    <p className="text-2xl font-bold tabular-nums">{n}</p>
                    <p className="text-xs text-[var(--text-mid)]">{label}</p>
                  </div>
                ))}
              </div>
            )}

            {drift > 0 && (
              <p className="rounded-xl border border-[var(--warning-mid,#b45309)] bg-[var(--warning-bg,#fef6e7)] px-3 py-2 text-sm">
                <AlertTriangle className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                {drift} product(s) have only half a pre-launch left on them — a price without the template, or a
                template without the price. Both lists below are shown separately so the gap is visible.
              </p>
            )}

            {checkBusy && checklist === null && <div className="py-10 text-center"><Spinner /></div>}

            {checklist !== null && priced.length === 0 && templated.length === 0 && (
              <EmptyState title="No pre-launch running" hint="No product carries a pre-launch price or the pre-launch template." />
            )}

            {pricedGroups.length > 0 && (
              <section className="space-y-4">
                <h2 className="text-base font-bold">
                  <CheckCircle2 className="mr-1.5 inline h-4 w-4 text-[var(--success-mid)]" aria-hidden="true" />
                  Pre-launch price applied
                  <span className="ml-2 text-sm font-normal text-[var(--text-mid)]">{priced.length} product(s)</span>
                </h2>
                {pricedGroups.map(g => {
                  const prices = Array.from(new Set(g.products.map(x => x.prelaunchPrice))).filter(Boolean) as string[]
                  const alsoTemplated = tagsInBoth.has(g.tag)
                  return (
                    <section key={g.tag} className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
                      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <p className="text-sm">
                            <TagIcon className="mr-1 inline h-4 w-4" aria-hidden="true" />
                            <span className="font-mono font-bold">{g.tag}</span>
                            <span className="ml-2"><b>{g.products.length}</b> product(s)</span>
                            <span className="ml-2 font-semibold text-[var(--success-mid)]">showing {prices.map(v => inr(v)).join(' / ')}</span>
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-mid)]">
                            Real price {Array.from(new Set(g.products.map(x => inr(x.price)))).join(' / ')} — that is what checkout charges today.
                          </p>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Button variant="secondary" disabled={busy !== null}
                            onClick={() => setConfirm({ kind: 'checklist', action: 'restore-price', tag: g.tag, ids: g.products.map(x => x.id) })}
                            className="w-full sm:w-auto">
                            {groupBusy('restore-price', g.tag) ? <Spinner /> : <Eraser className="h-4 w-4" aria-hidden="true" />} Restore real price
                          </Button>
                          {alsoTemplated && (
                            <Button disabled={busy !== null}
                              onClick={() => setConfirm({
                                kind: 'checklist', action: 'end-prelaunch', tag: g.tag,
                                ids: Array.from(new Set([...g.products, ...(templatedGroups.find(t => t.tag === g.tag)?.products ?? [])].map(x => x.id))),
                              })}
                              className="w-full sm:w-auto">
                              {groupBusy('end-prelaunch', g.tag) ? <Spinner /> : <Rocket className="h-4 w-4" aria-hidden="true" />} End pre-launch
                            </Button>
                          )}
                        </div>
                      </div>
                      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                        {g.products.map(x => <ChecklistTile key={x.id} p={x} />)}
                      </ul>
                    </section>
                  )
                })}
              </section>
            )}

            {templatedGroups.length > 0 && (
              <section className="space-y-4">
                <h2 className="text-base font-bold">
                  <FileCog className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                  On the pre-launch template
                  <span className="ml-2 text-sm font-normal text-[var(--text-mid)]">{templated.length} product(s)</span>
                </h2>
                {templatedGroups.map(g => (
                  <section key={g.tag} className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
                    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-sm">
                          <TagIcon className="mr-1 inline h-4 w-4" aria-hidden="true" />
                          <span className="font-mono font-bold">{g.tag}</span>
                          <span className="ml-2"><b>{g.products.length}</b> product(s)</span>
                          <span className="ml-2 font-mono text-xs text-[var(--text-mid)]">product.pre-launch</span>
                        </p>
                        <p className="mt-1 text-xs text-[var(--text-mid)]">
                          {g.products.filter(x => x.prelaunchPrice == null).length} of these already show the real price.
                        </p>
                      </div>
                      <Button variant="secondary" disabled={busy !== null}
                        onClick={() => setConfirm({ kind: 'checklist', action: 'default-template', tag: g.tag, ids: g.products.map(x => x.id) })}
                        className="w-full sm:w-auto">
                        {groupBusy('default-template', g.tag) ? <Spinner /> : <FileCog className="h-4 w-4" aria-hidden="true" />} Switch to Default template
                      </Button>
                    </div>
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                      {g.products.map(x => <ChecklistTile key={x.id} p={x} />)}
                    </ul>
                  </section>
                ))}
              </section>
            )}
          </div>
        )
      })()}

      {view === 'surfaces' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--text-mid)]">
              Every template that follows the pre-launch price, checked against the live theme{surfaceMeta ? ` (${surfaceMeta.theme})` : ''}. A surface reading <b>missing</b> still shows the real Shopify price on its cards.
            </p>
            <button
              type="button"
              onClick={() => void loadSurfaces()}
              disabled={surfacesBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--brand-tint)]"
            >
              {surfacesBusy ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Re-check
            </button>
          </div>

          {surfaceMeta && (
            <p className="text-sm font-semibold">
              {surfaceMeta.liveCount === surfaceMeta.total
                ? <><CheckCircle2 className="mr-1.5 inline h-4 w-4 text-[var(--success-mid)]" aria-hidden="true" />All {surfaceMeta.total} surfaces live</>
                : <><AlertTriangle className="mr-1.5 inline h-4 w-4 text-[var(--warning-mid,#b45309)]" aria-hidden="true" />{surfaceMeta.liveCount} of {surfaceMeta.total} surfaces live</>}
            </p>
          )}

          {surfacesBusy && surfaces === null && <div className="py-10 text-center"><Spinner /></div>}

          {surfaces && (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)]">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="border-b border-[var(--border-soft)] text-left text-xs uppercase tracking-wide text-[var(--text-mid)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Surface</th>
                    <th className="px-4 py-3 font-semibold">Templates / pages</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {surfaces.map(s => (
                    <tr key={s.file} className="border-b border-[var(--border-soft)] last:border-0 align-top">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{s.label}</p>
                        <p className="mt-0.5 font-mono text-xs text-[var(--text-tertiary)]">{s.file}</p>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-mid)]">{s.templates.join(', ')}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${s.status === 'live' ? 'bg-[var(--success-tint,#e8f5ec)] text-[var(--success-mid)]' : 'bg-[#fdecec] text-[#b42318]'}`}>
                          {s.status === 'live' ? 'Live' : s.status === 'missing' ? 'Missing' : 'Not in theme'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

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
                  onClick={() => setConfirm({ kind: 'clear', tag: a.tag })}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--brand-tint)]"
                >
                  {busy === 'clear:' + a.tag ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Restore real price
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view === 'tool' && (
        <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
                <Download className="h-3.5 w-3.5" aria-hidden="true" /> XLSX template
              </button>
              <button type="button" onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Upload CSV/XLSX
              </button>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden
                onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = '' }} />
              <button type="button" onClick={addRow} disabled={rows.length >= MAX_ROWS}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 py-2 text-xs font-bold text-[var(--primary-foreground)] disabled:opacity-50">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add row
              </button>
            </div>
            <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-bold tabular-nums">{rows.length} / {MAX_ROWS}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-[var(--border-soft)] text-left text-xs uppercase tracking-wide text-[var(--text-mid)]">
                  <th className="py-2 pr-2 font-semibold">#</th>
                  <th className="py-2 pr-2 font-semibold">Style tag</th>
                  <th className="py-2 pr-2 font-semibold">Launch price (₹)</th>
                  <th className="py-2 pr-2 font-semibold">Compare-at (₹)</th>
                  <th className="py-2 pr-2 font-semibold">Products</th>
                  <th className="py-2 font-semibold"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className="border-b border-[var(--border-soft)] last:border-b-0">
                    <td className="py-2 pr-2 text-xs text-[var(--text-mid)]">{i + 1}</td>
                    <td className="py-2 pr-2">
                      <input value={r.tag} onChange={e => setRow(r.id, { tag: e.target.value.toUpperCase(), count: null })}
                        placeholder="SMCHS" className={`${inputClass} w-28 font-mono uppercase`} />
                    </td>
                    <td className="py-2 pr-2">
                      <input value={r.price} onChange={e => setRow(r.id, { price: e.target.value.replace(/[^\d.]/g, '') })}
                        placeholder="999" inputMode="decimal" className={`${inputClass} w-24`} />
                    </td>
                    <td className="py-2 pr-2">
                      <input value={r.compareAt} onChange={e => setRow(r.id, { compareAt: e.target.value.replace(/[^\d.]/g, '') })}
                        placeholder="2399" inputMode="decimal" className={`${inputClass} w-24`} />
                    </td>
                    <td className="py-2 pr-2">
                      <button type="button" onClick={() => previewRow(r)} disabled={loading !== null}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${previews[r.tag.trim()] ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]' : 'border-[var(--border-soft)] hover:bg-[var(--bg-muted)]'}`}>
                        {loading === r.tag.trim() ? <Spinner /> : <Search className="h-3.5 w-3.5" aria-hidden="true" />}
                        {r.count != null ? `${r.count}` : 'Preview'}
                      </button>
                    </td>
                    <td className="py-2 text-right">
                      <button type="button" onClick={() => removeRow(r.id)} disabled={rows.length <= 1}
                        aria-label="Remove row"
                        className="rounded-lg p-1.5 text-[var(--text-mid)] hover:bg-[var(--bg-muted)] hover:text-[var(--danger,#b42318)] disabled:opacity-40">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[var(--text-mid)]">
              Display-only: checkout keeps charging the real Shopify price. Add up to {MAX_ROWS} tags by hand; use the template for bulk.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="secondary" onClick={previewAll} disabled={loading !== null || busy !== null} className="w-full sm:w-auto">
                {loading === '__all__' ? <Spinner /> : <Layers className="h-4 w-4" aria-hidden="true" />} Preview all
              </Button>
              <Button onClick={() => setConfirm({ kind: 'apply-all' })} disabled={validRows.length === 0 || busy !== null} className="w-full sm:w-auto">
                {busy === 'apply-all' ? <Spinner /> : null} {applyLabel}
              </Button>
            </div>
          </div>
        </section>
      )}

      {view === 'tool' && Object.keys(previews).length > 0 && (
        <div className="space-y-5">
          {rows.filter(r => previews[r.tag.trim()]).map(r => {
            const t = r.tag.trim()
            const list = previews[t]
            const liveCount = list.filter(p2 => p2.prelaunchPrice != null).length
            const types = Array.from(new Set(list.map(p2 => p2.productType).filter(Boolean)))
            const willPrice = Number(r.price) > 0 ? Number(r.price) : null
            const willCmp = r.compareAt !== '' && Number(r.compareAt) > Number(r.price) ? Number(r.compareAt) : null
            return (
              <section key={t} className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm">
                      <TagIcon className="mr-1 inline h-4 w-4" aria-hidden="true" />
                      <span className="font-mono font-bold">{t}</span>
                      <span className="ml-2"><b>{list.length}</b> product(s)</span>
                      {liveCount > 0 && (
                        <span className="ml-2 text-[var(--success-mid)]">
                          <CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden="true" />{liveCount} live
                        </span>
                      )}
                    </p>
                    {types.length > 0 && (
                      <p className="mt-1 text-xs text-[var(--text-mid)]">
                        <Layers className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                        {types.join(' · ')}
                      </p>
                    )}
                  </div>
                  {liveCount > 0 && (
                    <Button variant="secondary" onClick={() => setConfirm({ kind: 'clear', tag: t })} disabled={busy !== null} className="w-full sm:w-auto">
                      <Eraser className="h-4 w-4" aria-hidden="true" /> Restore real price
                    </Button>
                  )}
                </div>

                {list.length === 0 ? (
                  <EmptyState title="No products" hint={`Nothing carries the tag "${t}".`} />
                ) : (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {list.map(p2 => (
                      <li key={p2.id} className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)]">
                        <a href={`https://saadaa.in/products/${p2.handle}`} target="_blank" rel="noreferrer"
                          className="relative block aspect-[3/4] w-full overflow-hidden bg-[var(--bg-muted)]">
                          {p2.image && <img src={p2.image} alt={p2.title} className="h-full w-full object-cover" loading="lazy" />}
                          <span className={`absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${p2.status === 'ACTIVE' ? 'bg-[var(--success-bg,#e8f5ee)] text-[var(--success-mid)]' : 'bg-[var(--bg-muted)] text-[var(--text-mid)]'}`}>
                            {p2.status}
                          </span>
                        </a>
                        <div className="flex flex-1 flex-col gap-1 p-2.5">
                          <p className="line-clamp-2 text-xs font-semibold leading-snug sm:text-[13px]">{p2.title}</p>
                          <p className="text-[11px] text-[var(--text-mid)]">{p2.totalInventory} in stock</p>
                          <p className="mt-auto pt-1 text-sm font-bold">
                            {inr(p2.price)}
                            {p2.compareAt && Number(p2.compareAt) > Number(p2.price) && (
                              <s className="ml-1 text-[11px] font-normal text-[var(--text-tertiary)]">{inr(p2.compareAt)}</s>
                            )}
                          </p>
                          {p2.prelaunchPrice ? (
                            <p className="rounded-md bg-[var(--success-bg,#e8f5ee)] px-1.5 py-1 text-[11px] font-bold text-[var(--success-mid)]">
                              LIVE {inr(p2.prelaunchPrice)}
                              {p2.prelaunchCompare && <s className="ml-1 font-normal opacity-70">{inr(p2.prelaunchCompare)}</s>}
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
            )
          })}
        </div>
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
        title={
          confirm?.kind === 'apply-all' ? 'Apply pre-launch prices?'
            : confirm?.kind === 'checklist'
              ? (confirm.action === 'restore-price' ? 'Restore real price?'
                : confirm.action === 'default-template' ? 'Switch to the default template?'
                : 'End the pre-launch?')
              : 'Restore real price?'
        }
      >
        {confirm?.kind === 'checklist' ? (
          <div className="text-sm">
            <p>
              This writes to Shopify for <span className="font-mono font-bold">{confirm.tag}</span> — {confirm.ids.length} product(s):
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {confirm.action !== 'default-template' && (
                <li>the pre-launch display price is deleted — the storefront goes back to the real Shopify price instantly.</li>
              )}
              {confirm.action !== 'restore-price' && (
                <li>the PDP moves to the <b>default</b> product template — countdown and notify-me go, add-to-cart comes back.</li>
              )}
            </ul>
          </div>
        ) : confirm?.kind === 'apply-all' ? (
          <div className="text-sm">
            <p>This writes to Shopify — display prices only, checkout keeps charging the real price:</p>
            <ul className="mt-2 space-y-1">
              {validRows.map(r => (
                <li key={r.id} className="flex items-center gap-2">
                  <span className="font-mono font-bold">{r.tag.trim()}</span>
                  <span>{inr(r.price)}</span>
                  {r.compareAt && <s className="text-xs text-[var(--text-tertiary)]">{inr(r.compareAt)}</s>}
                  {r.count != null && <span className="text-xs text-[var(--text-mid)]">{r.count} products</span>}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm">
            This removes the pre-launch display price from all products tagged <span className="font-mono">{confirm?.kind === 'clear' ? confirm.tag : ''}</span> — the storefront goes back to real prices instantly.
          </p>
        )}
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button onClick={() => {
            if (!confirm) return
            if (confirm.kind === 'apply-all') return applyAll()
            if (confirm.kind === 'checklist') return runChecklist(confirm.action, confirm.tag, confirm.ids)
            return clearTag(confirm.tag)
          }}>
            {confirm?.kind === 'apply-all' ? applyLabel
              : confirm?.kind === 'checklist'
                ? (confirm.action === 'restore-price' ? 'Restore real price'
                  : confirm.action === 'default-template' ? 'Switch to Default'
                  : 'End pre-launch')
                : 'Restore real price'}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
