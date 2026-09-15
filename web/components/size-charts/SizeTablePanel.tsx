'use client'

import { useEffect, useRef, useState } from 'react'
import { X, Maximize2, Minimize2, Download, Ruler, Plus } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import * as G from '@/lib/size-chart-grid'
import { cmToInches, orderSizes } from '@/lib/size-charts'
import { MeasureGrid } from './MeasureGrid'
import { GridContextMenu, type GridMenuState } from './GridContextMenu'
import { ImportTableModal } from './ImportTableModal'
import { type Draft, FIELD, TOOLBTN, EYEBROW } from './model'

interface Props {
  open: boolean
  draft: Draft
  /** Sizes the matched products actually sell — the chart is asked to cover them. */
  matchedSizes?: string[]
  onOpenChange: (open: boolean) => void
  onDraft: (patch: Partial<Draft>) => void
}

/** Everything editable about the table, in a side panel — the same shape Kiwi uses. The page
 *  behind it shows the chart read-only; this is where it changes. Edits are kept in the draft;
 *  Save and Publish at the top of the page are what write to Shopify. */
export function SizeTablePanel({ open, draft, matchedSizes, onOpenChange, onDraft }: Props) {
  const { show } = useToast()
  const [wide, setWide] = useState(false)
  const [menu, setMenu] = useState<GridMenuState | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  const grid = G.gridFromStrings(draft.sizes, draft.headers, draft.cells)
  type Snap = Pick<Draft, 'sizes' | 'headers' | 'cells'>
  const snap = (): Snap => ({ sizes: draft.sizes, headers: draft.headers, cells: draft.cells })
  /* Undo history for the table: every commit pushes the state it replaced. Cmd/Ctrl+Z walks
     back, Shift+Cmd/Ctrl+Z forward. Kept in refs so keystrokes do not re-render the panel. */
  const past = useRef<Snap[]>([]), future = useRef<Snap[]>([])
  const commit = (g: G.Grid) => {
    past.current = [...past.current.slice(-49), snap()]; future.current = []
    onDraft({ sizes: g.sizes.join(', '), headers: g.headers.join(', '), cells: g.cells })
  }
  const draftRef = useRef(draft); draftRef.current = draft
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      const d = draftRef.current
      const now: Snap = { sizes: d.sizes, headers: d.headers, cells: d.cells }
      const from = e.shiftKey ? future : past, to = e.shiftKey ? past : future
      const s = from.current.pop(); if (!s) return
      e.preventDefault(); to.current.push(now); onDraft(s)
    }
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const close = () => { onOpenChange(false); setWide(false); setMenu(null) }

  /* A vendor chart arrives in cm; one button converts the whole grid and undo puts it back. */
  const toInches = () => { commit(G.mapCells(grid, cmToInches)); show('Converted to inches') }
  const problems = G.anomalies(grid, orderSizes(grid.sizes))
  const missing = orderSizes((matchedSizes ?? []).filter(s => !grid.sizes.includes(s.toUpperCase()) && !grid.sizes.includes(s)))

  const copy = async () => {
    try { await navigator.clipboard.writeText(G.toTsv(grid)); show('Table copied') }
    catch { show('Could not reach the clipboard', { tone: 'error' }) }
  }
  const pasteWhole = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) { show('Clipboard is empty', { tone: 'error' }); return }
      applyImport(text)
    } catch { show('Could not read the clipboard — paste into a cell instead', { tone: 'error' }) }
  }
  const applyImport = (text: string): boolean => {
    const r = G.importTable(text)
    if (!r.ok) { show(r.error, { tone: 'error' }); return false }
    commit(r.grid)
    show(`Imported ${r.grid.sizes.length} sizes × ${r.grid.headers.length} measurements`)
    return true
  }

  return (
    <Sheet open={open} onOpenChange={o => { onOpenChange(o); if (!o) { setMenu(null); setWide(false) } }} side="right" width={wide ? 1180 : 640} label="Edit the size table">
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-soft)] px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <p className={EYEBROW}>Size table</p>
            <h2 className="mt-0.5 text-[16px] font-semibold text-[var(--text-primary)]">{draft.name || 'Untitled size chart'}</h2>
          </div>
          <button type="button" onClick={close} aria-label="Close the size table panel"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-page-alt)] hover:text-[var(--text-primary)]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-6 pt-4 sm:px-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Size range</span>
              <input value={draft.sizes} onChange={e => onDraft({ sizes: e.target.value })} className={FIELD} />
              <span className="mt-1 block text-[11px] text-[var(--text-tertiary)]">Comma-separated, in the order shoppers see them</span>
            </label>
            <label className="block">
              <span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Measurements</span>
              <input value={draft.headers} onChange={e => onDraft({ headers: e.target.value })} className={FIELD + ' uppercase'} />
              <span className="mt-1 block text-[11px] text-[var(--text-tertiary)]">Comma-separated, e.g. BUST, HIP, LENGTH</span>
            </label>
          </div>

          {missing.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--info-bg)] bg-[var(--info-bg)]/50 px-3.5 py-2.5 text-[12.5px] text-[var(--text-secondary)]">
              <span className="flex-1">Matching products also sell <b className="text-[var(--text-primary)]">{missing.join(', ')}</b>. Shoppers on those sizes see an empty chip.</span>
              <Button size="sm" variant="secondary" className={TOOLBTN}
                onClick={() => { commit(G.gridFromStrings(orderSizes([...grid.sizes, ...missing]).join(', '), grid.headers.join(', '), grid.cells)); show(`Added ${missing.join(', ')}`) }}>
                <Plus className="h-3.5 w-3.5" /> Add {missing.length === 1 ? 'row' : 'rows'}
              </Button>
            </div>
          )}

          {problems.length > 0 && (
            <div role="alert" className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--warning-text)]">
              <p className="font-semibold">{problems.length === 1 ? 'One measurement gets smaller as the size goes up' : `${problems.length} measurements get smaller as the size goes up`} — usually a typo.</p>
              <ul className="mt-1 space-y-0.5">
                {problems.slice(0, 5).map((a, i) => <li key={i}>· {a.size} · {a.header}: {a.value} after {a.prev}</li>)}
                {problems.length > 5 && <li className="opacity-80">… and {problems.length - 5} more</li>}
              </ul>
            </div>
          )}

          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">Values <span className="font-normal text-[var(--text-tertiary)]">· inches; the storefront converts to cm</span></span>
              <span className="flex items-center gap-2 text-[11px] text-[var(--text-tertiary)]">
                <button type="button" onClick={toInches} title="Vendor chart in centimetres? Convert every value once — ⌘Z undoes it"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] px-2 py-1 font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]">
                  <Ruler className="h-3 w-3" /> cm → inches
                </button>
                Paste a block from Excel or Sheets into any cell
              </span>
            </div>
            <MeasureGrid grid={grid}
              onCell={(s, h, v) => commit(G.setCell(grid, s, h, v))}
              onRenameSize={(i, v) => commit(G.renameSize(grid, i, v))}
              onRenameHeader={(i, v) => commit(G.renameHeader(grid, i, v))}
              onPaste={(text, r, c) => {
                const res = G.pasteBlock(grid, text, r, c)
                if (!res) return false
                commit(res.grid)
                show(`Pasted ${res.rows} row${res.rows === 1 ? '' : 's'} × ${res.cols} column${res.cols === 1 ? '' : 's'}`)
                return true
              }}
              onContextMenu={setMenu}
              onAddRow={() => commit(G.insertRow(grid, grid.sizes.length))}
              onAddCol={() => commit(G.insertCol(grid, grid.headers.length))}
              onCopy={copy} />
          </div>

          <label className="block">
            <span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Note under the table</span>
            <input value={draft.note} onChange={e => onDraft({ note: e.target.value })} className={FIELD} placeholder="e.g. Measurements are of the body, not the garment" />
          </label>
        </div>

        {menu && (
          <GridContextMenu menu={menu} rowCount={grid.sizes.length} colCount={grid.headers.length} onClose={() => setMenu(null)}
            onInsertRow={at => commit(G.insertRow(grid, at))}
            onInsertCol={at => commit(G.insertCol(grid, at))}
            onSwapRows={(a, b) => commit(G.swapRows(grid, a, b))}
            onSwapCols={(a, b) => commit(G.swapCols(grid, a, b))}
            onClear={(scope, i) => commit(G.clearValues(grid, scope, i))}
            onCopy={copy} onPaste={pasteWhole}
            onDeleteRow={i => commit(G.deleteRow(grid, i))}
            onDeleteCol={i => commit(G.deleteCol(grid, i))} />
        )}

        <div className="border-t border-[var(--border-soft)] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => setWide(v => !v)}>
              {wide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span>{wide ? 'Normal size' : 'Enlarge'}</span>
            </Button>
            <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => setImportOpen(true)}>
              <Download className="h-3.5 w-3.5" /> Import table
            </Button>
            <Button size="sm" className={TOOLBTN + ' ml-auto'} onClick={close}>Done</Button>
          </div>
          <p className="mt-2 text-[11px] text-[var(--text-tertiary)]">Changes stay in the draft. Save or Publish at the top writes them to Shopify.</p>
        </div>
      </div>

      {importOpen && <ImportTableModal onClose={() => setImportOpen(false)} onImport={text => { const ok = applyImport(text); if (ok) setImportOpen(false); return ok }} />}
    </Sheet>
  )
}
