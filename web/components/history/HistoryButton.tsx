'use client'

import { useCallback, useState } from 'react'
import { History, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui'
import type { HistoryArea, ListerHistoryEntry } from '@/lib/lister-history'

const stamp = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })

interface Props {
  area: HistoryArea
  /** Limit to one subject (e.g. a collection GID). */
  subjectId?: string
  /** Modal title, e.g. "Collections history" or the collection's name. */
  title: string
  /** Compact button for in-page headers. */
  size?: 'sm' | 'md'
}

/** "History" button → who changed what, and when, on this page. Loads on open, newest first. */
export function HistoryButton({ area, subjectId, title, size = 'md' }: Props) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<ListerHistoryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const qs = new URLSearchParams({ area, ...(subjectId ? { subject: subjectId } : {}) })
      const res = await fetch(`/api/lister-history?${qs}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Could not load history')
      setEntries(json.entries as ListerHistoryEntry[])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load history')
    } finally {
      setLoading(false)
    }
  }, [area, subjectId])

  const openModal = () => { setOpen(true); void load() }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-[var(--border-primary)] bg-[var(--bg-surface)] font-semibold leading-none text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${size === 'sm' ? 'px-2.5 py-1.5 text-[11.5px]' : 'px-[0.7rem] py-[0.45rem] text-[12px]'}`}
      >
        <History size={13} aria-hidden /> History
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={title} width={760}>
        <div className="-mt-2 mb-3 flex items-center gap-2">
          <p className="text-[12.5px] text-[var(--text-tertiary)]">
            Every change made from this page — who, what and when. Newest first.
          </p>
          <button type="button" onClick={() => void load()} disabled={loading}
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-[var(--text-link)] hover:opacity-75 disabled:opacity-40">
            <RotateCcw size={12} aria-hidden /> Refresh
          </button>
        </div>

        {loading && !entries && <div className="flex justify-center py-10"><Spinner size={22} label="Loading history" /></div>}
        {error && <p className="rounded-lg bg-[var(--error-bg)] px-3 py-2 text-[12.5px] text-[var(--error-text)]">{error}</p>}
        {entries && entries.length === 0 && !error && (
          <p className="py-8 text-center text-[13px] text-[var(--text-tertiary)]">
            No changes recorded yet. Every save from now on shows up here.
          </p>
        )}

        {entries && entries.length > 0 && (
          <ul className="max-h-[60vh] divide-y overflow-y-auto rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
            {entries.map(h => {
              const isOpen = expanded === h.id
              const oneLine = h.changes.length === 1 && h.changes[0].length < 110
              return (
                <li key={h.id} style={{ borderColor: 'var(--border-soft)' }}>
                  <button type="button" onClick={() => setExpanded(isOpen ? null : h.id)} aria-expanded={isOpen}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-[var(--bg-muted)]">
                    <span className="text-[11.5px] tabular-nums text-[var(--text-mid)]">{stamp(h.at)}</span>
                    <span className="text-[12px] font-semibold text-[var(--text-primary)]">{h.by}</span>
                    <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">{h.action}</span>
                    {h.subject && <span className="truncate text-[11.5px] text-[var(--text-mid)]">{h.subject}</span>}
                    <span className="ml-auto text-[var(--text-mid)]">{isOpen ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}</span>
                    {!isOpen && oneLine && <span className="w-full truncate text-[12px] text-[var(--text-secondary)]">{h.changes[0]}</span>}
                  </button>
                  {isOpen && (
                    <ul className="list-disc space-y-0.5 px-4 pb-3 pl-9 text-[12px] text-[var(--text-secondary)]">
                      {h.changes.map((c, i) => <li key={i} className="break-words">{c}</li>)}
                      {h.role && <li className="list-none pl-0 text-[11px] text-[var(--text-mid)]">Role: {h.role}</li>}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Modal>
    </>
  )
}
