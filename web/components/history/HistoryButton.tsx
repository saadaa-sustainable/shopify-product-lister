'use client'

import { useCallback, useState } from 'react'
import { History, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui'
import { imagesFromChangeLines, type HistoryArea, type HistoryImageChange, type ListerHistoryEntry } from '@/lib/lister-history'
import { cdnImg } from '@/lib/cdn'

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

function Thumbs({ urls, faded }: { urls: string[]; faded?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {urls.map(u => (
        <a key={u} href={u} target="_blank" rel="noreferrer" title="Open full size"
          className="block overflow-hidden rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-muted)', opacity: faded ? 0.55 : 1 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cdnImg(u, 96)} alt="" width={96} height={64} loading="lazy" decoding="async" className="h-16 w-24 object-contain" />
        </a>
      ))}
    </div>
  )
}

/** One image field: what it held before the save → what it holds after. */
function ImageChange({ c, legacy }: { c: HistoryImageChange; legacy?: boolean }) {
  const verb = legacy ? 'Set to' : !c.after.length ? 'Removed' : !c.before.length ? 'Added' : 'Replaced'
  return (
    <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-soft)' }}>
      <p className="mb-1.5 text-[11.5px] font-semibold text-[var(--text-secondary)]">
        {c.field} <span className="font-normal text-[var(--text-mid)]">· {verb}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2.5">
        {c.before.length > 0 && (
          <div>
            <p className="mb-1 text-[10.5px] uppercase tracking-wide text-[var(--text-mid)]">Before</p>
            <Thumbs urls={c.before} faded />
          </div>
        )}
        {c.before.length > 0 && c.after.length > 0 && <span aria-hidden className="text-[var(--text-mid)]">→</span>}
        {c.after.length > 0 && (
          <div>
            {!legacy && <p className="mb-1 text-[10.5px] uppercase tracking-wide text-[var(--text-mid)]">After</p>}
            <Thumbs urls={c.after} />
          </div>
        )}
      </div>
    </div>
  )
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
              // Older entries have no `images`: pull thumbnails out of their "field: <url>" lines.
              const legacy = !h.images?.length
              const { images, rest } = legacy ? imagesFromChangeLines(h.changes) : { images: h.images ?? [], rest: h.changes }
              const oneLine = rest.length === 1 && rest[0].length < 110
              return (
                <li key={h.id} style={{ borderColor: 'var(--border-soft)' }}>
                  <button type="button" onClick={() => setExpanded(isOpen ? null : h.id)} aria-expanded={isOpen}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-[var(--bg-muted)]">
                    <span className="text-[11.5px] tabular-nums text-[var(--text-mid)]">{stamp(h.at)}</span>
                    <span className="text-[12px] font-semibold text-[var(--text-primary)]">{h.by}</span>
                    <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">{h.action}</span>
                    {h.subject && <span className="truncate text-[11.5px] text-[var(--text-mid)]">{h.subject}</span>}
                    {images.length > 0 && !isOpen && (
                      <span className="flex items-center gap-1" aria-label={`${images.length} image change(s)`}>
                        {images.flatMap(c => (c.after.length ? c.after : c.before).slice(0, 1)).slice(0, 3).map(u => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={u} src={cdnImg(u, 32)} alt="" width={32} height={22} loading="lazy" className="h-[22px] w-8 rounded object-cover" />
                        ))}
                      </span>
                    )}
                    <span className="ml-auto text-[var(--text-mid)]">{isOpen ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}</span>
                    {!isOpen && oneLine && <span className="w-full truncate text-[12px] text-[var(--text-secondary)]">{rest[0]}</span>}
                  </button>
                  {isOpen && (
                    <div className="space-y-2 px-4 pb-3">
                      {rest.length > 0 && (
                        <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-[var(--text-secondary)]">
                          {rest.map((c, i) => <li key={i} className="break-words">{c}</li>)}
                        </ul>
                      )}
                      {images.length > 0 && (
                        <div className="grid gap-2 sm:grid-cols-2">{images.map((c, i) => <ImageChange key={i} c={c} legacy={legacy} />)}</div>
                      )}
                      {h.role && <p className="text-[11px] text-[var(--text-mid)]">Role: {h.role}</p>}
                    </div>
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
