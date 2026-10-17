'use client'

import { Suspense } from 'react'
import { useUrlParam } from '@/lib/use-url-param'

import { useState, useEffect, useCallback, useRef } from 'react'
import * as XLSX from 'xlsx'
import { Search, Tag as TagIcon, Eraser, CheckCircle2, History, RotateCcw, Plus, Trash2, Download, Upload, Layers, AlertTriangle, FileCog, Rocket, Home, Plus as PlusIcon, X, ImagePlus, Eye, EyeOff, Menu as MenuIcon } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { Tag } from '@/components/ui/Tag'
import { groupByTag, STYLE_TAG } from '@/lib/prelaunch'
import { type NavDraft, type NavNode } from '@/lib/nav-entries'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { convertToWebP } from '@/lib/image-webp'
import { type Countdown } from '@/lib/countdowns'
import { Glyph, PageHero, StickyTabs, type GlyphKind } from '@/components/kit'
import { HistoryButton } from '@/components/history/HistoryButton'
import { cdnImg } from '@/lib/cdn'
import LaunchTagsPanel from '@/components/launch-tags/LaunchTagsPanel'
import '@/components/g2/g2.css'

type CdRow = Countdown & { page: string }
type CdEdit = { start: string; end: string; hours: string }
const cdKey = (c: CdRow) => c.file + '#' + c.key
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const todayNoonIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10) + 'T12:00'  // IST wall clock via the UTC getters
const fmtIST = (local: string | null) => local ? local.replace('T', ' ') : '—'
/** What the storefront timer shows right now for a window (mirrors the engines' eaState). */
function cdPhase(c: { start: string | null; end: string | null; hours: number | null }): { text: string; tone: 'live' | 'pre' | 'over' } {
  const ms = (l: string) => new Date(l + ':00+05:30').getTime()
  const left = (t: number) => { const m = Math.max(0, Math.round((t - Date.now()) / 60000)); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` }
  if (!c.end) return { text: 'No end set', tone: 'over' }
  const now = Date.now(), end = ms(c.end)
  if (now >= end) return { text: 'Ended — hidden', tone: 'over' }
  if (c.start && now < ms(c.start)) return { text: `Starts in ${left(ms(c.start))}`, tone: 'pre' }
  let cycleEnd = end
  if (c.start && c.hours) cycleEnd = Math.min(end, ms(c.start) + (Math.floor((now - ms(c.start)) / (c.hours * 3600000)) + 1) * c.hours * 3600000)
  return { text: `Live · ${left(cycleEnd)} on the timer`, tone: 'live' }
}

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

/** Hero art: one real product, its launch price (live, or the last one applied) vs its real price. */
interface HeroSample { p: TaggedProduct; tag: string; price: string | null; cmp: string | null; live: boolean }

type MainView = 'tool' | 'checklist' | 'code' | 'surfaces' | 'countdown' | 'launch-tags'
const MAIN_TABS: [MainView, string, GlyphKind][] = [
  ['tool', 'Pricing tool', 'tag'],
  ['checklist', 'Pre-launch checklist', 'clipboard'],
  ['countdown', 'Countdown', 'alarm'],
  ['launch-tags', 'Launch tags', 'calendar'],
  ['surfaces', 'Templates', 'layers'],
  ['code', 'Theme changes', 'log'],
]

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

const inputClass = 'k-field !min-h-[42px] !rounded-[12px] !px-2.5 !text-sm'

const rowValid = (r: Row) =>
  r.tag.trim() !== '' && Number(r.price) > 0 && (r.compareAt === '' || Number(r.compareAt) > Number(r.price))

interface SurfaceRow {
  file: string
  label: string
  kind: 'section' | 'snippet'
  templates: string[]
  status: 'live' | 'off' | 'missing' | 'absent'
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

interface HomePill {
  sectionId: string
  blockId: string
  title: string
  gender: 'women' | 'men' | 'both'
  showAll: boolean
  disabled: boolean
  codes: string[]
}

function ChecklistTile({ p, picked, onPick }: { p: ChecklistProduct; picked: boolean; onPick: () => void }) {
  return (
    <li className={`flex flex-col overflow-hidden rounded-2xl border bg-[var(--k-paper)] ${picked ? 'border-[var(--k-y-line)] ring-[3px] ring-[var(--k-halo)]' : 'border-[var(--k-line-2)]'}`}>
      <div className="relative">
      <a href={`https://saadaa.in/products/${p.handle}`} target="_blank" rel="noreferrer"
        className="relative block aspect-[3/4] w-full overflow-hidden bg-[#F6F1E7]">
        {p.image && <img src={cdnImg(p.image, 160)} alt={p.title} className="h-full w-full object-contain" loading="lazy" />}
        <span className={`absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${p.status === 'ACTIVE' ? 'bg-[var(--success-bg,#e8f5ee)] text-[var(--success-mid)]' : 'bg-[var(--bg-muted)] text-[var(--text-mid)]'}`}>
          {p.status}
        </span>
      </a>
      <label className="absolute right-1.5 top-1.5 cursor-pointer rounded-md bg-[var(--bg-white)]/90 p-1 shadow-sm">
        <input type="checkbox" checked={picked} onChange={onPick} className="block h-4 w-4 accent-[var(--brand)]" />
        <span className="sr-only">Select {p.title}</span>
      </label>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        <p className="text-xs font-semibold leading-snug sm:text-[13px]">{p.title}</p>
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

function PrelaunchPricingScreen() {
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
    | { kind: 'home'; action: 'add' | 'remove'; tag: string; pills: string[] }
    | { kind: 'countdown'; row: CdRow; edit: CdEdit }
    | null
  >(null)
  const [countdowns, setCountdowns] = useState<CdRow[] | null>(null)
  const [cdMeta, setCdMeta] = useState<{ theme: string; errors: string[] } | null>(null)
  const [cdBusy, setCdBusy] = useState(false)
  const [cdSaving, setCdSaving] = useState<string | null>(null)
  const [cdEdits, setCdEdits] = useState<Record<string, CdEdit>>({})
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [active, setActive] = useState<HistoryEntry[]>([])
  // The active tab lives in the URL, so refresh, Back and the sidebar link all land on the tab
  // you were on rather than snapping to the first one.
  const [viewParam, setView] = useUrlParam('view', 'tool')
  const view = (MAIN_TABS.some(([id]) => id === viewParam) ? viewParam : 'tool') as MainView
  // Style code just taken out of pre-launch: offer its launch-list entry (order tag + NEW LAUNCH label).
  const [launchOffer, setLaunchOffer] = useState<string | null>(null)
  const [launchPrefill, setLaunchPrefill] = useState<string[] | null>(null)
  const clearPrefill = useCallback(() => setLaunchPrefill(null), [])
  const [surfaces, setSurfaces] = useState<SurfaceRow[] | null>(null)
  const [surfaceMeta, setSurfaceMeta] = useState<{ theme: string; liveCount: number; total: number } | null>(null)
  const [surfacesBusy, setSurfacesBusy] = useState(false)
  const [surfaceToggling, setSurfaceToggling] = useState<string | null>(null)
  const [checklist, setChecklist] = useState<ChecklistProduct[] | null>(null)
  const [checkCounts, setCheckCounts] = useState<ChecklistCounts | null>(null)
  const [checkBusy, setCheckBusy] = useState(false)
  const [homePills, setHomePills] = useState<HomePill[] | null>(null)
  const [checkView, setCheckView] = useState<'price' | 'template' | 'home' | 'nav'>('price')
  const [navDrafts, setNavDrafts] = useState<NavDraft[] | null>(null)
  const [navTree, setNavTree] = useState<NavNode[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [heroSample, setHeroSample] = useState<HeroSample | null>(null)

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

  // Flip one surface's override on/off — renames the metafield key inside the live theme file.
  const toggleSurface = useCallback(async (s: SurfaceRow) => {
    const on = s.status !== 'live'
    setSurfaceToggling(s.file)
    try {
      const res = await fetch('/api/shopify/prelaunch-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: s.file, on }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Toggle failed')
      setSurfaces(rows => rows ? rows.map(r => (r.file === s.file ? { ...r, status: json.status } : r)) : rows)
      setSurfaceMeta(m => m ? { ...m, liveCount: m.liveCount + (json.status === 'live' ? 1 : -1) } : m)
      toast.show(`${s.label} — pre-launch price ${on ? 'enabled' : 'disabled'}`, { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Toggle failed', { tone: 'error' })
    } finally {
      setSurfaceToggling(null)
    }
  }, [toast])

  const loadCountdowns = useCallback(async () => {
    setCdBusy(true)
    try {
      const res = await fetch('/api/shopify/countdowns')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      setCountdowns(json.countdowns as CdRow[])
      setCdMeta({ theme: json.theme, errors: json.errors ?? [] })
      setCdEdits({})
    } catch {
      toast.show('Could not read the live theme', { tone: 'error' })
    } finally {
      setCdBusy(false)
    }
  }, [toast])

  // Write one window back into its live template file (section settings or the block's script).
  const runCountdown = useCallback(async (row: CdRow, edit: CdEdit) => {
    setConfirm(null)
    const k = cdKey(row)
    setCdSaving(k)
    try {
      const res = await fetch('/api/shopify/countdowns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: row.file, key: row.key,
          start: edit.start || null, end: edit.end || null,
          hours: row.hours !== null && edit.hours !== '' ? Number(edit.hours) : null,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Save failed')
      setCountdowns(rows => rows ? rows.map(r => (cdKey(r) === k ? json.countdown as CdRow : r)) : rows)
      setCdEdits(e => { const n = { ...e }; delete n[k]; return n })
      toast.show(`${row.page} — countdown now ends ${fmtIST(json.countdown.end)} IST`, { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Save failed', { tone: 'error' })
    } finally {
      setCdSaving(null)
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
      const home = await fetch('/api/shopify/prelaunch-home').then(r => r.json())
      if (home.pills) setHomePills(home.pills as HomePill[])
      const nav = await fetch('/api/shopify/prelaunch-nav').then(r => r.json())
      if (nav.drafts) setNavDrafts(nav.drafts as NavDraft[])
      if (nav.tree) setNavTree(nav.tree as NavNode[])
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the checklist', { tone: 'error' })
    } finally {
      setCheckBusy(false)
    }
  }, [toast])

  const runHome = async (action: 'add' | 'remove', tag: string) => {
    setConfirm(null)
    setBusy('home:' + action + ':' + tag)
    try {
      const res = await fetch('/api/shopify/prelaunch-home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, tag }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')
      setHomePills(json.pills as HomePill[])
      toast.show(`${tag}: ${action === 'add' ? 'added to' : 'removed from'} ${json.changed.length} pill(s)`, { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const runNav = async (body: object, busyKey: string) => {
    setBusy(busyKey)
    try {
      const res = await fetch('/api/shopify/prelaunch-nav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')
      if (json.drafts) setNavDrafts(json.drafts as NavDraft[])
      if (json.tree) setNavTree(json.tree as NavNode[])
      toast.show(json.note ?? 'Saved', { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const uploadNavImage = async (id: string, file: File) => {
    // Same pipeline as the Images tab: everything becomes a compact .webp before it leaves the browser.
    let blob: Blob = file
    let filename = file.name
    try {
      const converted = await convertToWebP(file)
      blob = converted.blob
      filename = converted.filename
    } catch {
      toast.show('Could not read that image', { tone: 'error' })
      return
    }
    const base64 = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(new Error('Could not read that file'))
      r.readAsDataURL(blob)
    })
    await runNav({ action: 'image', id, filename, mimeType: 'image/webp', base64 }, `nav:image:${id}`)
  }

  const runChecklist = async (action: ChecklistAction, tag: string, ids: string[]) => {
    setConfirm(null)
    setBusy('checklist:' + action + ':' + tag)
    try {
      const res = await fetch('/api/shopify/prelaunch-checklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ids, tag: STYLE_TAG.test(tag) ? tag : undefined }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')
      toast.show(
        action === 'restore-price' ? `${tag}: real price restored on ${json.count} product(s)`
          : action === 'default-template' ? `${tag}: ${json.count} product(s) back on the default template`
          : `${tag}: pre-launch ended on ${json.count} product(s)`,
        { tone: 'success' })
      if (action === 'end-prelaunch' && STYLE_TAG.test(tag)) setLaunchOffer(tag.toUpperCase())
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
  useEffect(() => { if (view === 'countdown' && countdowns === null && !cdBusy) void loadCountdowns() }, [view, countdowns, cdBusy, loadCountdowns])

  // Hero art: one real product that carries a live launch price — what the site shows vs what
  // checkout charges. Taken from a preview on screen, else read once for the first live tag.
  const livePreview = Object.values(previews).flat().find(x => x.image && x.prelaunchPrice)
  const hero: HeroSample | null = livePreview
    ? { p: livePreview, tag: '', price: livePreview.prelaunchPrice, cmp: livePreview.prelaunchCompare, live: true }
    : heroSample
  // No preview on screen: read the first live tag once — or, with nothing live, the last tag applied.
  const heroEntry = active[0] ?? history.find(h => h.action === 'apply') ?? null
  useEffect(() => {
    if (heroSample || !heroEntry) return
    let on = true
    fetch(`/api/shopify/prelaunch-pricing?tag=${encodeURIComponent(heroEntry.tag)}`)
      .then(r => r.json())
      .then(j => {
        const list = ((j.products ?? []) as TaggedProduct[]).filter(x => x.image)
        const p = list.find(x => x.prelaunchPrice) ?? list[0]
        if (on && p) setHeroSample({ p, tag: heroEntry.tag, price: p.prelaunchPrice ?? heroEntry.price ?? null, cmp: p.prelaunchPrice ? p.prelaunchCompare : heroEntry.compareAt ?? null, live: !!p.prelaunchPrice })
      })
      .catch(() => {})
    return () => { on = false }
  }, [heroEntry, heroSample])
  const heroProduct = hero?.p ?? null

  const heroArt = heroProduct ? (
    <figure className="m-0 ml-auto flex w-full max-w-[420px] flex-col gap-2" aria-label={`${heroProduct.title}: ${hero?.live ? 'shows' : `last launch (${hero?.tag}) showed`} ${inr(hero?.price ?? null)} on the site; checkout charges the real ${inr(heroProduct.price)}`}>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cdnImg(heroProduct.image, 140)} alt={heroProduct.title} className="g2-photo aspect-[3/4] w-[34%] max-w-[140px] shrink-0" />
        <svg width="28" height="96" viewBox="0 0 28 96" fill="none" className="hidden shrink-0 sm:block" aria-hidden="true">
          <path className="k-draw" pathLength={1} d="M2 24 H26 M2 72 H26" stroke="var(--k-sand)" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <div className="flex min-w-0 flex-1 flex-col gap-[10px]">
          <div className="rounded-2xl border border-[#F0D98A] bg-[var(--k-cream-3)] px-[14px] py-3 shadow-[0_14px_26px_-20px_rgba(140,90,43,.6)]">
            <span className="k-cap block !text-[10px]">{hero?.live ? 'Shown on the site' : `Last launch price · ${hero?.tag}`}</span>
            <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="text-[26px] font-extrabold tabular-nums">{inr(hero?.price ?? null)}</span>
              {hero?.cmp && <s className="text-[13px] text-[var(--k-mute-2)]">{inr(hero.cmp)}</s>}
            </span>
          </div>
          <div className="rounded-2xl border border-[var(--k-line)] bg-[var(--k-paper)] px-[14px] py-3 shadow-[0_14px_26px_-20px_rgba(140,90,43,.5)]">
            <span className="k-cap block !text-[10px]">Charged at checkout</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2">
              <span className="text-[26px] font-extrabold tabular-nums">{inr(heroProduct.price)}</span>
              <span className="text-[11.5px] font-bold text-[var(--k-green)]">real price</span>
            </span>
          </div>
        </div>
      </div>
      <figcaption className="text-[12px] font-semibold leading-snug text-[var(--k-ink-3)]">{heroProduct.title}</figcaption>
    </figure>
  ) : undefined

  const validRows = rows.filter(rowValid)
  const applyLabel = validRows.length > 1 ? `Apply all (${validRows.length} tags)` : 'Apply'

  return (
    <div className="space-y-6">

      <PageHero
        glyph="tag"
        kicker="Catalog · Pre-launch"
        title="Pre-launch pricing"
        count={active.length > 0 ? `${active.length} live` : undefined}
        text="Show a launch price by style tag on cards, collections and the price list — while checkout keeps charging the real Shopify price. Plus everything else a launch touches."
        actions={<HistoryButton area="prelaunch" title="Pre-Launch history" />}
        art={heroArt}
      />

      <StickyTabs
        label="Pre-launch tools"
        value={view}
        onChange={id => setView(id)}
        items={MAIN_TABS.map(([id, label, glyph]) => ({
          id,
          label: <><Glyph kind={glyph} size={18} />{label}</>,
        }))}
      />

      {view === 'checklist' && (() => {
        const priced = (checklist ?? []).filter(p => p.prelaunchPrice != null)
        const templated = (checklist ?? []).filter(p => p.templateSuffix === 'pre-launch')
        const pricedGroups = groupByTag(priced)
        const templatedGroups = groupByTag(templated)
        const drift = (checkCounts?.pricedNotTemplated ?? 0) + (checkCounts?.templatedNotPriced ?? 0)
        const livePills = (homePills ?? []).filter(p => !p.disabled)
        const pillsFor = (tag: string) => livePills.filter(p => p.codes.includes(tag))
        const groupBusy = (action: ChecklistAction, tag: string) => busy === 'checklist:' + action + ':' + tag
        const homeBusy = (action: 'add' | 'remove', tag: string) => busy === 'home:' + action + ':' + tag

        const groups = checkView === 'price' ? pricedGroups : templatedGroups
        const bulkAction: ChecklistAction = checkView === 'price' ? 'restore-price' : 'default-template'
        const selectedIds = [...selected]
        const toggle = (id: string) =>
          setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
        const toggleGroup = (g: { products: ChecklistProduct[] }) =>
          setSelected(s => {
            const n = new Set(s)
            const all = g.products.every(p => n.has(p.id))
            g.products.forEach(p => (all ? n.delete(p.id) : n.add(p.id)))
            return n
          })

        return (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="max-w-3xl text-sm text-[var(--text-mid)]">
                Everything a pre-launch leaves behind, read live from Shopify. A launch turns on three things —
                the <b>display price</b>, the <b>pre-launch PDP template</b>, and its <b>place on the home page</b> —
                and ending one means undoing all three. Archived products are hidden.
              </p>
              <button
                type="button"
                onClick={() => void loadChecklist()}
                disabled={checkBusy || busy !== null}
                className="k-btn"
              >
                {checkBusy ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Re-check
              </button>
            </div>

            {launchOffer && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--k-y-line)] bg-[var(--k-cream-3)] px-4 py-3 text-sm">
                <p>
                  <Rocket className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                  <span className="font-mono font-bold">{launchOffer}</span> is launched. Add it to the launch list so its orders get
                  the launch tag for 30 days and the product photo shows <b>NEW LAUNCH</b> for 7?
                </p>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setLaunchOffer(null)}>Not now</Button>
                  <Button size="sm" onClick={() => { setLaunchPrefill([launchOffer]); setLaunchOffer(null); setView('launch-tags') }}>
                    Add to launch tags
                  </Button>
                </div>
              </div>
            )}

            {checkCounts && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {([
                  ['Price applied', checkCounts.priced, 'tag'],
                  ['On pre-launch template', checkCounts.templated, 'layers'],
                  ['Priced, normal template', checkCounts.pricedNotTemplated, 'clipboard'],
                  ['Pre-launch template, real price', checkCounts.templatedNotPriced, 'alert'],
                ] as const).map(([label, n, glyph], i) => (
                  <div key={label} className={`k-panel k-hl flex items-center gap-3 !p-[14px] ${i > 1 && n > 0 ? '!border-[var(--warning-mid,#b45309)] !bg-[var(--warning-bg,#fef6e7)]' : ''}`}>
                    <span className="k-chip max-sm:!hidden"><Glyph kind={glyph} size={22} /></span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-2xl font-extrabold tabular-nums leading-none">{n}</span>
                      <span className="text-xs font-semibold text-[var(--k-mute)]">{label}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {drift > 0 && (
              <p className="rounded-xl border border-[var(--warning-mid,#b45309)] bg-[var(--warning-bg,#fef6e7)] px-3 py-2 text-sm">
                <AlertTriangle className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                {drift} product(s) have only half a pre-launch left on them — a price without the template, or a
                template without the price. The two tabs below list them separately so the gap is visible.
              </p>
            )}

            {checkBusy && checklist === null && <div className="py-10 text-center"><Spinner /></div>}

            {checklist !== null && (
              <div className="k-tabs !static sm:w-fit" role="group" aria-label="Checklist sections">
                {([
                  ['price', 'Restore pre-launch price', priced.length],
                  ['template', 'Switch to default template', templated.length],
                  ['home', 'Home page', livePills.length],
                  ['nav', 'Drawer menu', (navDrafts ?? []).length],
                ] as const).map(([id, label, n]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { setCheckView(id); setSelected(new Set()) }}
                    aria-pressed={checkView === id}
                    className={checkView === id ? 'k-tab on' : 'k-tab'}
                  >
                    {id === 'price' ? <Eraser className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
                    {id === 'template' ? <FileCog className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
                    {id === 'home' ? <Home className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
                    {id === 'nav' ? <MenuIcon className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> : null}
                    {label}
                    <span className="text-xs font-normal opacity-75">{n}</span>
                  </button>
                ))}
              </div>
            )}

            {checklist !== null && checkView !== 'home' && checkView !== 'nav' && groups.length === 0 && (
              <EmptyState
                title={checkView === 'price' ? 'No pre-launch price live' : 'Nothing on the pre-launch template'}
                hint="Nothing to undo on this tab."
              />
            )}

            {/* Bulk bar — selection is per tab, so the action it offers is never ambiguous. */}
            {checkView !== 'home' && checkView !== 'nav' && selected.size > 0 && (
              <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 k-panel !px-4 !py-3 shadow-lg">
                <p className="text-sm font-semibold">
                  {selected.size} product(s) selected
                  <button type="button" onClick={() => setSelected(new Set())}
                    className="ml-3 text-xs font-normal text-[var(--text-mid)] underline">Clear</button>
                </p>
                <Button disabled={busy !== null}
                  onClick={() => setConfirm({ kind: 'checklist', action: bulkAction, tag: `${selected.size} selected`, ids: selectedIds })}>
                  {busy?.startsWith('checklist:') ? <Spinner /> : bulkAction === 'restore-price'
                    ? <Eraser className="h-4 w-4" aria-hidden="true" />
                    : <FileCog className="h-4 w-4" aria-hidden="true" />}
                  {bulkAction === 'restore-price' ? 'Restore real price' : 'Switch to Default template'}
                </Button>
              </div>
            )}

            <div className={checkView === 'home' || checkView === 'nav' ? 'contents' : 'grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3'}>
            {checkView !== 'home' && checkView !== 'nav' && groups.map(g => {
              const allPicked = g.products.every(p => selected.has(p.id))
              const prices = Array.from(new Set(g.products.map(x => x.prelaunchPrice))).filter(Boolean) as string[]
              const alsoTemplated = templatedGroups.some(t => t.tag === g.tag)
              const onHome = pillsFor(g.tag)
              return (
                <section key={g.tag} className="k-panel">
                  <div className="mb-3 flex flex-col gap-3">
                    <div>
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" checked={allPicked} onChange={() => toggleGroup(g)}
                          className="h-4 w-4 accent-[var(--brand)]" />
                        <TagIcon className="h-4 w-4" aria-hidden="true" />
                        <span className="font-mono font-bold">{g.tag}</span>
                        <span><b>{g.products.length}</b> product(s)</span>
                        {checkView === 'price' && prices.length > 0 && (
                          <span className="font-semibold text-[var(--success-mid)]">showing {prices.map(v => inr(v)).join(' / ')}</span>
                        )}
                      </label>
                      {checkView === 'price' ? (
                        <p className="mt-1 text-xs text-[var(--text-mid)]">
                          Real price {Array.from(new Set(g.products.map(x => inr(x.price)))).join(' / ')} — that is what checkout charges today.
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-[var(--text-mid)]">
                          <span className="font-mono">product.pre-launch</span> — {g.products.filter(x => x.prelaunchPrice == null).length} of these already show the real price.
                        </p>
                      )}
                      {homePills && (
                        <p className="mt-1 text-xs">
                          <Home className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                          {onHome.length === 0
                            ? <span className="text-[var(--warning-mid,#b45309)]">Not on the home page</span>
                            : <span className="text-[var(--text-mid)]">On the home page in {onHome.length} pill(s): {Array.from(new Set(onHome.map(p => p.title))).join(', ')}</span>}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {checkView === 'price' ? (
                        <Button variant="secondary" disabled={busy !== null}
                          onClick={() => setConfirm({ kind: 'checklist', action: 'restore-price', tag: g.tag, ids: g.products.map(x => x.id) })}
                          className="flex-1">
                          {groupBusy('restore-price', g.tag) ? <Spinner /> : <Eraser className="h-4 w-4" aria-hidden="true" />} Restore real price
                        </Button>
                      ) : (
                        <Button variant="secondary" disabled={busy !== null}
                          onClick={() => setConfirm({ kind: 'checklist', action: 'default-template', tag: g.tag, ids: g.products.map(x => x.id) })}
                          className="flex-1">
                          {groupBusy('default-template', g.tag) ? <Spinner /> : <FileCog className="h-4 w-4" aria-hidden="true" />} Switch to Default
                        </Button>
                      )}
                      {checkView === 'price' && alsoTemplated && (
                        <Button disabled={busy !== null}
                          onClick={() => setConfirm({
                            kind: 'checklist', action: 'end-prelaunch', tag: g.tag,
                            ids: Array.from(new Set([...g.products, ...(templatedGroups.find(t => t.tag === g.tag)?.products ?? [])].map(x => x.id))),
                          })}
                          className="flex-1">
                          {groupBusy('end-prelaunch', g.tag) ? <Spinner /> : <Rocket className="h-4 w-4" aria-hidden="true" />} End pre-launch
                        </Button>
                      )}
                    </div>
                  </div>
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {g.products.map(x => (
                      <ChecklistTile key={x.id} p={x} picked={selected.has(x.id)} onPick={() => toggle(x.id)} />
                    ))}
                  </ul>
                </section>
              )
            })}
            </div>

            {checkView === 'home' && (
              <div className="space-y-5">
                <p className="text-sm text-[var(--text-mid)]">
                  A style code in a pill&apos;s tag list is what puts the drop on the home page grid. Adding one reads the
                  products&apos; own Women/Men and Topwear/Bottomwear tags to pick the matching pills, badges it <b>NEW</b>,
                  and caps it to one card on any pill that expands every colour.
                </p>

                {pricedGroups.length > 0 && (
                  <section className="k-panel">
                    <p className="mb-3 text-sm font-semibold">This launch&apos;s style codes</p>
                    <ul className="divide-y divide-[var(--border-soft)]">
                      {pricedGroups.map(g => {
                        const onHome = pillsFor(g.tag)
                        return (
                          <li key={g.tag} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div>
                              <p className="text-sm">
                                <span className="font-mono font-bold">{g.tag}</span>
                                <span className="ml-2 text-[var(--text-mid)]">{g.products.length} product(s)</span>
                              </p>
                              <p className="mt-0.5 text-xs">
                                {onHome.length === 0
                                  ? <span className="text-[var(--warning-mid,#b45309)]">Not on the home page</span>
                                  : <span className="text-[var(--text-mid)]">{Array.from(new Set(onHome.map(p => p.title))).join(', ')}</span>}
                              </p>
                            </div>
                            {onHome.length === 0 ? (
                              <Button variant="secondary" disabled={busy !== null}
                                onClick={() => setConfirm({ kind: 'home', action: 'add', tag: g.tag, pills: [] })}>
                                {homeBusy('add', g.tag) ? <Spinner /> : <PlusIcon className="h-4 w-4" aria-hidden="true" />} Add to home page
                              </Button>
                            ) : (
                              <Button variant="secondary" disabled={busy !== null}
                                onClick={() => setConfirm({ kind: 'home', action: 'remove', tag: g.tag, pills: Array.from(new Set(onHome.map(p => p.title))) })}>
                                {homeBusy('remove', g.tag) ? <Spinner /> : <X className="h-4 w-4" aria-hidden="true" />} Remove from home page
                              </Button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )}

                {livePills.length > 0 && (
                  <div className="k-panel overflow-x-auto !p-0">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead className="border-b border-[var(--border-soft)] text-left text-xs uppercase tracking-wide text-[var(--text-mid)]">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Pill</th>
                          <th className="px-4 py-3 font-semibold">View</th>
                          <th className="px-4 py-3 font-semibold">Codes</th>
                          <th className="px-4 py-3 font-semibold">This launch</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-soft)]">
                        {livePills.map(p => {
                          const mine = pricedGroups.map(g => g.tag).filter(t => p.codes.includes(t))
                          return (
                            <tr key={p.sectionId + p.blockId}>
                              <td className="px-4 py-2.5 font-semibold">
                                {p.title}
                                {p.showAll && <span className="ml-2 text-[11px] font-normal text-[var(--text-mid)]">all colours per tag</span>}
                              </td>
                              <td className="px-4 py-2.5 text-xs text-[var(--text-mid)]">{p.gender === 'both' ? 'Both' : p.gender === 'women' ? 'Women' : 'Men'}</td>
                              <td className="px-4 py-2.5 tabular-nums text-[var(--text-mid)]">{p.codes.length}</td>
                              <td className="px-4 py-2.5">
                                {mine.length === 0
                                  ? <span className="text-xs text-[var(--text-tertiary)]">—</span>
                                  : mine.map(t => <Tag key={t} tone="success" className="mr-1 font-mono">{t}</Tag>)}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
            {checkView === 'nav' && (
              <div className="space-y-5">
                <p className="text-sm text-[var(--text-mid)]">
                  The drawer menu behind the hamburger — <b>SHOP WOMEN › All Tops</b> and its siblings. A queued
                  entry is a <b>draft here only</b>: it is not in the theme at all, so nothing reaches the
                  storefront until someone sets the group, checks the wording, adds the image and hits{' '}
                  <b>Add to menu</b>. That writes the real menu item; <b>Remove from menu</b> takes it back out.
                </p>

                {pricedGroups.length > 0 && (
                  <section className="k-panel">
                    <p className="mb-3 text-sm font-semibold">Queue this launch&apos;s codes</p>
                    <ul className="divide-y divide-[var(--border-soft)]">
                      {pricedGroups.map(g => {
                        const d = (navDrafts ?? []).find(x => x.code === g.tag)
                        return (
                          <li key={g.tag} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div>
                              <p className="text-sm">
                                <span className="font-mono font-bold">{g.tag}</span>
                                <span className="ml-2 text-[var(--text-mid)]">{g.products.length} product(s)</span>
                              </p>
                              <p className="mt-0.5 text-xs text-[var(--text-mid)]">
                                {d
                                  ? (d.publishedBlockId ? 'In the menu' : 'Draft below — needs review')
                                  : 'Not queued'}
                              </p>
                            </div>
                            {!d && (
                              <Button variant="secondary" disabled={busy !== null}
                                onClick={() => void runNav({ action: 'queue', tag: g.tag }, `nav:queue:${g.tag}`)}>
                                {busy === `nav:queue:${g.tag}` ? <Spinner /> : <PlusIcon className="h-4 w-4" aria-hidden="true" />} Queue for menu
                              </Button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )}

                {navDrafts !== null && navDrafts.length === 0 && (
                  <EmptyState title="No menu drafts" hint="Queue a style code above to put it in the drawer menu." />
                )}

                {(() => {
                  const ready = (navDrafts ?? []).filter(d =>
                    !d.publishedBlockId && d.title.trim() !== '' && d.handle.trim() !== '' && d.imageRef.trim() !== '' && d.target.trim() !== '')
                  if (ready.length < 2) return null
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 k-panel !px-4 !py-3">
                      <p className="text-sm font-semibold">{ready.length} draft(s) ready — image, group and label all set</p>
                      <Button disabled={busy !== null}
                        onClick={() => void runNav({ action: 'publish-all', ids: ready.map(d => d.id) }, 'nav:publish-all')}>
                        {busy === 'nav:publish-all' ? <Spinner /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                        Add all {ready.length} to menu
                      </Button>
                    </div>
                  )
                })()}

                {(navDrafts ?? []).map(d => {
                  const live = Boolean(d.publishedBlockId)
                  const ready = d.title.trim() !== '' && d.handle.trim() !== '' && d.imageRef.trim() !== '' && d.target.trim() !== ''
                  const patch = (p: Partial<NavDraft>) =>
                    setNavDrafts(list => (list ?? []).map(x => x.id === d.id ? { ...x, ...p } : x))
                  return (
                    <section key={d.id} className="k-panel">
                      <div className="flex flex-wrap items-start gap-4">
                        <label className="relative grid h-16 w-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed border-[var(--border-primary)] bg-[var(--bg-page-alt)]">
                          {d.imageUrl
                            ? <img src={d.imageUrl} alt="" className="h-full w-full object-cover" />
                            : <ImagePlus className="h-5 w-5 text-[var(--text-mid)]" aria-hidden="true" />}
                          <input type="file" accept="image/*" className="sr-only"
                            disabled={busy !== null}
                            onChange={ev => {
                              const f = ev.target.files?.[0]
                              ev.target.value = ''
                              if (f) void uploadNavImage(d.id, f)
                            }} />
                          {busy === `nav:image:${d.id}` && (
                            <span className="absolute inset-0 grid place-items-center bg-[var(--bg-white)]/80"><Spinner /></span>
                          )}
                        </label>

                        <div className="min-w-[240px] flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {d.code && <Tag className="font-mono">{d.code}</Tag>}
                            <Tag tone={live ? 'success' : 'default'}>{live ? 'In the menu' : 'Draft'}</Tag>
                            {!d.imageRef && <Tag tone="warning">Needs image</Tag>}
                            {!d.target && <Tag tone="warning">Needs a group</Tag>}
                            {d.createdBy && <span className="text-xs text-[var(--text-mid)]">queued by {d.createdBy}</span>}
                          </div>

                          <label className="block text-xs font-semibold text-[var(--text-mid)]">
                            Where it goes
                            <select className={`${inputClass} mt-1`} value={d.target} disabled={live}
                              onChange={ev => patch({ target: ev.target.value })}>
                              <option value="">— pick a menu group —</option>
                              {(navTree ?? []).map(n => (
                                <option key={n.id} value={n.id}>{n.path} ({n.items.length})</option>
                              ))}
                            </select>
                          </label>

                          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_110px]">
                            <input className={inputClass} value={d.title} placeholder="Menu label" disabled={live}
                              onChange={ev => patch({ title: ev.target.value })} />
                            <CollectionPicker value={d.handle} disabled={live} placeholder="Search collection…"
                              onChange={handle => patch({ handle })} />
                            <input className={inputClass} value={d.badge} placeholder="Badge" disabled={live}
                              onChange={ev => patch({ badge: ev.target.value })} />
                          </div>
                          <p className="text-xs text-[var(--text-mid)]">
                            Links to{' '}
                            <a className="underline" href={`https://saadaa.in/collections/${d.handle}`} target="_blank" rel="noreferrer">
                              /collections/{d.handle}
                            </a>
                          </p>
                        </div>

                        <div className="flex flex-col gap-2">
                          {!live && (
                            <Button variant="secondary" disabled={busy !== null}
                              onClick={() => void runNav({ action: 'update', draft: d }, `nav:update:${d.id}`)}>
                              {busy === `nav:update:${d.id}` ? <Spinner /> : null} Save draft
                            </Button>
                          )}
                          {live ? (
                            <Button variant="secondary" disabled={busy !== null}
                              onClick={() => void runNav({ action: 'unpublish', id: d.id }, `nav:pub:${d.id}`)}>
                              {busy === `nav:pub:${d.id}` ? <Spinner /> : <EyeOff className="h-4 w-4" aria-hidden="true" />} Remove from menu
                            </Button>
                          ) : (
                            <Button disabled={busy !== null || !ready}
                              onClick={() => void runNav({ action: 'publish', id: d.id }, `nav:pub:${d.id}`)}>
                              {busy === `nav:pub:${d.id}` ? <Spinner /> : <Eye className="h-4 w-4" aria-hidden="true" />} Add to menu
                            </Button>
                          )}
                          {!live && (
                            <button type="button" disabled={busy !== null}
                              onClick={() => void runNav({ action: 'discard', id: d.id }, `nav:discard:${d.id}`)}
                              className="text-xs text-[var(--text-mid)] underline">Discard</button>
                          )}
                        </div>
                      </div>
                    </section>
                  )
                })}

                {navTree && navTree.length > 0 && (
                  <section className="k-panel">
                    <p className="mb-3 text-sm font-semibold">The live drawer menu</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {navTree.map(n => (
                        <div key={n.id}>
                          <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-mid)]">{n.path}</p>
                          <ul className="mt-1 space-y-0.5 text-sm">
                            {n.items.slice(0, 8).map(i => (
                              <li key={i.id} className="flex items-center gap-1.5">
                                {!i.hasImage && <AlertTriangle className="h-3 w-3 text-[var(--warning-mid,#b45309)]" aria-hidden="true" />}
                                <span>{i.title}</span>
                                {i.badge && <Tag tone="success">{i.badge}</Tag>}
                              </li>
                            ))}
                            {n.items.length > 8 && (
                              <li className="text-xs text-[var(--text-mid)]">+{n.items.length - 8} more</li>
                            )}
                            {n.items.length === 0 && <li className="text-xs text-[var(--text-tertiary)]">empty</li>}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )
      })()}

      {view === 'surfaces' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--text-mid)]">
              Every template that follows the pre-launch price, checked against the live theme{surfaceMeta ? ` (${surfaceMeta.theme})` : ''}. A surface reading <b>missing</b> still shows the real Shopify price on its cards. The toggle switches a surface&apos;s override on/off in the live theme file itself — <b>Off</b> keeps the code in place but makes it a no-op.
            </p>
            <button
              type="button"
              onClick={() => void loadSurfaces()}
              disabled={surfacesBusy}
              className="k-btn"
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
            <div className="k-panel overflow-x-auto !p-0">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="border-b border-[var(--border-soft)] text-left text-xs uppercase tracking-wide text-[var(--text-mid)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Surface</th>
                    <th className="px-4 py-3 font-semibold">Templates / pages</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Enabled</th>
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
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${s.status === 'live' ? 'bg-[var(--success-tint,#e8f5ec)] text-[var(--success-mid)]' : s.status === 'off' ? 'bg-[var(--bg-muted)] text-[var(--text-mid)]' : 'bg-[#fdecec] text-[#b42318]'}`}>
                          {s.status === 'live' ? 'Live' : s.status === 'off' ? 'Off' : s.status === 'missing' ? 'Missing' : 'Not in theme'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {(s.status === 'live' || s.status === 'off') && (
                          <button
                            type="button"
                            onClick={() => void toggleSurface(s)}
                            disabled={surfaceToggling !== null}
                            aria-pressed={s.status === 'live'}
                            aria-label={`${s.status === 'live' ? 'Disable' : 'Enable'} pre-launch price in ${s.label}`}
                            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${s.status === 'live' ? 'bg-[var(--success-mid)]' : 'bg-[var(--bg-muted)]'} ${surfaceToggling === s.file ? 'animate-pulse' : ''} disabled:opacity-50`}
                          >
                            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${s.status === 'live' ? 'left-[18px]' : 'left-0.5'}`} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {view === 'launch-tags' && <LaunchTagsPanel prefill={launchPrefill} onPrefillUsed={clearPrefill} />}

      {view === 'countdown' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-mid)]">
              Every launch countdown on the live theme{cdMeta ? ` (${cdMeta.theme})` : ''}, read from the template files themselves. All times are <b>IST</b>. The timer repeats every <b>cycle</b> from the start until the end, then hides itself — set the end to bring an ended timer back or to close a live one. Save writes the template file on the live theme.
            </p>
            <button
              type="button"
              onClick={() => void loadCountdowns()}
              disabled={cdBusy}
              className="k-btn"
            >
              {cdBusy ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Re-read
            </button>
          </div>

          {cdMeta?.errors.length ? (
            <p className="text-sm text-[#b42318]"><AlertTriangle className="mr-1.5 inline h-4 w-4" aria-hidden="true" />{cdMeta.errors.join(' · ')}</p>
          ) : null}

          {cdBusy && countdowns === null && <div className="py-10 text-center"><Spinner /></div>}

          {countdowns && countdowns.length === 0 && <EmptyState title="No countdowns found" hint="None of the launch templates on the live theme carries a countdown window." />}

          {countdowns && countdowns.length > 0 && (
            <div className="k-panel overflow-hidden !p-0">
              <div className="hidden lg:grid-cols-[minmax(0,14rem)_200px_262px_104px_84px] items-center gap-x-4 border-b border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)] lg:grid">
                <span>Page</span>
                <span>Start (IST)</span>
                <span>End (IST)</span>
                <span>Cycle</span>
                <span className="sr-only">Save</span>
              </div>

              <ul className="divide-y divide-[var(--border-soft)]">
                {countdowns.map(c => {
                  const k = cdKey(c)
                  const edit = cdEdits[k] ?? { start: c.start ?? '', end: c.end ?? '', hours: c.hours === null ? '' : String(c.hours) }
                  const setEdit = (patch: Partial<CdEdit>) => setCdEdits(e => ({ ...e, [k]: { ...edit, ...patch } }))
                  const dirty = edit.start !== (c.start ?? '') || edit.end !== (c.end ?? '') || edit.hours !== (c.hours === null ? '' : String(c.hours))
                  const valid = (edit.start === '' || LOCAL_TIME.test(edit.start)) && (edit.end === '' || LOCAL_TIME.test(edit.end))
                  const phase = cdPhase(c)
                  const field = 'w-full min-w-0 flex-1 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2 py-1.5 text-sm tabular-nums'
                  const cap = 'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)] lg:hidden'
                  return (
                    <li key={k} className={`grid gap-x-4 gap-y-3 overflow-hidden px-4 py-3.5 lg:grid-cols-[minmax(0,14rem)_200px_262px_104px_84px] lg:items-center`}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-semibold">{c.page}</span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${phase.tone === 'live' ? 'bg-[var(--success-tint,#e8f5ec)] text-[var(--success-mid)]' : phase.tone === 'pre' ? 'bg-[#fff4e5] text-[#b45309]' : 'bg-[var(--bg-muted)] text-[var(--text-mid)]'}`}>
                            {phase.text}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-tertiary)]" title={`${c.file} · ${c.label}`}>
                          {c.file.replace('templates/', '')} · {c.label}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <label className={cap} htmlFor={`${k}-start`}>Start (IST)</label>
                        <input id={`${k}-start`} type="datetime-local" value={edit.start} onChange={e => setEdit({ start: e.target.value })} className={field} />
                      </div>

                      <div className="min-w-0">
                        <label className={cap} htmlFor={`${k}-end`}>End (IST)</label>
                        <div className="flex items-center gap-1.5">
                          <input id={`${k}-end`} type="datetime-local" value={edit.end} onChange={e => setEdit({ end: e.target.value })} className={field} />
                          <button
                            type="button"
                            onClick={() => setEdit({ end: todayNoonIST() })}
                            title="Set the end to today at 12 PM IST"
                            className="w-[46px] shrink-0 rounded-md border border-[var(--border-primary)] px-1 py-1.5 text-[11px] font-semibold text-[var(--text-mid)] hover:bg-[var(--brand-tint)]"
                          >
                            Now
                          </button>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <label className={cap} htmlFor={`${k}-cycle`}>Cycle</label>
                        {c.hours === null ? (
                          <span className="text-sm text-[var(--text-tertiary)]">one-shot</span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input id={`${k}-cycle`} type="number" min={1} max={240} step={1} value={edit.hours} onChange={e => setEdit({ hours: e.target.value })} className={field} />
                            <span className="text-xs text-[var(--text-mid)]">h</span>
                          </div>
                        )}
                      </div>

                      <div className="lg:justify-self-end">
                        <Button size="sm" disabled={!dirty || !valid || cdSaving !== null} onClick={() => setConfirm({ kind: 'countdown', row: c, edit })}>
                          {cdSaving === k ? <Spinner /> : 'Save'}
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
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
            <div key={c.file} className="k-panel overflow-hidden !p-0">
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
        <section className="k-panel !border-[var(--success-mid)]">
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
                  className="k-btn !min-h-[36px] !text-[12.5px]"
                >
                  {busy === 'clear:' + a.tag ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Restore real price
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view === 'tool' && (
        <section className="k-panel" aria-label="Pricing tool">
          <div className="k-phead">
            <span className="k-chip"><Glyph kind="tag" size={22} /></span>
            <span className="k-phead-txt">
              <h2 className="k-pt">Pricing tool</h2>
              <span className="k-ps">Up to {MAX_ROWS} style tags by hand; use the template for more</span>
            </span>
            <span className="k-count shrink-0 tabular-nums">{rows.length} / {MAX_ROWS}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button type="button" onClick={downloadTemplate} className="k-btn">
              <Download className="h-4 w-4" aria-hidden="true" /> XLSX template
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="k-btn">
              <Upload className="h-4 w-4" aria-hidden="true" /> Upload CSV/XLSX
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden
              onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = '' }} />
            <button type="button" onClick={addRow} disabled={rows.length >= MAX_ROWS} className="k-btn !border-[#F0D98A] !bg-[var(--k-cream-3)]">
              <Plus className="h-4 w-4" aria-hidden="true" /> Add row
            </button>
            <button type="button" onClick={previewAll} disabled={loading !== null || busy !== null} className="k-btn">
              {loading === '__all__' ? <Spinner /> : <Layers className="h-4 w-4" aria-hidden="true" />} Preview all
            </button>
          </div>

          <ul className="mt-[14px] flex flex-col gap-[10px]">
            {rows.map((r, i) => (
              <li key={r.id} className="flex flex-wrap items-end gap-[10px] rounded-2xl border border-[var(--k-line-2)] bg-[var(--k-cream-4)] p-3">
                <span className="mb-2 inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-[var(--k-inv)] text-[12px] font-extrabold text-[var(--k-y)]" aria-hidden="true">{i + 1}</span>
                <label className="flex min-w-0 flex-[1_1_140px] flex-col gap-[5px]">
                  <span className="k-cap">Style tag</span>
                  <input value={r.tag} onChange={e => setRow(r.id, { tag: e.target.value.toUpperCase(), count: null })}
                    placeholder="SMCHS" className={`${inputClass} font-mono uppercase`} />
                </label>
                <label className="flex min-w-0 flex-[1_1_110px] flex-col gap-[5px]">
                  <span className="k-cap">Launch price ₹</span>
                  <input value={r.price} onChange={e => setRow(r.id, { price: e.target.value.replace(/[^\d.]/g, '') })}
                    placeholder="999" inputMode="decimal" className={inputClass} />
                </label>
                <label className="flex min-w-0 flex-[1_1_110px] flex-col gap-[5px]">
                  <span className="k-cap">Compare-at ₹</span>
                  <input value={r.compareAt} onChange={e => setRow(r.id, { compareAt: e.target.value.replace(/[^\d.]/g, '') })}
                    placeholder="2399" inputMode="decimal" className={inputClass} />
                </label>
                <div className="flex flex-[1_1_100%] items-center gap-2 sm:flex-none">
                  <button type="button" onClick={() => previewRow(r)} disabled={loading !== null}
                    className={`k-btn min-h-[42px] flex-1 sm:flex-none ${previews[r.tag.trim()] ? '!border-[var(--k-y-line)] !bg-[var(--k-cream-3)]' : ''}`}
                    aria-label={r.count != null ? `${r.count} products found — preview again` : 'Preview products for this tag'}>
                    {loading === r.tag.trim() ? <Spinner /> : <Search className="h-4 w-4" aria-hidden="true" />}
                    {r.count != null ? <span className="text-[var(--k-green)]">{r.count} products found</span> : 'Preview'}
                  </button>
                  <button type="button" onClick={() => removeRow(r.id)} disabled={rows.length <= 1}
                    aria-label="Remove row"
                    className="k-icon-btn !h-[42px] !w-[42px] hover:!text-[var(--danger,#b42318)] disabled:opacity-40">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-[14px] flex flex-col gap-2 border-t border-[var(--k-line-2)] pt-[14px] sm:flex-row sm:items-center">
            <p className="text-[12.5px] text-[var(--k-mute)]">
              Display-only: checkout keeps charging the real Shopify price. Nothing is written until you confirm.
            </p>
            <button type="button" onClick={() => setConfirm({ kind: 'apply-all' })} disabled={validRows.length === 0 || busy !== null} className="k-btn k-btn--y sm:ml-auto">
              {busy === 'apply-all' ? <Spinner /> : null} {applyLabel}
            </button>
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
              <section key={t} className="k-panel">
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
                  <ul className="grid grid-cols-2 gap-[10px] sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                    {list.map(p2 => (
                      <li key={p2.id} className="flex flex-col overflow-hidden rounded-2xl border border-[var(--k-line-2)] bg-[var(--k-paper)]">
                        <a href={`https://saadaa.in/products/${p2.handle}`} target="_blank" rel="noreferrer"
                          className="relative block aspect-[3/4] w-full overflow-hidden bg-[#F6F1E7]">
                          {p2.image && <img src={cdnImg(p2.image, 200)} alt={p2.title} className="h-full w-full object-contain" loading="lazy" />}
                          <span className={`absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${p2.status === 'ACTIVE' ? 'bg-[var(--success-bg,#e8f5ee)] text-[var(--success-mid)]' : 'bg-[var(--bg-muted)] text-[var(--text-mid)]'}`}>
                            {p2.status}
                          </span>
                        </a>
                        <div className="flex flex-1 flex-col gap-1 p-2.5">
                          <p className="text-xs font-semibold leading-snug sm:text-[13px]">{p2.title}</p>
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
        <section className="k-panel">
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
          confirm?.kind === 'home' ? (confirm.action === 'add' ? 'Add to the home page?' : 'Take off the home page?')
            : confirm?.kind === 'countdown' ? 'Change the countdown?'
            : confirm?.kind === 'apply-all' ? 'Apply pre-launch prices?'
            : confirm?.kind === 'checklist'
              ? (confirm.action === 'restore-price' ? 'Restore real price?'
                : confirm.action === 'default-template' ? 'Switch to the default template?'
                : 'End the pre-launch?')
              : 'Restore real price?'
        }
      >
        {confirm?.kind === 'home' ? (
          <div className="text-sm">
            {confirm.action === 'add' ? (
              <p>
                Writes <b>templates/index.json</b> on the live theme: <span className="font-mono font-bold">{confirm.tag}</span> is
                prepended with a <b>NEW</b> badge to every pill matching its gender and garment part — read from the products'
                own Women/Men and Topwear/Bottomwear tags. Pills that expand every colour get the code capped to one card, its
                highest-inventory colour.
              </p>
            ) : (
              <p>
                Writes <b>templates/index.json</b> on the live theme: <span className="font-mono font-bold">{confirm.tag}</span> is
                removed from {confirm.pills.length} pill(s) — {confirm.pills.join(', ')}. It disappears from the home page grid
                immediately; nothing about the products themselves changes.
              </p>
            )}
          </div>
        ) : confirm?.kind === 'countdown' ? (
          <div className="text-sm">
            <p>
              Writes <b>{confirm.row.file}</b> on the live theme — <b>{confirm.row.page}</b> ({confirm.row.label}). Times in IST:
            </p>
            <ul className="mt-2 space-y-1 tabular-nums">
              <li>Start: <s className="text-[var(--text-tertiary)]">{fmtIST(confirm.row.start)}</s> → <b>{fmtIST(confirm.edit.start || null)}</b></li>
              <li>End: <s className="text-[var(--text-tertiary)]">{fmtIST(confirm.row.end)}</s> → <b>{fmtIST(confirm.edit.end || null)}</b></li>
              {confirm.row.hours !== null && <li>Cycle: <s className="text-[var(--text-tertiary)]">{confirm.row.hours}h</s> → <b>{confirm.edit.hours || confirm.row.hours}h</b></li>}
            </ul>
            <p className="mt-2 text-[var(--text-mid)]">
              After saving the storefront shows: <b>{cdPhase({ start: confirm.edit.start || null, end: confirm.edit.end || null, hours: confirm.edit.hours ? Number(confirm.edit.hours) : confirm.row.hours }).text}</b>
            </p>
          </div>
        ) : confirm?.kind === 'checklist' ? (
          <div className="text-sm">
            <p>
              This writes to Shopify for{' '}
              {STYLE_TAG.test(confirm.tag)
                ? <><span className="font-mono font-bold">{confirm.tag}</span> — {confirm.ids.length} product(s):</>
                : <>{confirm.ids.length} selected product(s):</>}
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
            if (confirm.kind === 'home') return runHome(confirm.action, confirm.tag)
            if (confirm.kind === 'checklist') return runChecklist(confirm.action, confirm.tag, confirm.ids)
            if (confirm.kind === 'countdown') return runCountdown(confirm.row, confirm.edit)
            return clearTag(confirm.tag)
          }}>
            {confirm?.kind === 'home' ? (confirm.action === 'add' ? 'Add to home page' : 'Remove')
              : confirm?.kind === 'countdown' ? 'Save countdown'
              : confirm?.kind === 'apply-all' ? applyLabel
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

/** useSearchParams (via useUrlParam) needs a Suspense boundary above it. */
export default function PrelaunchPricingPage() {
  return <Suspense fallback={null}><PrelaunchPricingScreen /></Suspense>
}
