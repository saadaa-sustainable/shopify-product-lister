'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, Plus, Save, Trash2, AlertTriangle, RotateCcw, X, Upload, Copy, ArrowLeft, Wrench, Pencil, Maximize2, Minimize2, Download, FileSpreadsheet, ClipboardPaste, Eye, History as HistoryIcon } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Tabs } from '@/components/ui/Tabs'
import { Checkbox } from '@/components/ui/Checkbox'
import { Sheet } from '@/components/ui/Sheet'
import { RuleValueInput } from '@/components/size-charts/RuleValueInput'
import { ResourcePicker } from '@/components/size-charts/ResourcePicker'
import {
  orderSizes, normaliseHeader, normaliseSize, newChartId,
  RULE_LABELS, RULE_PLACEHOLDERS,
  type ChartTable, type ChartRule, type RuleKind, type MatchMode,
} from '@/lib/size-charts'

interface ChartRow {
  id: string
  name: string | null
  note: string | null
  headers: string[]
  sizes: string[]
  table: ChartTable
  rules: ChartRule[]
  match: MatchMode
  updatedAt: string | null
  products: number
  productsDraft: number
  hasDraft: boolean
}

interface Payload {
  theme: string
  charts: ChartRow[]
  dangling: { id: string; products: number }[]
  productsTotal: number
  productsUnassigned: number
}

interface Draft {
  id: string
  name: string
  note: string
  sizes: string
  headers: string
  cells: Record<string, Record<string, string>>
  rules: ChartRule[]
  match: MatchMode
  isNew: boolean
}

interface HistoryEntry {
  at: string
  by: string
  action: string
  changes: string[]
  before: { headers: string[]; rows: Record<string, Record<string, string>> } | null
  after: { headers: string[]; rows: Record<string, Record<string, string>> } | null
}

type AssignedProduct = { id: string; title: string; status: string; image: string | null; adminUrl: string | null }
type Matched = { count: number; products: { id: string; title: string; image: string | null; adminUrl: string | null }[] }

const draftFrom = (c: ChartRow): Draft => ({
  id: c.id,
  name: c.name ?? '',
  note: c.note ?? '',
  sizes: orderSizes(c.sizes).join(', '),
  headers: c.headers.join(', '),
  cells: c.table.rows,
  rules: c.rules ?? [],
  match: c.match ?? 'any',
  isNew: false,
})

const blankDraft = (): Draft => ({
  id: newChartId(), name: '', note: 'NOTE - This Size chart is according to body measurement.',
  sizes: 'S, M, L, XL, 2XL', headers: 'BUST, HIP, LENGTH',
  cells: {}, rules: [{ kind: 'tag', value: '' }], match: 'any', isNew: true,
})

const splitList = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)
const ruleSummary = (r: ChartRule) => r.kind === 'all' ? 'All products' : `${RULE_LABELS[r.kind]}: ${r.value}`

