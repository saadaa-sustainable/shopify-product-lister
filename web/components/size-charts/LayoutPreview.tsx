'use client'

import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { type Grid, cellOf } from '@/lib/size-chart-grid'
import { CARD, CARD_HEAD, H_CARD, SUB, TOOLBTN } from './model'

/** The chart as a shopper sees it. Read-only on purpose: editing lives in the side panel, so
 *  this can stay a faithful rendering instead of a grid of inputs. Selecting it opens the panel. */
export function LayoutPreview({ grid, note, onEdit }: { grid: Grid; note: string; onEdit: () => void }) {
  const { sizes, headers } = grid
  return (
    <section className={CARD}>
      <div className={CARD_HEAD}>
        <div className="min-w-0">
          <h2 className={H_CARD}>Size chart</h2>
          <p className={SUB}>{sizes.length} sizes · {headers.length} measurements · inches, shoppers can switch to cm</p>
        </div>
        <Button size="sm" variant="secondary" className={TOOLBTN} onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" /> Edit table
        </Button>
      </div>

      <div className="p-3 sm:p-4">
        <button type="button" onClick={onEdit}
          className="block w-full overflow-x-auto rounded-xl border border-[var(--border-soft)] text-left transition-[border-color,box-shadow] hover:border-[var(--brand-primary)] hover:shadow-[var(--shadow-glow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
          <table className="w-full text-[13px] tabular-nums sm:text-sm">
            <caption className="sr-only">Size measurements in inches. Select to edit.</caption>
            <thead className="bg-[var(--bg-page-alt)]">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">Size</th>
                {headers.map(h => <th key={h} className="px-3 py-2.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {sizes.map(sz => (
                <tr key={sz} className="border-t border-[var(--border-soft)]">
                  <td className="whitespace-nowrap px-3 py-2 font-semibold text-[var(--text-primary)]">{sz}</td>
                  {headers.map(h => (
                    <td key={h} className="px-3 py-2 text-[var(--text-secondary)]">
                      {cellOf(grid, sz, h) || <span className="text-[var(--text-tertiary)]">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
              {!sizes.length && <tr><td colSpan={headers.length + 1} className="px-3 py-10 text-center text-[13px] text-[var(--text-tertiary)]">No sizes yet — select Edit table.</td></tr>}
            </tbody>
          </table>
        </button>
        {note && <p className="mt-3 px-1 text-[12.5px] font-medium text-[var(--text-secondary)]">{note}</p>}
      </div>
    </section>
  )
}
