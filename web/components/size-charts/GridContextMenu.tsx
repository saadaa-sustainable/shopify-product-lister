'use client'

import type { GridCellRef } from './MeasureGrid'

export interface GridMenuState extends GridCellRef { x: number; y: number }

interface Props {
  menu: GridMenuState
  rowCount: number
  colCount: number
  onClose: () => void
  onInsertRow: (at: number) => void
  onInsertCol: (at: number) => void
  onSwapRows: (a: number, b: number) => void
  onSwapCols: (a: number, b: number) => void
  onClear: (scope: 'row' | 'col' | 'all', idx: number) => void
  onCopy: () => void
  onPaste: () => void
  onDeleteRow: (idx: number) => void
  onDeleteCol: (idx: number) => void
}

const ITEM = 'block w-full px-3 py-1.5 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--brand-tint)] disabled:cursor-not-allowed disabled:text-[var(--text-tertiary)] disabled:hover:bg-transparent'
const DANGER = 'block w-full px-3 py-1.5 text-left text-[13px] text-[var(--error-text)] hover:bg-[var(--error-bg)] disabled:cursor-not-allowed disabled:text-[var(--text-tertiary)] disabled:hover:bg-transparent'
const RULE = <div className="my-1 border-t border-[var(--border-soft)]" />

/** Right-click menu for the grid. Must be rendered INSIDE the Sheet: the Sheet is a Radix modal
 *  dialog, which puts pointer-events:none on everything outside it — rendered outside, this menu
 *  painted correctly and swallowed every click. Column actions disable when the menu was opened
 *  from a size cell (col = -1), since there is no column there; row actions likewise. */
export function GridContextMenu(p: Props) {
  const { row, col } = p.menu
  const hasRow = row >= 0, hasCol = col >= 0
  const act = (fn: () => void) => () => { fn(); p.onClose() }
  const item = (label: string, fn: () => void, disabled = false) => (
    <button key={label} type="button" disabled={disabled} onClick={act(fn)} className={ITEM}>{label}</button>
  )
  // Fit the menu to the room below the cursor: start no lower than mid-screen, take what is
  // left, and scroll inside it. A fixed cap still overflowed a short viewport.
  const top = Math.max(8, Math.min(p.menu.y, window.innerHeight * 0.5))
  return (
    <>
      <div className="fixed inset-0 z-[70]" onClick={p.onClose} onContextMenu={e => { e.preventDefault(); p.onClose() }} />
      <div role="menu" className="fixed z-[71] w-56 overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] py-1 shadow-[var(--shadow-md)]"
        style={{ left: Math.min(p.menu.x, window.innerWidth - 240), top, maxHeight: window.innerHeight - top - 12 }}>
        {item('Insert row above', () => p.onInsertRow(row), !hasRow)}
        {item('Insert row below', () => p.onInsertRow(row + 1), !hasRow)}
        {item('Insert column left', () => p.onInsertCol(col), !hasCol)}
        {item('Insert column right', () => p.onInsertCol(col + 1), !hasCol)}
        {RULE}
        {item('Move row up', () => p.onSwapRows(row, row - 1), !hasRow || row === 0)}
        {item('Move row down', () => p.onSwapRows(row, row + 1), !hasRow || row === p.rowCount - 1)}
        {item('Move column left', () => p.onSwapCols(col, col - 1), !hasCol || col === 0)}
        {item('Move column right', () => p.onSwapCols(col, col + 1), !hasCol || col === p.colCount - 1)}
        {RULE}
        {item('Clear values in this row', () => p.onClear('row', row), !hasRow)}
        {item('Clear values in this column', () => p.onClear('col', col), !hasCol)}
        {item('Clear every value', () => p.onClear('all', 0))}
        {RULE}
        {item('Copy entire table', p.onCopy)}
        {item('Paste entire table', p.onPaste)}
        {RULE}
        <button type="button" disabled={!hasRow || p.rowCount <= 1} onClick={act(() => p.onDeleteRow(row))} className={DANGER}>Delete row</button>
        <button type="button" disabled={!hasCol || p.colCount <= 1} onClick={act(() => p.onDeleteCol(col))} className={DANGER}>Delete column</button>
      </div>
    </>
  )
}