const ago = (iso: string | null) => {
  if (!iso) return null
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'updated just now'
  if (mins < 60) return `updated ${mins} minute${mins === 1 ? '' : 's'} ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `updated ${hrs} hour${hrs === 1 ? '' : 's'} ago`
  const days = Math.round(hrs / 24)
  return `updated ${days} day${days === 1 ? '' : 's'} ago`
}

type SortKey = 'updated' | 'products' | 'name'

const CHIP = 'rounded-full border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)]'

/** Colour by condition kind, so a row can be read at a glance instead of word by word. */
const RULE_CHIP: Record<RuleKind, string> = {
  tag:        'border-[#F5D98B] bg-[#FEF6E0] text-[#8A5A12]',
  collection: 'border-[#BBD9F5] bg-[#EAF3FC] text-[#1B5E9E]',
  product:    'border-[#D9CDF5] bg-[#F3F0FF] text-[#5B3FA8]',
  type:       'border-[#B7E3C8] bg-[#E7F6EC] text-[#1C7C46]',
  vendor:     'border-[#F2C9D9] bg-[#FCEEF4] text-[#A03462]',
  all:        'border-[var(--border-mid)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
}
const chipFor = (k: RuleKind) => `rounded-full border px-2.5 py-1 text-[12px] font-medium ${RULE_CHIP[k]}`
const LINK = 'min-h-[44px] rounded-md px-2 py-1 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--brand-tint)] hover:text-[var(--text-primary)] disabled:opacity-40'
const LINK_DANGER = 'min-h-[44px] rounded-md px-2 py-1 text-[13px] font-medium text-[var(--error-text)] hover:bg-[var(--error-bg)] disabled:opacity-40'
/* Buttons on this page run in rows of three to five. Below `sm` they drop to a 36px pill with a
   12px label so the row fits a 320px phone; from `sm` they return to the standard 44px control. */
const TOOLBTN = 'min-h-[36px] gap-1.5 px-2 text-[12px] sm:min-h-[44px] sm:gap-2 sm:px-3 sm:text-sm'
const FIELD = 'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--brand-primary)] focus:outline-none'

export default function SizeChartsPage() {
  const { show } = useToast()
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [tableOpen, setTableOpen] = useState(false)
  const [bigEditor, setBigEditor] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importPaste, setImportPaste] = useState(false)
  /** Index of the condition whose picker is open — collections and products are browsed, not typed. */
  const [pickerFor, setPickerFor] = useState<number | null>(null)
  /** Right-click menu over the grid: which cell it was opened on, and where to draw it. */
  const [gridMenu, setGridMenu] = useState<{ x: number; y: number; row: number; col: number } | null>(null)
  /** The products actually carrying a chart, opened from a row. */
  const [viewing, setViewing] = useState<{ name: string; count: number; products: AssignedProduct[] } | null>(null)
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'assigned' | 'unassigned'>('all')
  const [busy, setBusy] = useState<null | 'save' | 'publish' | 'apply' | 'delete' | 'drift' | 'resync'>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [confirmWrite, setConfirmWrite] = useState<{ title: string; detail: string; run: () => Promise<void> } | null>(null)
  const [matched, setMatched] = useState<Matched | null>(null)
  const [showMatched, setShowMatched] = useState(false)
  const [drift, setDrift] = useState<{ count: number; products: { id: string; title: string; chartId: string; reason: string }[] } | null>(null)
  const [showDrift, setShowDrift] = useState(false)
  const [history, setHistory] = useState<HistoryEntry[] | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sort, setSort] = useState<SortKey>('updated')

  const load = () => {
    setData(null); setError(null)
    fetch('/api/shopify/size-charts')
      .then(r => r.json())
      .then(j => { if (j.charts) setData(j); else throw new Error(j.error || 'Load failed') })
      .catch(e => setError(e instanceof Error ? e.message : 'Load failed'))
  }
  useEffect(load, [])

  /* The match count is live, not something you ask for. Debounced so typing a tag does not
     fire a catalogue scan on every keystroke. */
  const ruleKey = draft ? JSON.stringify([draft.rules, draft.match]) : ''
  useEffect(() => {
    if (!draft) return
    const usable = draft.rules.filter(r => r.kind === 'all' || r.value.trim())
    if (!usable.length) { setMatched(null); return }
    let live = true
    setMatching(true)
    const t = setTimeout(() => {
      fetch('/api/shopify/size-charts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'match', id: draft.id, rules: usable, match: draft.match }),
      })
        .then(r => r.json())
        .then(j => { if (live && j.products) setMatched(j) })
        .catch(() => {})
        .finally(() => { if (live) setMatching(false) })
    }, 500)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleKey])

  const rows = useMemo(() => {
    if (!data) return []
    const needle = q.trim().toLowerCase()
    return data.charts.filter(c => (
      statusFilter === 'all' || (statusFilter === 'draft' && c.hasDraft) ||
      // A chart whose only products are unpublished is still assigned — it is not "Unassigned".
      (statusFilter === 'assigned' && (c.products > 0 || c.productsDraft > 0)) ||
      (statusFilter === 'unassigned' && !c.products && !c.productsDraft)
    ) && (!needle ||
      c.id.includes(needle) ||
      (c.name ?? '').toLowerCase().includes(needle) ||
      c.rules.some(r => r.value.toLowerCase().includes(needle)) ||
      c.headers.some(h => h.toLowerCase().includes(needle))))
  }, [data, q, statusFilter])

  const sorted = useMemo(() => [...rows].sort((a, b) => {
    if (sort === 'products') return b.products - a.products
    if (sort === 'name') return (a.name ?? '').localeCompare(b.name ?? '')
    return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
  }), [rows, sort])

  const toggle = (id: string) => setSelected(s => {
    const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n
  })

  const headers = draft ? splitList(draft.headers).map(normaliseHeader) : []
  const sizes = draft ? splitList(draft.sizes).map(normaliseSize) : []
  const cell = (s: string, h: string) => draft?.cells[s]?.[h] ?? ''
  const setCell = (s: string, h: string, v: string) =>
    setDraft(d => d && ({ ...d, cells: { ...d.cells, [s]: { ...(d.cells[s] ?? {}), [h]: v } } }))

  /** Paste a rectangular block from Excel, Sheets or Numbers into the grid, anchored at the cell
   *  that received the paste. Clipboard text from every spreadsheet is tab-separated columns and
   *  newline-separated rows, so that is all we parse. The grid grows if the block runs past the
   *  last row or column, because a chart is often pasted in before its sizes have been typed. */
  function pasteBlock(text: string, rowIdx: number, colIdx: number) {
    const rows = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(r => r.split('\t'))
    if (!rows.length || (rows.length === 1 && rows[0].length === 1)) return false   // single value: let the browser do it

    /* A copied chart usually carries its size column. If the first pasted column matches the size
       labels we already have from this row down, treat it as that column and paste the rest. */
    const firstCol = rows.map(r => (r[0] ?? '').trim().toUpperCase())
    const looksLikeSizes = rows.length > 1 && firstCol.every((v, k) => v && v === sizes[rowIdx + k])
    const body = looksLikeSizes ? rows.map(r => r.slice(1)) : rows

    const nextSizes = [...sizes]
    const nextHeaders = [...headers]
    for (let r = nextSizes.length; r < rowIdx + body.length; r++) nextSizes.push(`SIZE ${r + 1}`)
    const widest = Math.max(...body.map(r => r.length))
    for (let c = nextHeaders.length; c < colIdx + widest; c++) nextHeaders.push(`MEASURE ${c + 1}`)

    setDraft(d => {
      if (!d) return d
      const cells = { ...d.cells }
      body.forEach((row, r) => {
        const sz = nextSizes[rowIdx + r]
        if (!sz) return
        const line = { ...(cells[sz] ?? {}) }
        row.forEach((v, c) => {
          const h = nextHeaders[colIdx + c]
          if (h) line[h] = v.trim()
        })
        cells[sz] = line
      })
      return { ...d, sizes: nextSizes.join(', '), headers: nextHeaders.join(', '), cells }
    })
    show(`Pasted ${body.length} row${body.length === 1 ? '' : 's'} × ${widest} column${widest === 1 ? '' : 's'}`)
    return true
  }

  /** Replace the whole grid from a pasted or uploaded table. Unlike pasteBlock, which fills from
   *  one cell, this reads the first row as the measurement names and the first column as the sizes,
   *  because that is the shape of any table someone exports. Tabs or commas both work — a CSV and a
   *  spreadsheet copy differ only in the separator. */
  function importTable(text: string): boolean {
    const lines = text.replace(/\r\n?/g, '\n').trim().split('\n').filter(l => l.trim())
    if (lines.length < 2) { show('Need a heading row and at least one size row', { tone: 'error' }); return false }
    const sep = lines[0].includes('\t') ? '\t' : ','
    const split = (l: string) => l.split(sep).map(c => c.trim().replace(/^"|"$/g, ''))

    const head = split(lines[0])
    const newHeaders = head.slice(1).map(normaliseHeader).filter(Boolean)
    if (!newHeaders.length) { show('No measurement names in the first row', { tone: 'error' }); return false }

    const newSizes: string[] = []
    const cells: Record<string, Record<string, string>> = {}
    for (const line of lines.slice(1)) {
      const row = split(line)
      const size = normaliseSize(row[0] ?? '')
      if (!size || size === '-') continue   // an empty corner cell exports as a dash
      newSizes.push(size)
      cells[size] = Object.fromEntries(newHeaders.map((h, k) => [h, (row[k + 1] ?? '').trim()]))
    }
    if (!newSizes.length) { show('No size rows found', { tone: 'error' }); return false }

    setDraft(d => d && ({ ...d, sizes: newSizes.join(', '), headers: newHeaders.join(', '), cells }))
    show(`Imported ${newSizes.length} sizes × ${newHeaders.length} measurements`)
    return true
  }

  /* ── grid structure ────────────────────────────────────────────────────────
   *  Sizes and measurements are stored as comma-separated strings, so every structural edit
   *  rewrites those two strings and moves the affected cells. Renaming is the fiddly one: the cell
   *  map is keyed by name, so a rename has to carry the values across or they are orphaned. */

  function applyGrid(nextSizes: string[], nextHeaders: string[], nextCells: Record<string, Record<string, string>>) {
    setDraft(d => d && ({ ...d, sizes: nextSizes.join(', '), headers: nextHeaders.join(', '), cells: nextCells }))
  }
  const cellsNow = () => (draft?.cells ?? {}) as Record<string, Record<string, string>>

  /** A name nothing else is using, so a new row or column never collides with an existing key. */
  function freshName(base: string, taken: string[]) {
    if (!taken.includes(base)) return base
    for (let n = 2; ; n++) if (!taken.includes(`${base} ${n}`)) return `${base} ${n}`
  }

  function insertRow(at: number) {
    const name = freshName('NEW SIZE', sizes)
    const next = [...sizes]; next.splice(at, 0, name)
    applyGrid(next, headers, { ...cellsNow(), [name]: Object.fromEntries(headers.map(h => [h, ''])) })
  }
  function deleteRow(idx: number) {
    const gone = sizes[idx]
    const cells = { ...cellsNow() }; delete cells[gone]
    applyGrid(sizes.filter((_, i) => i !== idx), headers, cells)
  }
  function insertCol(at: number) {
    const name = freshName('MEASURE', headers)
    const next = [...headers]; next.splice(at, 0, name)
    const cells = Object.fromEntries(Object.entries(cellsNow()).map(([k, row]) => [k, { ...row, [name]: '' }]))
    applyGrid(sizes, next, cells)
  }
  function deleteCol(idx: number) {
    const gone = headers[idx]
    const cells = Object.fromEntries(Object.entries(cellsNow()).map(([k, row]) => {
      const copy = { ...row }; delete copy[gone]; return [k, copy]
    }))
    applyGrid(sizes, headers.filter((_, i) => i !== idx), cells)
  }
  function renameSize(idx: number, raw: string) {
    const name = normaliseSize(raw)
    const old = sizes[idx]
    if (!name || name === old) return
    const next = sizes.map((s2, i) => i === idx ? name : s2)
    const cells = { ...cellsNow() }
    cells[name] = cells[old] ?? {}
    delete cells[old]
    applyGrid(next, headers, cells)
  }
  function renameHeader(idx: number, raw: string) {
    const name = normaliseHeader(raw)
    const old = headers[idx]
    if (!name || name === old) return
    const next = headers.map((h, i) => i === idx ? name : h)
    const cells = Object.fromEntries(Object.entries(cellsNow()).map(([k, row]) => {
      const copy = { ...row }; copy[name] = copy[old] ?? ''; delete copy[old]; return [k, copy]
    }))
    applyGrid(sizes, next, cells)
  }
  function swapRows(a: number, b: number) {
    if (b < 0 || b >= sizes.length) return
    const next = [...sizes]; [next[a], next[b]] = [next[b], next[a]]
    applyGrid(next, headers, cellsNow())
  }
  function swapCols(a: number, b: number) {
    if (b < 0 || b >= headers.length) return
    const next = [...headers]; [next[a], next[b]] = [next[b], next[a]]
    applyGrid(sizes, next, cellsNow())
  }
  function clearValues(scope: 'row' | 'col' | 'all', idx: number) {
    const cells = { ...cellsNow() }
    if (scope === 'all') applyGrid(sizes, headers, Object.fromEntries(sizes.map(s2 => [s2, Object.fromEntries(headers.map(h => [h, '']))])))
    else if (scope === 'row') { cells[sizes[idx]] = Object.fromEntries(headers.map(h => [h, ''])); applyGrid(sizes, headers, cells) }
    else {
      const h = headers[idx]
      applyGrid(sizes, headers, Object.fromEntries(Object.entries(cells).map(([k, row]) => [k, { ...row, [h]: '' }])))
    }
  }
  /** The whole table as TSV, so it round-trips through a spreadsheet or another chart. */
  async function copyTable() {
    const lines = [['SIZE', ...headers].join('\t'), ...sizes.map(s2 => [s2, ...headers.map(h => cell(s2, h))].join('\t'))]
    try { await navigator.clipboard.writeText(lines.join('\n')); show('Table copied') }
    catch { show('Could not reach the clipboard', { tone: 'error' }) }
  }
  async function pasteWholeTable() {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) { show('Clipboard is empty', { tone: 'error' }); return }
      importTable(text)
    } catch { show('Could not read the clipboard — paste into a cell instead', { tone: 'error' }) }
  }

  /** The editable grid. Rendered both in the side panel and enlarged, so the two cannot drift.
   *  Headers and size labels are inputs, not text: renaming a column in Kiwi is a click, and the
   *  comma fields above are for bulk edits, not for fixing one typo. */
  function measureGrid() {
    const headCell = 'px-2 py-1 text-left text-[10px] font-semibold uppercase tracking-wide text-[var(--text-mid)]'
    const nameInput = 'w-full min-w-[80px] rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[11px] font-semibold uppercase text-[var(--text-mid)] hover:border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:bg-[var(--brand-tint)] focus:outline-none'
    const openMenu = (e: React.MouseEvent, row: number, col: number) => {
      e.preventDefault()
      setGridMenu({ x: e.clientX, y: e.clientY, row, col })
    }
    return (
      <div>
        <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)]">
          <table className="w-full text-[13px] tabular-nums">
            <caption className="sr-only">Edit size measurements in inches. Right click a cell for row and column actions.</caption>
            <thead className="bg-[var(--bg-page-alt)]">
              <tr>
                <th className={headCell + ' whitespace-nowrap'}>Size</th>
                {headers.map((h, colIdx) => (
                  <th key={colIdx} className={headCell} onContextMenu={e => openMenu(e, -1, colIdx)}>
                    <input aria-label={`Measurement ${colIdx + 1} name`} defaultValue={h} key={h}
                      onBlur={e => renameHeader(colIdx, e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                      className={nameInput} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sizes.map((sz, rowIdx) => (
                <tr key={rowIdx} className="border-t border-[var(--border-soft)]">
                  <td className="px-1 py-1" onContextMenu={e => openMenu(e, rowIdx, -1)}>
                    <input aria-label={`Size ${rowIdx + 1} name`} defaultValue={sz} key={sz}
                      onBlur={e => renameSize(rowIdx, e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                      className={nameInput + ' text-[var(--text-primary)]'} />
                  </td>
                  {headers.map((h, colIdx) => (
                    <td key={colIdx} className="px-1 py-1" onContextMenu={e => openMenu(e, rowIdx, colIdx)}>
                      <input aria-label={`${sz} ${h} in inches`} value={cell(sz, h)}
                        onChange={e => setCell(sz, h, e.target.value)}
                        onPaste={e => {
                          const text = e.clipboardData.getData('text/plain')
                          if (pasteBlock(text, rowIdx, colIdx)) e.preventDefault()
                        }}
                        placeholder={'35" - 36"'}
                        className="min-h-[38px] w-full min-w-[92px] rounded-md border border-transparent bg-transparent px-1.5 py-1.5 text-[13px] text-[var(--text-primary)] hover:border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:bg-[var(--brand-tint)] focus:outline-none" />
                    </td>
                  ))}
                </tr>
              ))}
              {!sizes.length && <tr><td colSpan={headers.length + 1} className="px-3 py-8 text-center text-[var(--text-tertiary)]">No sizes yet — add a row.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => insertRow(sizes.length)}><Plus className="h-4 w-4" /> row</Button>
          <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => insertCol(headers.length)}><Plus className="h-4 w-4" /> column</Button>
          <Button size="sm" variant="secondary" className={TOOLBTN} onClick={copyTable}><Copy className="h-4 w-4" /> Copy table</Button>
          <span className="ml-auto text-[11px] text-[var(--text-mid)]">Right click a cell for row and column actions</span>
        </div>
      </div>
    )
  }

  async function viewProducts(c: ChartRow) {
    setViewingId(c.id)
    try {
      const res = await fetch('/api/shopify/size-charts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'assigned', id: c.id }),
      })
      const j = await res.json()
      if (!res.ok) { show(j.error || 'Could not load products', { tone: 'error' }); return }
      setViewing({ name: c.name || 'Unnamed chart', count: j.count, products: j.products ?? [] })
    } catch (e) {
      show(e instanceof Error ? e.message : 'Could not load products', { tone: 'error' })
    } finally { setViewingId(null) }
  }

  const open = (c?: ChartRow) => {
    setDraft(c ? draftFrom(c) : blankDraft())
    setMatched(null); setShowMatched(false)
  }

  const tableFromDraft = (): ChartTable => ({
    headers,
    rows: Object.fromEntries(sizes.map(s => [s, Object.fromEntries(headers.map(h => [h, cell(s, h)]))])),
    ...(draft?.name.trim() ? { name: draft.name.trim() } : {}),
    ...(draft?.note.trim() ? { note: draft.note.trim() } : {}),
  })

  async function post(body: Record<string, unknown>) {
    const r = await fetch('/api/shopify/size-charts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error || 'Failed')
    return j
  }

  async function submit(action: 'save' | 'publish') {
    if (!draft) return
    if (!headers.length || !sizes.length) { show('Add at least one size and one measurement', { tone: 'error' }); return }
    setBusy(action)
    try {
      const j = await post({ action, id: draft.id, table: tableFromDraft(), rules: draft.rules, match: draft.match })
      show(action === 'save'
        ? 'Saved — the site is unchanged until you publish'
        : `Published · ${j.productsRestamped} product${j.productsRestamped === 1 ? '' : 's'} updated`,
        { tone: 'success', celebrate: true })
      if (action === 'publish') setDraft(null)
      load()
    } catch (e) { show(e instanceof Error ? e.message : 'Failed', { tone: 'error' }) }
    finally { setBusy(null) }
  }

  const [matching, setMatching] = useState(false)

  async function applyRules() {
    if (!draft?.rules.length) { show('Add a condition first', { tone: 'error' }); return }
    setBusy('apply')
    try {
      const j = await post({ action: 'apply', id: draft.id, rules: draft.rules, match: draft.match })
      show(`${j.applied} product${j.applied === 1 ? '' : 's'} now use this chart`, { tone: 'success' })
      load()
    } catch (e) { show(e instanceof Error ? e.message : 'Apply failed', { tone: 'error' }) }
    finally { setBusy(null) }
  }

  async function remove(id: string) {
    setBusy('delete')
    try {
      await post({ action: 'delete', id })
      show('Chart deleted', { tone: 'success' })
      setConfirmDelete(null); setDraft(null); load()
    } catch (e) { show(e instanceof Error ? e.message : 'Delete failed', { tone: 'error' }) }
    finally { setBusy(null) }
  }

  async function rowAction(action: 'duplicate' | 'unpublish' | 'delete', ids: string[]) {
    setBusy(action === 'delete' ? 'delete' : 'apply')
    try {
      for (const id of ids) await post({ action, id })
      show(`${ids.length} chart${ids.length === 1 ? '' : 's'} ${action}d`, { tone: 'success' })
      setSelected(new Set()); setConfirmDelete(null); load()
    } catch (e) { show(e instanceof Error ? e.message : 'Failed', { tone: 'error' }) }
    finally { setBusy(null) }
  }

  async function openHistory() {
    if (!draft) return
    setShowHistory(true); setHistory(null)
    try {
      const j = await post({ action: 'history', id: draft.id })
      setHistory(j.entries)
    } catch (e) { show(e instanceof Error ? e.message : 'Could not load history', { tone: 'error' }) }
  }

  async function checkDrift() {
    setBusy('drift')
    try {
      const j = await post({ action: 'drift', id: 'check' })
      setDrift(j); setShowDrift(true)
      if (j.count === 0) show('Every product matches its published chart', { tone: 'success' })
    } catch (e) { show(e instanceof Error ? e.message : 'Check failed', { tone: 'error' }) }
    finally { setBusy(null) }
  }

  async function resync() {
    setBusy('resync')
    try {
      const j = await post({ action: 'resync', id: 'repair' })
      show(`${j.repaired} product${j.repaired === 1 ? '' : 's'} repaired`, { tone: 'success' })
      setShowDrift(false); setDrift(null); load()
    } catch (e) { show(e instanceof Error ? e.message : 'Re-sync failed', { tone: 'error' }) }
    finally { setBusy(null) }
  }

  /* ─────────────────────────── editor ─────────────────────────── */
  const writeDialog = confirmWrite && (
    <Modal open onClose={() => setConfirmWrite(null)} title={confirmWrite.title}>
      <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{confirmWrite.detail}</p>
      <p className="mt-3 text-sm font-semibold">This will write to Shopify — confirm?</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={() => { const run = confirmWrite.run; setConfirmWrite(null); void run() }}>Confirm</Button>
        <Button variant="secondary" onClick={() => setConfirmWrite(null)}>Cancel</Button>
      </div>
    </Modal>
  )
  if (draft) return (
    <div className="mx-auto max-w-[1480px] px-3 py-3 sm:px-4 sm:py-4 lg:px-6">
      {writeDialog}
      <div className="top-0 z-20 mb-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-2 shadow-[var(--shadow-sm)] sm:mb-6 sm:gap-2 sm:p-3 sm:sticky">
        <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => setDraft(null)} title="Back to all charts">
          <ArrowLeft className="h-4 w-4" /> <span>{'All'}<span className="hidden sm:inline"> charts</span></span>
        </Button>
        <span className="ml-auto" />
        {!draft.isNew && (
          <Button size="sm" variant="secondary" className={TOOLBTN} onClick={openHistory} disabled={!!busy} title="History">
            <HistoryIcon className="h-4 w-4" /> <span className="hidden sm:inline">History</span>
          </Button>
        )}
        <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => setConfirmWrite({ title: 'Save this draft?', detail: 'Save these measurements and conditions in Shopify. The storefront stays unchanged.', run: () => submit('save') })} disabled={!!busy}>
          {busy === 'save' ? <Spinner /> : <Save className="h-4 w-4" />} <span>Save<span className="hidden sm:inline"> draft</span></span>
        </Button>
        <Button size="sm" className={TOOLBTN} onClick={() => setConfirmWrite({ title: 'Publish this size chart?', detail: `Update the chart in ${data?.theme || 'the configured theme'} and refresh every product already using it. Shoppers will see these measurements.`, run: () => submit('publish') })} disabled={!!busy}>
          {busy === 'publish' ? <Spinner /> : <Upload className="h-4 w-4" />} <span>Publish<span className="hidden sm:inline"> to site</span></span>
        </Button>
        {!draft.isNew && (
          <Button size="sm" variant="secondary" className={TOOLBTN + ' text-red-600'} onClick={() => setConfirmDelete(draft.id)} disabled={!!busy}>
            <Trash2 className="h-4 w-4" /> <span className="hidden sm:inline">Delete</span>
          </Button>
        )}
      </div>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="w-full min-w-0 sm:flex-1">
      <label htmlFor="chart-name" className="mb-2 block text-sm font-medium text-[var(--text-secondary)]">Chart name</label>
      <input id="chart-name"
        value={draft.name} onChange={e => setDraft(d => d && ({ ...d, name: e.target.value }))}
        placeholder="Size Chart - Women Airy Linen Shorts"
        className="mb-1 w-full max-w-xl rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-[15px] font-semibold sm:px-4 sm:py-2.5 sm:text-[16px] text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none"
      />
      <details className="mt-2 text-xs text-[var(--text-secondary)]"><summary className="cursor-pointer">Chart reference</summary><code className="break-all">{draft.id}</code></details>
      </div>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="min-w-0 space-y-5">
        {/* ── left: the chart as a shopper sees it. Editing happens in the side panel, so this
               stays a faithful read-only rendering rather than a grid of inputs. ── */}
        <section className="group relative rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--text-primary)] sm:text-lg">Size chart layout</h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)] sm:text-sm">
                {sizes.length} sizes · {headers.length} measurements · all values in inches
              </p>
            </div>
            {/* Always reachable on touch; on a pointer device it fades in with the section. */}
            <Button size="sm" variant="secondary" className={TOOLBTN + ''}
              onClick={() => setTableOpen(true)}>
              <Pencil className="h-4 w-4" /> Edit table
            </Button>
          </div>

          <button type="button" onClick={() => setTableOpen(true)}
            className="block w-full cursor-pointer overflow-x-auto rounded-xl border border-[var(--border-soft)] text-left transition-colors hover:border-[var(--brand-primary)]">
            <table className="w-full text-[13px] tabular-nums sm:text-sm">
              <caption className="sr-only">Size measurements in inches. Select to edit.</caption>
              <thead className="bg-[var(--bg-page-alt)]">
                <tr>
                  <th className="px-2 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-[var(--text-mid)] sm:px-3 sm:py-2.5 sm:text-[11px]">Size</th>
                  {headers.map(h => <th key={h} className="px-2 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-[var(--text-mid)] sm:px-3 sm:py-2.5 sm:text-[11px]">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {sizes.map(sz => (
                  <tr key={sz} className="border-t border-[var(--border-soft)]">
                    <td className="whitespace-nowrap px-2 py-2 font-semibold text-[var(--text-primary)] sm:px-3">{sz}</td>
                    {headers.map(h => (
                      <td key={h} className="px-2 py-2 text-[var(--text-secondary)] sm:px-3">{cell(sz, h) || <span className="text-[var(--text-tertiary)]">—</span>}</td>
                    ))}
                  </tr>
                ))}
                {!sizes.length && <tr><td colSpan={headers.length + 1} className="px-3 py-8 text-center text-[var(--text-tertiary)]">No sizes yet — select Edit table.</td></tr>}
              </tbody>
            </table>
          </button>
          {draft.note && <p className="mt-3 text-[13px] font-medium text-[var(--text-secondary)]">{draft.note}</p>}
        </section>

        <Sheet open={tableOpen} onOpenChange={o => { setTableOpen(o); if (!o) setGridMenu(null) }} side="right" width={bigEditor ? 1180 : 620} label="Edit the size table">
          <div className="flex h-full flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-soft)] px-4 py-3 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[var(--text-primary)] sm:text-lg">Size table</h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">Set the sizes, the measurements and their values.</p>
              </div>
              <button onClick={() => { setTableOpen(false); setGridMenu(null) }} aria-label="Close the size table panel"
                className="shrink-0 rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-6 pt-4 sm:px-5">
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--text-mid)]">Size range</span>
                <input value={draft.sizes} onChange={e => setDraft(d => d && ({ ...d, sizes: e.target.value }))} className={FIELD} />
                <span className="mt-1 block text-[11px] text-[var(--text-mid)]">Separated by commas, in the order shoppers should see them</span>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--text-mid)]">Measurements</span>
                <input value={draft.headers} onChange={e => setDraft(d => d && ({ ...d, headers: e.target.value }))} className={FIELD + ' uppercase'} />
                <span className="mt-1 block text-[11px] text-[var(--text-mid)]">Comma-separated names, for example BUST, HIP, LENGTH</span>
              </label>

              <div>
                <p className="mb-2 text-[12px] text-[var(--text-secondary)]">
                  Values are in inches; the storefront converts to centimetres on its own.
                  <span className="ml-1 text-[var(--text-mid)]">Paste a block straight from Excel or Sheets and it fills the grid.</span>
                </p>
                {measureGrid()}
              </div>

              <label className="block text-sm">
                <span className="mb-1 block text-[var(--text-mid)]">Note under the table</span>
                <input value={draft.note} onChange={e => setDraft(d => d && ({ ...d, note: e.target.value }))} className={FIELD} />
              </label>
            </div>


            {gridMenu && (() => {
              const { row, col } = gridMenu
              const hasRow = row >= 0, hasCol = col >= 0
              const item = (label: string, run: () => void, disabled = false) => (
                <button key={label} type="button" disabled={disabled}
                  onClick={() => { run(); setGridMenu(null) }}
                  className="block w-full px-3 py-1.5 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--brand-tint)] disabled:cursor-not-allowed disabled:text-[var(--text-tertiary)] disabled:hover:bg-transparent">
                  {label}
                </button>
              )
              return (
                <>
                  {/* Click anywhere else, or scroll, and the menu goes — same as a native context menu. */}
                  <div className="fixed inset-0 z-[70]" onClick={() => setGridMenu(null)} onContextMenu={e => { e.preventDefault(); setGridMenu(null) }} />
                  <div role="menu" className="fixed z-[71] w-56 overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] py-1 shadow-[var(--shadow-sm)]"
                    style={(() => {
                      /* Fit the menu to the room below the cursor rather than guessing a cap: a
                         fixed max-height still overflowed a short viewport, and the clipped items
                         were unreachable. Start no lower than mid-screen, then take whatever height
                         is left and scroll inside it. */
                      const top = Math.max(8, Math.min(gridMenu.y, window.innerHeight * 0.5))
                      return {
                        left: Math.min(gridMenu.x, window.innerWidth - 240),
                        top,
                        maxHeight: window.innerHeight - top - 12,
                      }
                    })()}>
                    {item('Insert row above', () => insertRow(row), !hasRow)}
                    {item('Insert row below', () => insertRow(row + 1), !hasRow)}
                    {item('Insert column left', () => insertCol(col), !hasCol)}
                    {item('Insert column right', () => insertCol(col + 1), !hasCol)}
                    <div className="my-1 border-t border-[var(--border-soft)]" />
                    {item('Move row up', () => swapRows(row, row - 1), !hasRow || row === 0)}
                    {item('Move row down', () => swapRows(row, row + 1), !hasRow || row === sizes.length - 1)}
                    {item('Move column left', () => swapCols(col, col - 1), !hasCol || col === 0)}
                    {item('Move column right', () => swapCols(col, col + 1), !hasCol || col === headers.length - 1)}
                    <div className="my-1 border-t border-[var(--border-soft)]" />
                    {item('Clear values in this row', () => clearValues('row', row), !hasRow)}
                    {item('Clear values in this column', () => clearValues('col', col), !hasCol)}
                    {item('Clear every value', () => clearValues('all', 0))}
                    <div className="my-1 border-t border-[var(--border-soft)]" />
                    {item('Copy entire table', copyTable)}
                    {item('Paste entire table', pasteWholeTable)}
                    <div className="my-1 border-t border-[var(--border-soft)]" />
                    <button type="button" disabled={!hasRow || sizes.length <= 1}
                      onClick={() => { deleteRow(row); setGridMenu(null) }}
                      className="block w-full px-3 py-1.5 text-left text-[13px] text-[var(--error-text)] hover:bg-[var(--error-bg)] disabled:cursor-not-allowed disabled:text-[var(--text-tertiary)] disabled:hover:bg-transparent">
                      Delete row
                    </button>
                    <button type="button" disabled={!hasCol || headers.length <= 1}
                      onClick={() => { deleteCol(col); setGridMenu(null) }}
                      className="block w-full px-3 py-1.5 text-left text-[13px] text-[var(--error-text)] hover:bg-[var(--error-bg)] disabled:cursor-not-allowed disabled:text-[var(--text-tertiary)] disabled:hover:bg-transparent">
                      Delete column
                    </button>
                  </div>
                </>
              )
            })()}
            <div className="border-t border-[var(--border-soft)] px-4 py-3 sm:px-5">
              <div className="mb-2 flex items-center gap-1.5">
                <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1'} onClick={() => setBigEditor(v => !v)}>
                  {bigEditor ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  <span>{bigEditor ? 'Back to normal size' : 'Enlarge editor'}</span>
                </Button>
                <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1'} onClick={() => { setImportText(''); setImportPaste(false); setImportOpen(true) }}>
                  <Download className="h-4 w-4" /> Import table
                </Button>
              </div>
              <Button size="sm" className={TOOLBTN + ' w-full'} onClick={() => { setTableOpen(false); setBigEditor(false); setGridMenu(null) }}>Done</Button>
              <p className="mt-2 text-[11px] text-[var(--text-mid)]">Changes are kept here. Use Save or Publish at the top to write them to Shopify.</p>
            </div>
          </div>
        </Sheet>

        </div>
        {/* ── right: who gets it ── */}
        <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-5">
          <h2 className="mb-1 text-base font-semibold text-[var(--text-primary)] sm:text-lg">Product assignment</h2>
          <p className="mb-4 text-[12.5px] text-[var(--text-mid)]">Select the products that should show this size chart on your store.</p>

          <div className="mb-4 space-y-2">
            {(['any', 'all'] as MatchMode[]).map(m => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input type="radio" className="h-4 w-4 accent-[var(--brand-primary)]" checked={draft.match === m} onChange={() => { setDraft(d => d && ({ ...d, match: m })); setMatched(null) }} />
                Products matching {m === 'any' ? 'ANY' : 'ALL'} of the condition{m === 'all' ? 's' : ''}
              </label>
            ))}
          </div>

          {pickerFor !== null && (draft.rules[pickerFor]?.kind === 'collection' || draft.rules[pickerFor]?.kind === 'product') && (
            <ResourcePicker
              kind={draft.rules[pickerFor].kind as 'collection' | 'product'}
              open
              selected={draft.rules[pickerFor].value ? [draft.rules[pickerFor].value] : []}
              onClose={() => setPickerFor(null)}
              onSelect={values => {
                /* The first pick fills this condition; the rest become conditions of their own,
                   which is what selecting three collections is asking for. */
                const kind = draft.rules[pickerFor!].kind
                setDraft(d => {
                  if (!d) return d
                  const rules = d.rules.map((x, j) => j === pickerFor ? { ...x, value: values[0] } : x)
                  values.slice(1).forEach(v => rules.push({ kind, value: v }))
                  return { ...d, rules }
                })
                setMatched(null)
              }}
            />
          )}

          {/* Grid, not wrap: the remove button used to drop onto its own line and leave a hole. */}
          {draft.rules.map((r, i) => (
            <div key={i} className="mb-2 flex flex-col gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-2.5 sm:flex-row sm:items-start">
              <select
                aria-label={`Condition ${i + 1} type`}
                value={r.kind}
                onChange={e => { setDraft(d => d && ({ ...d, rules: d.rules.map((x, j) => j === i ? { ...x, kind: e.target.value as RuleKind, value: '' } : x) })); setMatched(null) }}
                className="min-h-[42px] w-full shrink-0 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-2 text-sm text-[var(--text-primary)] sm:w-[9.5rem]"
              >
                {(Object.keys(RULE_LABELS) as RuleKind[]).map(k => <option key={k} value={k}>{RULE_LABELS[k]}</option>)}
              </select>
              {r.kind !== 'all'
                ? <div className="flex min-w-0 flex-1 items-start gap-1.5">
                    <RuleValueInput
                      kind={r.kind}
                      value={r.value}
                      placeholder={RULE_PLACEHOLDERS[r.kind]}
                      className={FIELD + ' min-h-[42px] w-full'}
                      onChange={v => { setDraft(d => d && ({ ...d, rules: d.rules.map((x, j) => j === i ? { ...x, value: v } : x) })); setMatched(null) }}
                    />
                    {(r.kind === 'collection' || r.kind === 'product') && (
                      <Button size="sm" variant="secondary" className={TOOLBTN + ' shrink-0'} onClick={() => setPickerFor(i)}>Browse</Button>
                    )}
                  </div>
                : <div className="flex-1" />}
              <button onClick={() => { setDraft(d => d && ({ ...d, rules: d.rules.filter((_, j) => j !== i) })); setMatched(null) }}
                className="flex min-h-[42px] w-[42px] shrink-0 items-center justify-center self-end rounded-md text-[var(--text-tertiary)] transition-colors hover:bg-[var(--error-bg)] hover:text-[var(--error-text)] sm:self-start" aria-label={`Remove condition ${i + 1}`}>
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}

          <div className="mb-3 min-h-[1.25rem] text-sm">
            {matching
              ? <span className="text-[var(--text-mid)]">Matching…</span>
              : matched
                ? <button onClick={() => setShowMatched(true)} className="font-medium text-[var(--text-link)] hover:underline">
                    Matched with {matched.count} product{matched.count === 1 ? '' : 's'}
                  </button>
                : <span className="text-[var(--text-mid)]">Add a condition to see what it matches</span>}
          </div>

          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setDraft(d => d && ({ ...d, rules: [...d.rules, { kind: 'tag', value: '' }] }))}>
              <Plus className="h-4 w-4" /> Add new matching condition
            </Button>
            <Button onClick={() => setConfirmWrite({ title: 'Apply product assignments?', detail: 'Update matching products in Shopify to use this published chart. Existing assignments may be replaced.', run: applyRules })} disabled={!draft.rules.length || !!busy}>
              {busy === 'apply' ? <Spinner /> : <Copy className="h-4 w-4" />} Apply to matched products
            </Button>
          </div>

          <p className="mt-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-3.5 text-[11.5px] leading-relaxed text-[var(--text-mid)]">
            <strong>Save</strong> keeps a draft; the site is untouched. <strong>Publish to site</strong> writes the chart to
            the live theme and refreshes every product already using it. <strong>Apply</strong> points the matched products
            at this chart — publish first, a product cannot use a chart that is not live yet.
          </p>
        </section>
      </div>

      {showHistory && (
        <Modal open onClose={() => setShowHistory(false)} title="History">
          {!history && <div className="flex justify-center py-10"><Spinner /></div>}
          {history && history.length === 0 && (
            <p className="text-sm text-[var(--text-secondary)]">
              Nothing recorded yet. History starts from the first publish — a draft save is not a change to the site,
              so it is not logged.
            </p>
          )}
          {history && history.length > 0 && (
            <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
              {history.map((h, i) => (
                <div key={i} className="rounded-xl border border-[var(--border-soft)] p-3">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className={CHIP + ' font-semibold capitalize'}>{h.action}</span>
                    <span className="text-sm font-medium text-[var(--text-primary)]">{h.by}</span>
                    <span className="ml-auto text-[11.5px] text-[var(--text-mid)]" title={new Date(h.at).toLocaleString()}>
                      {ago(h.at)}
                    </span>
                  </div>

                  {h.changes.length > 0 && (
                    <ul className="mt-2 space-y-0.5">
                      {h.changes.map((c, j) => (
                        <li key={j} className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">· {c}</li>
                      ))}
                    </ul>
                  )}

                  {h.before && h.after && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[12px] text-[var(--text-link)]">Before and after</summary>
                      <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        {([['Before', h.before], ['After', h.after]] as const).map(([label, tbl]) => (
                          <div key={label}>
                            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-mid)]">{label}</div>
                            <div className="overflow-x-auto rounded-lg border border-[var(--border-soft)]">
                              <table className="w-full text-[12px]">
                                <thead className="bg-[var(--bg-page-alt)]">
                                  <tr>
                                    <th className="px-2 py-1 text-left text-[10px] uppercase text-[var(--text-mid)]">Size</th>
                                    {tbl.headers.map(x => <th key={x} className="px-2 py-1 text-left text-[10px] uppercase text-[var(--text-mid)]">{x}</th>)}
                                  </tr>
                                </thead>
                                <tbody>
                                  {Object.keys(tbl.rows).map(s => (
                                    <tr key={s} className="border-t border-[var(--border-soft)]">
                                      <td className="px-2 py-1 font-semibold">{s}</td>
                                      {tbl.headers.map(x => <td key={x} className="px-2 py-1 text-[var(--text-secondary)]">{tbl.rows[s]?.[x] ?? '—'}</td>)}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {showMatched && matched && (
        <Modal open onClose={() => setShowMatched(false)} title={`Matched with ${matched.count} products`}>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {matched.products.map(p => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl border border-[var(--border-soft)] p-2 transition-colors hover:bg-[var(--bg-page-alt)]">
                {p.image
                  ? <img src={p.image} alt="" className="h-12 w-12 rounded object-cover" />
                  : <div className="h-12 w-12 rounded bg-neutral-100" />}
                <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
                {p.adminUrl && (
                  <a href={p.adminUrl} target="_blank" rel="noreferrer" className="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-[var(--text-link)] hover:bg-[var(--brand-tint)]">View</a>
                )}
              </div>
            ))}
            {matched.count > matched.products.length && (
              <p className="pt-2 text-xs text-[var(--text-mid)]">…and {matched.count - matched.products.length} more</p>
            )}
          </div>
        </Modal>
      )}

      {importOpen && (
        <Modal open onClose={() => setImportOpen(false)} title="Import a table" width={720}>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Only one table is imported, and it replaces the current grid. The first row is read as the
            measurement names and the first column as the sizes, so include the headings.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-5 text-center transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)]">
              <FileSpreadsheet className="h-8 w-8 text-[var(--text-mid)]" />
              <span className="text-sm font-semibold text-[var(--text-primary)]">From a CSV file</span>
              <span className="text-[12px] text-[var(--text-secondary)]">Upload a CSV or TSV export of your size chart.</span>
              <input type="file" className="sr-only" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={async e => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  const text = await f.text()
                  if (importTable(text)) { setImportOpen(false); setImportText('') }
                  e.target.value = ''
                }} />
              <span className="mt-1 rounded-lg border border-[var(--border-primary)] px-3 py-1.5 text-[12px] font-semibold">Choose file</span>
            </label>

            <button type="button" onClick={() => setImportPaste(v => !v)}
              className={`flex flex-col items-center gap-2 rounded-xl border p-5 text-center transition-colors ${
                importPaste ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]' : 'border-[var(--border-primary)] bg-[var(--bg-white)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)]'}`}>
              <ClipboardPaste className="h-8 w-8 text-[var(--text-mid)]" />
              <span className="text-sm font-semibold text-[var(--text-primary)]">Paste a table</span>
              <span className="text-[12px] text-[var(--text-secondary)]">Copy the block out of Excel, Sheets or Numbers.</span>
              <span className="mt-1 rounded-lg border border-[var(--border-primary)] px-3 py-1.5 text-[12px] font-semibold">
                {importPaste ? 'Hide the box' : 'Paste it in'}
              </span>
            </button>
          </div>

          {importPaste && (
            <label className="mt-4 block text-sm">
              <span className="mb-1 block text-[var(--text-mid)]">Paste the table here</span>
              <textarea value={importText} onChange={e => setImportText(e.target.value)} rows={8} autoFocus
                placeholder={'SIZE\tWAIST\tHIP\nS\t29" - 31"\t35" - 36"'}
                className={FIELD + ' font-mono text-[12px]'} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" className={TOOLBTN} disabled={!importText.trim()} onClick={() => {
                  if (importTable(importText)) { setImportOpen(false); setImportText('') }
                }}>Import</Button>
                <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => setImportOpen(false)}>Cancel</Button>
              </div>
            </label>
          )}

          <p className="mt-4 text-[11px] text-[var(--text-mid)]">
            Kiwi also reads a chart out of an image, a PDF or a web page. That needs an extraction
            service and is not built here — export or copy the table instead.
          </p>
        </Modal>
      )}



      {confirmDelete && (
        <Modal open onClose={() => setConfirmDelete(null)} title="Delete this chart?">
          <p className="text-sm text-[var(--text-secondary)]">
            Removed from the theme file. Products still pointing at it keep their own copy until reassigned.
          </p>
          <div className="mt-4 flex gap-2">
            <Button variant="danger" onClick={() => remove(confirmDelete)} disabled={!!busy}>
              {busy === 'delete' ? <Spinner /> : <Trash2 className="h-4 w-4" />} Delete
            </Button>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)} disabled={!!busy}>Cancel</Button>
          </div>
        </Modal>
      )}
    </div>
  )

  /* ─────────────────────────── list ─────────────────────────── */
  return (
    <div className="mx-auto max-w-[1480px] space-y-4 px-3 py-3 sm:px-4 sm:py-4 lg:px-6">
      {writeDialog}
      {viewing && (
        <Modal open onClose={() => setViewing(null)} title={`${viewing.count} product${viewing.count === 1 ? '' : 's'} using ${viewing.name}`} width={620}>
          {!viewing.products.length
            ? <p className="py-6 text-center text-sm text-[var(--text-tertiary)]">Nothing is pointing at this chart yet.</p>
            : <div className="max-h-[60vh] space-y-1 overflow-y-auto">
                {viewing.products.map(p => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl border border-[var(--border-soft)] p-2 transition-colors hover:bg-[var(--bg-page-alt)]">
                    {p.image
                      ? <img src={p.image} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
                      : <div className="h-12 w-12 shrink-0 rounded bg-[var(--bg-muted)]" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-[var(--text-primary)]">{p.title}</span>
                      {p.status !== 'ACTIVE' && (
                        <span className="mt-0.5 inline-block rounded-md bg-[var(--warning-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--warning-text)]">{p.status}</span>
                      )}
                    </span>
                    {p.adminUrl && (
                      <a href={p.adminUrl} target="_blank" rel="noreferrer"
                        className="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-[var(--text-link)] hover:bg-[var(--brand-tint)]">Open</a>
                    )}
                  </div>
                ))}
              </div>}
        </Modal>
      )}
      <header className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <div className="mr-auto py-1 sm:py-2">
          <h2 className="font-display text-xl font-semibold tracking-tight sm:text-3xl">A better fit, every product.</h2>
          <p className="mt-1.5 max-w-xl text-[13px] text-[var(--text-secondary)] sm:mt-2 sm:text-sm">Build measurement tables, preview the fit guide, and keep product assignments in sync.</p>
          {data && <p className="mt-1 text-xs text-[var(--text-secondary)]">Publishing target: {data.theme}</p>}
        </div>
        <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
          <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={checkDrift} disabled={!data || !!busy}>
            {busy === 'drift' ? <Spinner /> : <Wrench className="h-4 w-4" />} <span><span className="hidden sm:inline">Check for </span>Drift</span>
          </Button>
          <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={load} disabled={!data}><RotateCcw className="h-4 w-4" /> Refresh</Button>
          <Button size="sm" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={() => open()}><Plus className="h-4 w-4" /> New chart</Button>
        </div>
      </header>
      {data && <section aria-label="Size chart overview" className="grid grid-cols-2 divide-x divide-[var(--border-soft)] overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] sm:grid-cols-4">
        {[
          ['Size charts', data.charts.length],
          ['Products assigned', data.productsTotal - data.productsUnassigned],
          ['Products without charts', data.productsUnassigned],
          ['Unpublished drafts', data.charts.filter(c => c.hasDraft).length],
        ].map(([label, value]) => <div key={label} className="p-3 sm:p-5"><p className="text-[12px] text-[var(--text-secondary)] sm:text-sm">{label}</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums sm:mt-2 sm:text-3xl">{value}</p></div>)}
      </section>}

      {data && data.dangling.length > 0 && (
        <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>{data.dangling.length} chart id{data.dangling.length === 1 ? '' : 's'} used by products but missing from the file.</strong>{' '}
            Those PDPs fall back to the Kiwi app: {data.dangling.map(d => `${d.id} (${d.products})`).join(', ')}
          </div>
        </div>
      )}

      {data && data.productsUnassigned > 0 && (
        <p className="text-[12.5px] text-[var(--text-mid)] sm:text-sm">
          {data.productsUnassigned} active products carry no chart — bundles, bags and gift boxes mostly, but worth a look.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" />
        <input aria-label="Search size charts" value={q} onChange={e => { setQ(e.target.value); setSelected(new Set()) }} placeholder="Search name, measurement or condition…"
          className={FIELD + ' py-2.5 pl-9'} />
      </div>

      <div className="max-w-full overflow-x-auto"><Tabs compact active={statusFilter} onChange={value => { setStatusFilter(value); setSelected(new Set()) }} tabs={[
        { id: 'all', label: <><span className="sm:hidden">All</span><span className="hidden sm:inline">All charts</span></> },
        { id: 'draft', label: 'Drafts' },
        { id: 'assigned', label: 'Assigned' }, { id: 'unassigned', label: 'Unassigned' },
      ]} /></div>
      </div>
      {error && <EmptyState title="Could not load charts" hint={error} />}
      {!data && !error && <div className="flex justify-center py-16"><Spinner /></div>}

      {data && (
        <div className="overflow-hidden rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)]">
          {/* header row / bulk bar — swaps in place, like Kiwi */}
          {selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-3 py-2 sm:px-4">
              <Checkbox aria-label="Clear chart selection" checked onChange={() => setSelected(new Set())} />
              <span className="text-sm font-semibold">{selected.size} selected</span>
              <Button variant="danger" size="sm" onClick={() => setConfirmDelete('__bulk__')} disabled={!!busy}>Delete</Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirmWrite({ title: `Unpublish ${selected.size} charts?`, detail: 'Remove these charts from the theme. The published version replaces any existing draft. Assigned products retain their existing measurements until reassigned.', run: () => rowAction('unpublish', [...selected]) })} disabled={!!busy}>Unpublish</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-3 py-2 sm:px-4">
              <Checkbox aria-label="Select all visible charts" checked={false} onChange={() => setSelected(new Set(sorted.map(c => c.id)))} />
              <span className="text-[12.5px] text-[var(--text-mid)] sm:text-sm">Showing {sorted.length} size charts</span>
              <select aria-label="Sort size charts" value={sort} onChange={e => setSort(e.target.value as SortKey)}
                className="ml-auto rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-1.5 text-sm text-[var(--text-secondary)]">
                <option value="updated">Sort by Newest update</option>
                <option value="products">Sort by Most products</option>
                <option value="name">Sort by Name</option>
              </select>
            </div>
          )}

          {sorted.map(c => (
            <div key={c.id}
              onClick={() => open(c)}
              className={`group flex cursor-pointer flex-col gap-2 border-b border-[var(--border-soft)] border-l-[3px] px-3 py-3 transition-colors last:border-b-0 sm:flex-row sm:items-start sm:gap-3 sm:px-4 sm:py-4 ${
                selected.has(c.id)
                  ? 'border-l-[var(--brand-primary)] bg-[var(--brand-tint)]'
                  : c.hasDraft
                    ? 'border-l-[var(--warning-mid)] hover:bg-[var(--bg-page-alt)]'
                    : 'border-l-transparent hover:border-l-[var(--brand-primary)] hover:bg-[var(--bg-page-alt)]'
              }`}>
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span onClick={e => e.stopPropagation()} className="shrink-0">
                  <Checkbox aria-label={`Select ${c.name || 'unnamed chart'}`} checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                </span>
                <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {/* The row itself is clickable for the mouse; this stays a real button so the
                      keyboard and screen readers still have a proper control to land on. */}
                  <button type="button" onClick={e => { e.stopPropagation(); open(c) }} className="min-h-[36px] rounded-md text-left text-[15px] font-semibold text-[var(--text-primary)] group-hover:underline focus-visible:outline-2 focus-visible:outline-[var(--ring)] sm:min-h-[44px] sm:text-base">{c.name || 'Unnamed chart'}</button>
                  {c.hasDraft && <span className="rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning-text)]">Unpublished draft</span>}
                </div>

                <div className="mt-1 flex flex-wrap gap-1.5">
                  {c.rules.length > 1 && (
                    <span className="rounded-full border border-[var(--border-mid)] bg-[var(--bg-white)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[var(--text-mid)]">Match {c.match === 'all' ? 'ALL' : 'ANY'}</span>
                  )}
                  {c.rules.slice(0, 5).map((r, i) => (
                    <span key={i} className={chipFor(r.kind) + ' max-w-full truncate'} title={ruleSummary(r)}>{ruleSummary(r)}</span>
                  ))}
                  {c.rules.length > 5 && <span className="self-center text-[12px] text-[var(--text-tertiary)]">+{c.rules.length - 5} more</span>}
                  {!c.rules.length && <span className="text-[12px] text-[var(--text-tertiary)]">no conditions — assigned directly</span>}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--text-mid)]">
                  <span className={`rounded-md px-1.5 py-0.5 font-semibold ${c.products
                    ? 'bg-[var(--success-bg)] text-[var(--success-text)]'
                    : 'bg-[var(--bg-muted)] text-[var(--text-tertiary)]'}`}>
                    {c.products} product{c.products === 1 ? '' : 's'}
                  </span>
                  {c.productsDraft > 0 && (
                    <span className="rounded-md bg-[var(--warning-bg)] px-1.5 py-0.5 font-semibold text-[var(--warning-text)]"
                      title="Products pointing at this chart that are not published yet">
                      +{c.productsDraft} draft
                    </span>
                  )}
                  {c.sizes.length > 0 && <span className="text-[var(--text-mid)]">{orderSizes(c.sizes).join(', ')}</span>}
                  {ago(c.updatedAt) && <span className="text-[var(--text-tertiary)]">· {ago(c.updatedAt)}</span>}
                </div>
                </div>
              </div>

              <div className="-mx-3 flex items-center gap-1 border-t border-[var(--border-soft)] px-3 pt-2 sm:mx-0 sm:shrink-0 sm:border-0 sm:px-0 sm:pt-0"
                onClick={e => e.stopPropagation()}>
                <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={() => open(c)}>Edit chart</Button>
                <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'}
                  disabled={(!c.products && !c.productsDraft) || viewingId === c.id}
                  onClick={() => viewProducts(c)}>
                  {viewingId === c.id ? <Spinner /> : <Eye className="h-4 w-4" />} <span>View<span className="hidden sm:inline"> products</span></span>
                </Button>
                {/* Icon-only on a phone so Edit chart gets the width; labelled from sm up. */}
                <button onClick={() => setConfirmWrite({ title: 'Duplicate this chart?', detail: 'Create a separate draft copy in Shopify. No products will be reassigned.', run: () => rowAction('duplicate', [c.id]) })} disabled={!!busy} className={LINK} title="Duplicate">
                  <Copy className="h-4 w-4 sm:hidden" /><span className="hidden sm:inline">Duplicate</span>
                </button>
                <button onClick={() => setConfirmDelete(c.id)} disabled={!!busy} className={LINK_DANGER} title="Delete">
                  <Trash2 className="h-4 w-4 sm:hidden" /><span className="hidden sm:inline">Delete</span>
                </button>
              </div>
            </div>
          ))}

          {sorted.length === 0 && <div className="px-4 py-12 text-center"><p className="text-[var(--text-secondary)]">No charts match these filters.</p><Button className="mt-3" variant="secondary" onClick={() => { setQ(''); setStatusFilter('all') }}>Clear filters</Button></div>}
        </div>
      )}

      {confirmDelete && (
        <Modal open onClose={() => setConfirmDelete(null)} title={confirmDelete === '__bulk__' ? `Delete ${selected.size} charts?` : 'Delete this chart?'}>
          <p className="text-sm text-[var(--text-secondary)]">
            Removed from the theme file. Products still pointing at it keep their own copy until reassigned.
          </p>
          <div className="mt-4 flex gap-2">
            <Button variant="danger" disabled={!!busy}
              onClick={() => rowAction('delete', confirmDelete === '__bulk__' ? [...selected] : [confirmDelete])}>
              {busy === 'delete' ? <Spinner /> : <Trash2 className="h-4 w-4" />} Delete
            </Button>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)} disabled={!!busy}>Cancel</Button>
          </div>
        </Modal>
      )}

      {showDrift && drift && (
        <Modal open onClose={() => setShowDrift(false)} title={drift.count ? `${drift.count} products out of step` : 'Everything is in sync'}>
          {drift.count === 0
            ? <p className="text-sm text-[var(--text-secondary)]">Every product&rsquo;s copy matches its published chart.</p>
            : <>
                <p className="mb-3 text-sm text-[var(--text-secondary)]">
                  The product page renders from each product&rsquo;s own copy of the table. These have fallen out of step
                  with the published chart — a hand-edit in Shopify, an interrupted publish, or a chart edited while a
                  save was in flight.
                </p>
                <div className="max-h-[45vh] space-y-1 overflow-y-auto">
                  {drift.products.map(p => (
                    <div key={p.id} className="rounded-xl border border-[var(--border-soft)] p-2.5 text-sm">
                      <div className="font-medium">{p.title}</div>
                      <div className="text-[11px] text-[var(--text-mid)]">chart {p.chartId} — {p.reason}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex gap-2">
                  <Button onClick={() => { setShowDrift(false); setConfirmWrite({ title: 'Re-sync product measurements?', detail: `Replace stale chart copies on ${drift.count} products with their published chart values.`, run: resync }) }} disabled={!!busy}>
                    {busy === 'resync' ? <Spinner /> : <Wrench className="h-4 w-4" />} Re-sync all
                  </Button>
                  <Button variant="secondary" onClick={() => setShowDrift(false)} disabled={!!busy}>Close</Button>
                </div>
              </>}
        </Modal>
      )}
    </div>
  )
}
