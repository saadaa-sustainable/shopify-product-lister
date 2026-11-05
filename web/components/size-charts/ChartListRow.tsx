'use client'

import { Eye, MoreHorizontal, Copy, Trash2, Pencil, CircleDot, RotateCcw, XCircle, AlertTriangle } from 'lucide-react'
import { Checkbox } from '@/components/ui/Checkbox'
import { Spinner } from '@/components/ui/Spinner'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/DropdownMenu'
import { orderSizes } from '@/lib/size-charts'
import { type ChartRow, type Overlap, ago, chipFor, ruleSummary, plural } from './model'

interface Props {
  chart: ChartRow
  selected: boolean
  viewing: boolean
  busy: boolean
  onToggle: () => void
  onOpen: () => void
  onView: () => void
  onDuplicate: () => void
  onDelete: () => void
  onForget: () => void
  /** Other live charts whose conditions carry one of these terms. */
  overlaps?: Overlap[]
  /** Pointer or focus is on this row — the side overview follows it. */
  onPeek?: () => void
  /** The row the side overview is showing. */
  peeked?: boolean
}

/** One chart. Reads left to right as: what it is → what it covers → how many it reaches → when.
 *  The row itself opens the editor on click; the title stays a real button so the keyboard and a
 *  screen reader have a proper control. Secondary actions live in an overflow so the row is quiet. */
export function ChartListRow({ chart: c, selected, viewing, busy, overlaps, onToggle, onOpen, onView, onDuplicate, onDelete, onForget, onPeek, peeked }: Props) {
  const hasProducts = c.products > 0 || c.productsDraft > 0
  const when = ago(c.updatedAt)

  return (
    <div onClick={onOpen} onMouseEnter={onPeek} onFocus={onPeek}
      className={`sc-row group grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-4 sm:px-4 sm:py-3.5 ${
        selected ? 'sel' : ''} ${peeked ? 'on' : ''} ${c.deleted ? 'opacity-75' : ''}`}>

      <span onClick={e => e.stopPropagation()} className="pt-0.5 sm:pt-0">
        <Checkbox aria-label={`Select ${c.name || 'unnamed chart'}`} checked={selected} onChange={onToggle} />
      </span>

      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <button type="button" onClick={e => { e.stopPropagation(); onOpen() }}
            className="min-w-0 text-left text-[14.5px] font-semibold leading-snug text-[var(--k-ink)] focus-visible:outline-2 focus-visible:outline-[var(--k-y-line)]">
            {c.name || <span className="text-[var(--k-mute)]">Unnamed chart</span>}
          </button>
          {c.hasDraft && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning-text)]">
              <CircleDot className="h-3 w-3" /> Draft
            </span>
          )}
          {overlaps && overlaps.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning-text)]"
              title={`Same condition as ${overlaps.map(o => `${o.name} (${o.rule})`).join(', ')} — publishing either will fight over the same products`}>
              <AlertTriangle className="h-3 w-3" /> Overlaps {overlaps.length === 1 ? overlaps[0].name : `${overlaps.length} charts`}
            </span>
          )}
          {c.deleted && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--error-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--error-text)]" title={`Deleted by ${c.deleted.by}`}>
              <Trash2 className="h-3 w-3" /> Deleted
            </span>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {c.rules.length > 1 && (
            <span className="rounded-md border border-[var(--border-mid)] bg-[var(--bg-white)] px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-mid)]">
              {c.match === 'all' ? 'all' : 'any'}
            </span>
          )}
          {c.rules.slice(0, 4).map((r, i) => (
            <span key={i} className={chipFor(r.kind)} title={ruleSummary(r)}>{ruleSummary(r)}</span>
          ))}
          {c.rules.length > 4 && <span className="text-[11.5px] text-[var(--text-tertiary)]">+{c.rules.length - 4} more</span>}
          {!c.rules.length && <span className="text-[11.5px] italic text-[var(--text-tertiary)]">no conditions — assigned by hand</span>}
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--k-ink-3)]">
          <span className="k-st tabular-nums" style={{ color: hasProducts ? 'var(--k-green)' : 'var(--k-mute)' }}>
            {plural(c.products, 'product')}{c.productsDraft > 0 && <span className="font-semibold text-[#B57514]"> +{c.productsDraft} draft</span>}
          </span>
          {c.sizes.length > 0 && <span className="hidden truncate font-mono text-[11px] text-[var(--k-mute)] sm:inline">{orderSizes(c.sizes).join(' · ')}</span>}
          {when && <span className="text-[var(--k-mute-2)]">{when}</span>}
        </div>
      </div>

      {/* Actions. On a phone they become a full-width strip under the card. */}
      <div onClick={e => e.stopPropagation()}
        className="col-span-2 -mx-3 flex items-center gap-1.5 border-t border-[var(--k-line-4)] px-3 pt-2 sm:col-span-1 sm:mx-0 sm:border-0 sm:px-0 sm:pt-0">
        <button type="button" className="k-btn flex-1 !min-h-9 !text-[12.5px] sm:flex-none" onClick={onOpen}>
          {c.deleted ? <><RotateCcw className="h-3.5 w-3.5" /> Restore</> : <><Pencil className="h-3.5 w-3.5" /> Edit</>}
        </button>
        <button type="button" className="k-btn flex-1 !min-h-9 !text-[12.5px] sm:flex-none" disabled={!hasProducts || viewing} onClick={onView}>
          {viewing ? <Spinner size={14} /> : <Eye className="h-3.5 w-3.5" />} <span>Products</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="More actions" disabled={busy}
              className="k-icon-btn disabled:opacity-40">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onDuplicate}><Copy className="h-4 w-4" /> Duplicate</DropdownMenuItem>
            <DropdownMenuSeparator />
            {c.deleted
              ? <DropdownMenuItem onSelect={onForget} className="text-[var(--error-text)] data-[highlighted]:bg-[var(--error-bg)] data-[highlighted]:text-[var(--error-text)]">
                  <XCircle className="h-4 w-4" /> Remove from list
                </DropdownMenuItem>
              : <DropdownMenuItem onSelect={onDelete} className="text-[var(--error-text)] data-[highlighted]:bg-[var(--error-bg)] data-[highlighted]:text-[var(--error-text)]">
                  <Trash2 className="h-4 w-4" /> Delete
                </DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
