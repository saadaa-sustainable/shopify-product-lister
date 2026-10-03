'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { ArrowRight, ArrowUpRight, X } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { initialsOf } from '@/components/Sidebar'
import { dayLabel, sheetUrl, splitCode, type ChangelogEntry } from '@/lib/website-changelog'

const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--text-tertiary)]'
const LINK = 'inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--border-primary)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

/** Prose keeps its line breaks; code-looking blocks go monospaced and wrap anywhere. */
export function RichText({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {splitCode(text).map((p, i) => p.code
        ? <pre key={i} className="m-0 min-w-0 whitespace-pre-wrap rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-3 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">{p.text}</pre>
        : <p key={i} className="m-0 min-w-0 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere]">{p.text}</p>)}
    </div>
  )
}

export function StagePill({ stage }: { stage: string }) {
  if (!stage) return null
  const live = /prod|live/i.test(stage)
  return (
    <span className="inline-flex max-w-[11rem] shrink-0 items-center truncate rounded-full px-2.5 py-1 text-xs font-semibold"
      style={live ? { background: 'var(--success-bg)', color: 'var(--success-text)' } : { background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>
      {stage}
    </span>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  if (!value) return null
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className={EYEBROW}>{label}</dt>
      <dd className="m-0 min-w-0 whitespace-pre-wrap text-sm text-[var(--text-primary)] [overflow-wrap:anywhere]">{value}</dd>
    </div>
  )
}

function SideCard({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4">
      <span className={EYEBROW}>{label}</span>
      {text ? <RichText text={text} /> : <span className="text-sm text-[var(--text-tertiary)]">Not recorded</span>}
    </div>
  )
}

export function EntryDrawer({ entry, sheetId, onClose }: { entry: ChangelogEntry | null; sheetId: string; onClose: () => void }) {
  return (
    <Sheet open={!!entry} onOpenChange={o => { if (!o) onClose() }} side="right" width={640} label="Change details">
      {entry && (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-soft)] px-4 py-3.5 sm:px-6">
            <div className="min-w-0">
              <p className={EYEBROW}>{dayLabel(entry.day)}{entry.time ? ` · ${entry.time}` : ''} · row {entry.row}</p>
              <Dialog.Title className="font-display m-0 mt-1 text-xl font-bold tracking-[-.015em] text-[var(--text-primary)] [overflow-wrap:anywhere]">
                {entry.page || 'Change'}
              </Dialog.Title>
            </div>
            <button type="button" onClick={onClose} aria-label="Close change details"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-page-alt)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center gap-2.5">
                {entry.by && (
                  <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[var(--brand-primary)] text-[11px] font-bold text-[var(--primary-foreground)]" aria-hidden="true">{initialsOf(entry.by)}</span>
                    <span className="truncate">{entry.by}</span>
                  </span>
                )}
                {entry.status && <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)]">{entry.status}</span>}
                <StagePill stage={entry.stage} />
              </div>

              <section className="flex min-w-0 flex-col gap-2" aria-label="Change description">
                <h3 className={EYEBROW}>What changed</h3>
                {entry.description ? <RichText text={entry.description} /> : <p className="m-0 text-sm text-[var(--text-tertiary)]">No description</p>}
              </section>

              {(entry.before || entry.after) && (
                <section className="grid min-w-0 items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" aria-label="Before and after">
                  <SideCard label="Before" text={entry.before} />
                  <ArrowRight className="h-4 w-4 rotate-90 self-center justify-self-center text-[var(--text-tertiary)] sm:rotate-0" aria-hidden="true" />
                  <SideCard label="After" text={entry.after} />
                </section>
              )}

              {entry.files.length > 0 && (
                <section className="flex min-w-0 flex-col gap-2" aria-label="Code change files">
                  <h3 className={EYEBROW}>Files</h3>
                  <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                    {entry.files.map(f => (
                      <li key={f} className="min-w-0 max-w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] [overflow-wrap:anywhere]">{f}</li>
                    ))}
                  </ul>
                </section>
              )}

              <dl className="m-0 grid grid-cols-[repeat(auto-fill,minmax(min(100%,160px),1fr))] gap-4 border-t border-[var(--border-soft)] pt-5">
                <Fact label="Impact area" value={entry.impact} />
                <Fact label="Reported on" value={entry.reportedOn ? dayLabel(entry.reportedOn) : ''} />
                <Fact label="Resolved on" value={entry.resolvedOn ? dayLabel(entry.resolvedOn) : ''} />
                <Fact label="Time" value={entry.time} />
                <Fact label="Changed by" value={entry.by} />
                <Fact label="Status" value={entry.status} />
                <Fact label="Stage" value={entry.stage} />
                {entry.doc && !entry.doc.url && <Fact label="Changelog doc" value={entry.doc.label} />}
              </dl>

              <div className="flex flex-wrap gap-2">
                <a href={sheetUrl(sheetId, entry.row)} target="_blank" rel="noreferrer" className={LINK}>
                  Open row in sheet <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
                {entry.doc?.url && (
                  <a href={entry.doc.url} target="_blank" rel="noreferrer" className={LINK}>
                    {entry.doc.label ? `Changelog doc · ${entry.doc.label}` : 'Open changelog doc'} <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {entry.codeUrl && (
                  <a href={entry.codeUrl} target="_blank" rel="noreferrer" className={LINK}>
                    View code change <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Sheet>
  )
}
