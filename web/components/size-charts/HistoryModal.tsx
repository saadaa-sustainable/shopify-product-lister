'use client'

import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import { ExternalLink, RotateCcw } from 'lucide-react'
import { type HistoryEntry, ago } from './model'

const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })

const TONE: Record<string, string> = {
  published: 'bg-[var(--success-bg)] text-[var(--success-text)]',
  created: 'bg-[var(--info-bg)] text-[var(--info-text)]',
  unpublished: 'bg-[var(--warning-bg)] text-[var(--warning-text)]',
  deleted: 'bg-[var(--error-bg)] text-[var(--error-text)]',
}

/** `other` is the snapshot on the opposite side of the diff; a cell that differs from it is tinted. */
function MiniTable({ tbl, other }: { tbl: NonNullable<HistoryEntry['before']>; other: NonNullable<HistoryEntry['before']> | null }) {
  const changed = (s: string, x: string) => !!other && (other.rows[s]?.[x] ?? '') !== (tbl.rows[s]?.[x] ?? '')
  return (
    <div className="overflow-x-auto rounded-lg border border-[var(--border-soft)]">
      <table className="w-full text-[12px] tabular-nums">
        <thead className="bg-[var(--bg-page-alt)]">
          <tr>
            <th className="px-2 py-1 text-left text-[10px] uppercase text-[var(--text-tertiary)]">Size</th>
            {tbl.headers.map(x => <th key={x} className="px-2 py-1 text-left text-[10px] uppercase text-[var(--text-tertiary)]">{x}</th>)}
          </tr>
        </thead>
        <tbody>
          {Object.keys(tbl.rows).map(s => (
            <tr key={s} className="border-t border-[var(--border-soft)]">
              <td className="px-2 py-1 font-semibold">{s}</td>
              {tbl.headers.map(x => <td key={x} className={`px-2 py-1 ${changed(s, x) ? 'bg-[var(--warning-bg)] font-semibold text-[var(--warning-text)]' : 'text-[var(--text-secondary)]'}`}>{tbl.rows[s]?.[x] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A timeline of publishes with what changed each time. Draft saves are not logged: they do not
 *  change the site, so they are not a change. */
export function HistoryModal({ entries, onRestore, onClose }: { entries: HistoryEntry[] | null; onRestore?: (snap: NonNullable<HistoryEntry['after']>) => void; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="History" width={640}>
      {!entries && <div className="flex justify-center py-10"><Spinner /></div>}
      {entries?.length === 0 && (
        <p className="text-sm text-[var(--text-secondary)]">Nothing recorded yet. History starts from the first publish.</p>
      )}
      {entries && entries.length > 0 && (
        <ol className="relative max-h-[62vh] space-y-4 overflow-y-auto pl-5 pr-1 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-[var(--border-soft)]">
          {entries.map((h, i) => (
            <li key={i} className="relative">
              <span className="absolute -left-5 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg-white)] bg-[var(--brand-primary)]" />
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${TONE[h.action] ?? 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'}`}>{h.action}</span>
                <span className="text-[13px] font-medium text-[var(--text-primary)]">{h.by}</span>
                {onRestore && h.after && Object.keys(h.after.rows || {}).length > 0 && (
                  <button type="button" onClick={() => onRestore(h.after!)} title="Load these measurements back into the editor"
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]">
                    <RotateCcw className="h-3 w-3" /> Restore
                  </button>
                )}
                <span className="ml-auto text-right text-[11.5px] tabular-nums text-[var(--text-tertiary)]">
                  {stamp(h.at)} <span className="text-[var(--text-tertiary)]/70">IST · {ago(h.at)}</span>
                </span>
              </div>
              {h.changes.length > 0 && (
                <ul className="mt-1.5 space-y-0.5">
                  {h.changes.map((c, j) => <li key={j} className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">· {c}</li>)}
                </ul>
              )}
              {h.products && h.products.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {h.products.map(p => {
                    const cls = 'inline-flex items-center gap-1.5 rounded-md border border-[var(--border-soft)] bg-[var(--bg-page-alt)] py-0.5 pl-0.5 pr-2 text-[12px] text-[var(--text-primary)]'
                    const thumb = p.image
                      ? <img src={p.image} alt="" className="h-6 w-6 rounded object-cover" />
                      : <span className="h-6 w-6 rounded bg-[var(--bg-muted)]" />
                    return p.adminUrl
                      ? <li key={p.id}><a href={p.adminUrl} target="_blank" rel="noreferrer" className={cls + ' hover:border-[var(--border-mid)]'}>{thumb}{p.title} <ExternalLink className="h-3 w-3 text-[var(--text-tertiary)]" /></a></li>
                      : <li key={p.id} className={cls}>{thumb}{p.title}</li>
                  })}
                </ul>
              )}
              {h.before && h.after && JSON.stringify(h.before.rows) + h.before.headers.join() !== JSON.stringify(h.after.rows) + h.after.headers.join() && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[12px] font-medium text-[var(--text-link)]">Before and after</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <div><div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">Before</div><MiniTable tbl={h.before} other={h.after} /></div>
                    <div><div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">After</div><MiniTable tbl={h.after} other={h.before} /></div>
                  </div>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  )
}
