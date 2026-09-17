'use client'

import { Plus, Copy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { type Grid, cellOf } from '@/lib/size-chart-grid'
import { TOOLBTN } from './model'

export interface GridCellRef { row: number; col: number }

interface Props {
  grid: Grid
  onCell: (size: string, header: string, value: string) => void
  onRenameSize: (idx: number, name: string) => void
  onRenameHeader: (idx: number, name: string) => void
  /** Return true to take over the paste; false lets the browser paste a single value. */
  onPaste: (text: string, row: number, col: number) => boolean
  onContextMenu: (at: { x: number; y: number } & GridCellRef) => void
  onAddRow: () => void
  onAddCol: () => void
  onCopy: () => void
}

const HEAD = 'px-2 py-1.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]'
const NAME = 'w-full min-w-[76px] rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[11px] font-semibold uppercase hover:border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:bg-[var(--brand-tint)] focus:outline-none'
const CELL = 'min-h-[38px] w-full min-w-[92px] rounded-md border border-transparent bg-transparent px-1.5 py-1.5 text-[13px] tabular-nums text-[var(--text-primary)] hover:border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:bg-[var(--brand-tint)] focus:outline-none'

const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }

/** The editable grid. Headers and size labels are inputs, not text — renaming a column in Kiwi
 *  is a click, and the comma fields above are for bulk edits, not for fixing one typo. Rendered
 *  the same way in the panel and enlarged, so the two can never drift. */
/** Enter and the arrow keys walk the grid like a spreadsheet. Left/right only leave a cell when
 *  the caret is already at its edge, so editing inside a value still works. */
function navigate(e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) {
  const el = e.currentTarget
  let r = row, c = col
  if (e.key === 'Enter' || e.key === 'ArrowDown') r++
  else if (e.key === 'ArrowUp') r--
  else if (e.key === 'ArrowRight' && el.selectionStart === el.value.length) c++
  else if (e.key === 'ArrowLeft' && el.selectionStart === 0) c--
  else return
  const next = el.closest('table')?.querySelector<HTMLInputElement>(`input[data-cell="${r}:${c}"]`)
  if (!next) return
  e.preventDefault(); next.focus(); next.select()
}

export function MeasureGrid({ grid, onCell, onRenameSize, onRenameHeader, onPaste, onContextMenu, onAddRow, onAddCol, onCopy }: Props) {
  const { sizes, headers } = grid
  const menu = (e: React.MouseEvent, row: number, col: number) => {
    e.preventDefault()
    onContextMenu({ x: e.clientX, y: e.clientY, row, col })
  }
  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)]">
        <table className="w-full">
          <caption className="sr-only">Edit size measurements in inches. Right click a cell for row and column actions.</caption>
          <thead className="bg-[var(--bg-page-alt)]">
            <tr>
              <th className={HEAD + ' whitespace-nowrap'}>Size</th>
              {headers.map((h, col) => (
                <th key={col} className={HEAD} onContextMenu={e => menu(e, -1, col)}>
                  <input key={h} aria-label={`Measurement ${col + 1} name`} defaultValue={h}
                    onBlur={e => onRenameHeader(col, e.target.value)} onKeyDown={blurOnEnter}
                    className={NAME + ' text-[var(--text-tertiary)]'} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sizes.map((sz, row) => (
              <tr key={row} className="border-t border-[var(--border-soft)]">
                <td className="px-1 py-1" onContextMenu={e => menu(e, row, -1)}>
                  <input key={sz} aria-label={`Size ${row + 1} name`} defaultValue={sz}
                    onBlur={e => onRenameSize(row, e.target.value)} onKeyDown={blurOnEnter}
                    className={NAME + ' text-[var(--text-primary)]'} />
                </td>
                {headers.map((h, col) => (
                  <td key={col} className="px-1 py-1" onContextMenu={e => menu(e, row, col)}>
                    <input aria-label={`${sz} ${h} in inches`} value={cellOf(grid, sz, h)} data-cell={`${row}:${col}`}
                      onChange={e => onCell(sz, h, e.target.value)} onKeyDown={e => navigate(e, row, col)}
                      onPaste={e => { if (onPaste(e.clipboardData.getData('text/plain'), row, col)) e.preventDefault() }}
                      placeholder={'35" - 36"'} className={CELL} />
                  </td>
                ))}
              </tr>
            ))}
            {!sizes.length && <tr><td colSpan={headers.length + 1} className="px-3 py-8 text-center text-[13px] text-[var(--text-tertiary)]">No sizes yet — add a row.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="secondary" className={TOOLBTN} onClick={onAddRow}><Plus className="h-3.5 w-3.5" /> Row</Button>
        <Button size="sm" variant="secondary" className={TOOLBTN} onClick={onAddCol}><Plus className="h-3.5 w-3.5" /> Column</Button>
        <Button size="sm" variant="secondary" className={TOOLBTN} onClick={onCopy}><Copy className="h-3.5 w-3.5" /> Copy table</Button>
        <span className="ml-auto text-[11px] text-[var(--text-tertiary)]">Right-click a cell for more · ⌘Z undo</span>
      </div>
    </div>
  )
}
