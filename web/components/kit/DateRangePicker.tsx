'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { MONTHS, PRESETS, addMonths, dayLabel, monthGrid, monthStart, rangeLabel, type DateRange } from '@/lib/date-range'

/** Date range picker (ported from the DAM's components/ui/DateRangePicker, restyled to the kit): a pill showing the
 *  range; it opens a popover with presets, a two-month calendar (one on narrow screens) and Cancel / Apply. Value:
 *  IST days { from, to } ('' = open; both '' = the first preset, "Lifetime"). Days after `today` cannot be picked.
 *  Esc, Cancel and Apply close it and give focus back to the pill; a click outside closes it without applying. */

const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const same = (a: DateRange, b: DateRange) => a.from === b.from && a.to === b.to

export default function DateRangePicker({ value, onChange, today, label = 'Date range', disabled = false }: {
  value: DateRange; onChange: (v: DateRange) => void
  /** Today as an IST day (YYYY-MM-DD): presets count back from it. */
  today: string; label?: string; disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [month, setMonth] = useState(monthStart(today))   // the left-hand month
  const [pos, setPos] = useState({ top: 0, left: 0, width: 360, two: false })
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)

  const close = (focusBack: boolean) => { setOpen(false); if (focusBack) btn.current?.focus() }
  function toggle() {
    if (open) return close(false)
    const two = window.innerWidth >= 880
    setDraft(value)
    setMonth(addMonths(value.to || value.from || today, two ? -1 : 0))
    setPos(p => ({ ...p, two }))
    setOpen(true)
  }

  // below the pill, clamped to the viewport
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const r = btn.current?.getBoundingClientRect()
      if (!r) return
      const vw = window.innerWidth
      const two = vw >= 880
      const width = Math.min(two ? 840 : 360, vw - 16)
      setPos({ top: Math.min(r.bottom + 6, window.innerHeight - 60), left: Math.max(8, Math.min(r.left, vw - width - 8)), width, two })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open])

  useEffect(() => {
    if (!open) return
    pop.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"], button')?.focus()
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!btn.current?.contains(t) && !pop.current?.contains(t)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(true) } }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])

  function pick(d: string) {
    if (!draft.from || draft.to || d < draft.from) setDraft({ from: d, to: '' })
    else setDraft({ from: draft.from, to: d })
  }
  function apply() {
    onChange(draft.from && !draft.to ? { from: draft.from, to: draft.from } : draft)
    close(true)
  }

  const months = pos.two ? [month, addMonths(month, 1)] : [month]
  const atEnd = monthStart(months.at(-1)!) >= monthStart(today)
  const draftText = draft.from ? `${dayLabel(draft.from)} → ${draft.to ? dayLabel(draft.to) : 'pick the last day'}` : 'Lifetime: every order'

  return (
    <>
      <button ref={btn} type="button" className="k-drp-btn" disabled={disabled} aria-haspopup="dialog" aria-expanded={open}
        aria-label={`${label}: ${rangeLabel(value, today)}`} onClick={toggle}>
        <Calendar size={16} strokeWidth={1.8} aria-hidden="true" />
        <span>{rangeLabel(value, today)}</span>
      </button>

      {open && createPortal(
        <div ref={pop} className="k-drp" role="dialog" aria-label={label}
          style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: `calc(100dvh - ${Math.round(pos.top) + 12}px)` }}>
          <div className="k-drp-body">
            <div className="k-drp-presets" role="group" aria-label="Presets">
              {PRESETS.map(p => (
                <button key={p.id} type="button" className="k-drp-preset" aria-pressed={same(draft, p.range(today))}
                  onClick={() => { const r = p.range(today); setDraft(r); if (r.to) setMonth(addMonths(r.to, pos.two ? -1 : 0)) }}>{p.label}</button>
              ))}
            </div>
            <div className="min-w-0">
              <div className="k-drp-head">
                <button type="button" className="k-drp-nav" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
                  <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
                {months.map(m => <span key={m} className="k-drp-title" aria-live="polite">{MONTHS[Number(m.slice(5, 7)) - 1]} {m.slice(0, 4)}</span>)}
                <button type="button" className="k-drp-nav" aria-label="Next month" disabled={atEnd} onClick={() => setMonth(addMonths(month, 1))}>
                  <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
              <div className="k-drp-months">
                {months.map(m => <Month key={m} month={m} draft={draft} today={today} onPick={pick} />)}
              </div>
            </div>
          </div>
          <div className="k-drp-foot">
            <span>{draftText}</span>
            <div className="flex gap-2">
              <button type="button" className="k-btn min-h-11" onClick={() => close(true)}>Cancel</button>
              <button type="button" className="k-btn k-btn--k min-h-11" onClick={apply}>Apply</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

function Month({ month, draft, today, onPick }: { month: string; draft: DateRange; today: string; onPick: (d: string) => void }) {
  const ym = month.slice(0, 7)
  return (
    <div className="k-drp-month k-drp-grid">
      {WEEK.map(w => <span key={w} className="k-drp-wd" aria-hidden="true">{w}</span>)}
      {monthGrid(month).map(d => {
        if (d.slice(0, 7) !== ym) return <span key={d} />
        const end = d === draft.from || d === draft.to
        const inside = !!draft.from && !!draft.to && d > draft.from && d < draft.to
        return (
          <button key={d} type="button" disabled={d > today} aria-label={dayLabel(d)} aria-pressed={end || inside}
            className={`k-drp-day${end ? ' end' : inside ? ' in' : ''}${d === today ? ' today' : ''}`} onClick={() => onPick(d)}>
            {Number(d.slice(8))}
          </button>
        )
      })}
    </div>
  )
}
