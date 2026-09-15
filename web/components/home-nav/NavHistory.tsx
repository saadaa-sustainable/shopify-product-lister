'use client'

import { useState } from 'react'
import { History, ChevronDown, ChevronUp } from 'lucide-react'
import type { NavPush } from '@/lib/nav-history'

const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })

/** Every push to the drawer, newest first — who changed what, and when. */
export function NavHistory({ history }: { history: NavPush[] }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!history.length) return null

  return (
    <section className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
      <header className="border-b px-4 py-3 sm:px-5" style={{ borderColor: 'var(--border-soft)' }}>
        <h2 className="flex items-center gap-2 text-sm font-bold"><History className="h-4 w-4" aria-hidden="true" /> Push history</h2>
        <p className="text-xs" style={{ color: 'var(--text-mid)' }}>{history.length} push{history.length === 1 ? '' : 'es'} to the drawer.</p>
      </header>
      <ul className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
        {history.map(h => {
          const isOpen = open === h.id
          return (
            <li key={h.id}>
              <button type="button" onClick={() => setOpen(isOpen ? null : h.id)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left sm:px-5">
                <span className="text-xs" style={{ color: 'var(--text-mid)' }}>{stamp(h.ts)}</span>
                <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{h.user}</span>
                <span className="ml-auto flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-mid)', fontVariantNumeric: 'tabular-nums' }}>
                  {h.added > 0 && <span style={{ color: 'var(--success-text)' }}>+{h.added}</span>}
                  {h.removed > 0 && <span style={{ color: 'var(--error-text)' }}>−{h.removed}</span>}
                  {h.edited > 0 && <span>{h.edited} edited</span>}
                  {h.reordered && <span>reordered</span>}
                  {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </span>
              </button>
              {isOpen && (
                <ul className="list-disc space-y-0.5 px-4 pb-3 pl-9 text-xs sm:px-5 sm:pl-10" style={{ color: 'var(--text-secondary)' }}>
                  {h.changes.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
