'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Search, X } from 'lucide-react'
import { clip, pageHue } from '@/lib/website-changelog'

export interface FilterSel { pages: string[]; people: string[]; stages: string[] }
export type FilterOptions = Record<keyof FilterSel, { value: string; count: number }[]>

const SECTIONS: { key: keyof FilterSel; label: string }[] = [
  { key: 'pages', label: 'Page' },
  { key: 'people', label: 'Changed by' },
  { key: 'stages', label: 'Stage' },
]
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

export const selCount = (s: FilterSel) => s.pages.length + s.people.length + s.stages.length

/** Three checkable lists with counts; edits a draft until Apply. */
function FilterLists({ options, value, onApply, touch }: { options: FilterOptions; value: FilterSel; onApply: (s: FilterSel) => void; touch: boolean }) {
  const [draft, setDraft] = useState(value)
  const [find, setFind] = useState('')
  const toggle = (k: keyof FilterSel, v: string) =>
    setDraft(d => ({ ...d, [k]: d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v] }))
  const row = touch ? 'min-h-11' : 'min-h-9'

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {SECTIONS.map(({ key, label }) => {
          const all = options[key]
          if (!all.length) return null
          const list = key === 'pages' && find ? all.filter(o => o.value.toLowerCase().includes(find.toLowerCase())) : all
          return (
            <fieldset key={key} className="m-0 border-0 p-0 pb-3 [&+fieldset]:border-t [&+fieldset]:border-[var(--border-soft)] [&+fieldset]:pt-3">
              <legend className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--text-tertiary)]">{label}</legend>
              {key === 'pages' && all.length > 8 && (
                <label className="relative mb-1.5 flex items-center">
                  <span className="sr-only">Find a page</span>
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden="true" />
                  <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Find a page"
                    className={`${touch ? 'h-11' : 'h-9'} w-full min-w-0 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] pl-8 pr-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] ${FOCUS}`} />
                </label>
              )}
              <ul className={`m-0 list-none p-0 ${key === 'pages' && !touch ? 'max-h-60 overflow-y-auto' : ''}`}>
                {list.map(o => (
                  <li key={o.value}>
                    <label className={`flex ${row} cursor-pointer items-center gap-2.5 rounded-lg px-1.5 text-[13.5px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-page-alt)]`}>
                      <input type="checkbox" checked={draft[key].includes(o.value)} onChange={() => toggle(key, o.value)}
                        className="h-4 w-4 flex-none accent-[var(--brand-hover)]" />
                      {key === 'pages' && <span className="h-2 w-2 flex-none rounded-full" style={{ background: pageHue(o.value) }} aria-hidden="true" />}
                      <span className="min-w-0 flex-1 truncate" title={o.value.length > 32 ? o.value : undefined}>{key === 'pages' ? clip(o.value) : o.value}</span>
                      <span className="flex-none text-xs tabular-nums text-[var(--text-tertiary)]">{o.count}</span>
                    </label>
                  </li>
                ))}
                {!list.length && <li className="px-1.5 py-2 text-[13px] text-[var(--text-tertiary)]">No page matches</li>}
              </ul>
            </fieldset>
          )
        })}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-soft)] px-4 py-3">
        <button type="button" onClick={() => setDraft({ pages: [], people: [], stages: [] })} disabled={!selCount(draft)}
          className={`${touch ? 'min-h-11' : 'min-h-9'} rounded-lg px-3 text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-40 ${FOCUS}`}>
          Clear
        </button>
        <button type="button" onClick={() => onApply(draft)}
          className={`${touch ? 'min-h-11' : 'min-h-9'} rounded-lg bg-[var(--text-primary)] px-4 text-[13px] font-semibold text-[var(--bg-white)] transition-shadow hover:shadow-[var(--shadow-md)] ${FOCUS}`}>
          Apply{selCount(draft) ? ` · ${selCount(draft)}` : ''}
        </button>
      </div>
    </>
  )
}

/** Desktop: a popover under the Filters button; closes on Escape or a click outside. */
export function FilterPopover({ open, onClose, children, ...props }: {
  open: boolean; onClose: () => void; children: ReactNode; options: FilterOptions; value: FilterSel; onApply: (s: FilterSel) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [maxH, setMaxH] = useState(560)
  useEffect(() => {
    if (!open) return
    // Fit between the button and the bottom of the window so Apply is always reachable.
    const bottom = ref.current?.getBoundingClientRect().bottom ?? 0
    setMaxH(Math.max(260, Math.min(560, window.innerHeight - bottom - 24)))
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key) }
  }, [open, onClose])
  return (
    <div ref={ref} className="relative">
      {children}
      {open && (
        <div role="dialog" aria-label="Filters"
          style={{ maxHeight: maxH }}
          className="animate-spring-up absolute right-0 top-full z-30 mt-2 flex w-[340px] flex-col rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] shadow-[var(--shadow-lg)]">
          <FilterLists {...props} touch={false} />
        </div>
      )}
    </div>
  )
}

/** Phone: the same lists in a bottom sheet. */
export function FilterSheet({ open, onClose, ...props }: {
  open: boolean; onClose: () => void; options: FilterOptions; value: FilterSel; onApply: (s: FilterSel) => void
}) {
  return (
    <Dialog.Root open={open} onOpenChange={o => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-[60] bg-[rgba(26,23,18,0.42)]" />
        <Dialog.Content className="animate-slide-up fixed inset-x-0 bottom-0 z-[60] flex max-h-[85dvh] flex-col rounded-t-[20px] border-t border-[var(--border-primary)] bg-[var(--bg-white)] pb-[env(safe-area-inset-bottom)] outline-none">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-soft)] py-1.5 pl-4 pr-1.5">
            <Dialog.Title className="font-display m-0 text-base font-semibold text-[var(--text-primary)]">Filters</Dialog.Title>
            <Dialog.Description className="sr-only">Filter changes by page, person and stage</Dialog.Description>
            <Dialog.Close aria-label="Close filters" className={`flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] ${FOCUS}`}>
              <X className="h-5 w-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <FilterLists {...props} touch />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
