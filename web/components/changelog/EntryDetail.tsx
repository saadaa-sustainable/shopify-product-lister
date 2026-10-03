'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { initialsOf } from '@/components/Sidebar'
import { clip, dayLabel, pageHue, sheetUrl, splitCode, splitIds, splitTitle, type ChangelogEntry } from '@/lib/website-changelog'

const LABEL = 'text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--text-tertiary)]'
const LINK = 'inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--border-primary)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-[border-color,box-shadow] hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-xs)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:min-h-10'
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

/** Paths and theme file names inside prose read as identifiers: small mono chips, not links. */
function Inline({ text }: { text: string }) {
  return <>{splitIds(text).map((p, i) => p.id
    ? <code key={i} className="rounded-[5px] bg-[var(--bg-muted)] px-1 py-px font-mono text-[0.84em] text-[var(--text-primary)] [overflow-wrap:anywhere]">{p.text}</code>
    : p.text)}</>
}

/**
 * Prose keeps its line breaks; a paragraph of 3+ "; " clauses becomes a bullet list;
 * code-looking blocks go monospaced and wrap anywhere.
 */
function RichText({ text, small }: { text: string; small?: boolean }) {
  const size = small ? 'text-[13.5px]' : 'text-[15px]'
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {splitCode(text).map((p, i) => {
        if (p.code) return <pre key={i} className="m-0 min-w-0 whitespace-pre-wrap rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-3 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">{p.text}</pre>
        const clauses = p.text.split(/;\s+/).map(c => c.trim()).filter(Boolean)
        if (clauses.length >= 3) {
          return (
            <ul key={i} className={`m-0 flex min-w-0 list-disc flex-col gap-1.5 pl-5 leading-relaxed text-[var(--text-secondary)] marker:text-[var(--border-strong)] [overflow-wrap:anywhere] ${size}`}>
              {clauses.map((c, k) => <li key={k} className="whitespace-pre-wrap pl-0.5"><Inline text={c} /></li>)}
            </ul>
          )
        }
        return <p key={i} className={`m-0 min-w-0 whitespace-pre-wrap leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere] ${size}`}><Inline text={p.text} /></p>
      })}
    </div>
  )
}

export function StagePill({ stage }: { stage: string }) {
  if (!stage) return null
  const live = /prod|live/i.test(stage)
  return (
    <span className="inline-flex max-w-[11rem] shrink-0 items-center truncate rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={live ? { background: 'var(--success-bg)', color: 'var(--success-text)' } : { background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
      {stage}
    </span>
  )
}

/** A normalised page label (see pageLabel) with its colour dot; long labels are clipped, full text on hover. */
export function PageTag({ page }: { page: string }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5" title={page.length > 32 ? page : undefined}>
      <span className="h-2 w-2 flex-none rounded-full" style={{ background: pageHue(page) }} aria-hidden="true" />
      <span className="truncate">{clip(page)}</span>
    </span>
  )
}

export function Initials({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <span className="inline-flex flex-none items-center justify-center rounded-full bg-[var(--brand-primary)] font-bold text-[var(--primary-foreground)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden="true">
      {initialsOf(name)}
    </span>
  )
}

function SideCard({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-page-alt)] p-3.5">
      <span className={LABEL}>{label}</span>
      {text ? <RichText text={text} small /> : <span className="text-sm text-[var(--text-tertiary)]">—</span>}
    </div>
  )
}

/**
 * One change in full — the desktop side panel, the tablet drawer and the phone sheet all render this.
 * `inDialog` makes the heading the dialog's accessible title.
 */
export function EntryDetail({ entry, sheetId, inDialog }: { entry: ChangelogEntry; sheetId: string; inDialog?: boolean }) {
  const { title, summary } = splitTitle(entry.description)
  const Heading = inDialog ? Dialog.Title : 'h2'
  const facts: [string, string][] = [
    ['Impact area', entry.impact],
    ['Page as written', entry.page !== entry.pageLabel ? entry.page : ''],
    ['Reported on', entry.reportedOn ? dayLabel(entry.reportedOn) : ''],
    ['Resolved on', entry.resolvedOn ? dayLabel(entry.resolvedOn) : ''],
    ['Status', entry.status],
    ['Changelog doc', entry.doc && !entry.doc.url ? entry.doc.label : ''],
  ]
  return (
    <article className="@container flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-[var(--text-secondary)]">
        <span className="max-w-full font-semibold text-[var(--text-primary)]"><PageTag page={entry.pageLabel} /></span>
        <span className="tabular-nums">{dayLabel(entry.day)}{entry.time ? ` · ${entry.time}` : ''}</span>
        {entry.by && <span className="inline-flex items-center gap-1.5"><Initials name={entry.by} />{entry.by}</span>}
        <StagePill stage={entry.stage} />
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <Heading className="font-display m-0 text-[21px] font-bold leading-tight tracking-[-.015em] text-[var(--text-primary)] [overflow-wrap:anywhere]">{title || 'No description'}</Heading>
        {summary && <RichText text={summary} />}
      </div>

      {(entry.before || entry.after) && (
        <section aria-label="Before and after" className="grid min-w-0 items-stretch gap-2 @min-[520px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <SideCard label="Before" text={entry.before} />
          <ArrowRight className="h-4 w-4 rotate-90 self-center justify-self-center text-[var(--text-tertiary)] @min-[520px]:rotate-0" aria-hidden="true" />
          <SideCard label="After" text={entry.after} />
        </section>
      )}

      {entry.files.length > 0 && (
        <section className="flex min-w-0 flex-col gap-2" aria-label="Files changed">
          <h3 className={`m-0 ${LABEL}`}>Files</h3>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {entry.files.map(f => (
              <li key={f} className="min-w-0 max-w-full rounded-md border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-2 py-0.5 font-mono text-xs text-[var(--text-primary)] [overflow-wrap:anywhere]">{f}</li>
            ))}
          </ul>
        </section>
      )}

      <dl className="m-0 grid grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-x-4 gap-y-3 border-t border-[var(--border-soft)] pt-4">
        {facts.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-0.5">
            <dt className={LABEL}>{k}</dt>
            <dd className={`m-0 min-w-0 whitespace-pre-wrap text-[var(--text-primary)] [overflow-wrap:anywhere] ${k === 'Impact area' ? 'font-mono text-[12.5px]' : 'text-[13.5px]'}`}>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap gap-2">
        <a href={sheetUrl(sheetId, entry.row)} target="_blank" rel="noreferrer" className={LINK}>
          Open row in sheet <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </a>
        {entry.doc?.url && (
          <a href={entry.doc.url} target="_blank" rel="noreferrer" className={LINK}>
            {entry.doc.label ? `Changelog doc · ${entry.doc.label}` : 'Changelog doc'} <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
        {entry.codeUrl && (
          <a href={entry.codeUrl} target="_blank" rel="noreferrer" className={LINK}>
            Code change <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>
    </article>
  )
}

/** 768–1100 px content width: the detail slides in from the right. */
export function DetailDrawer({ entry, sheetId, onClose }: { entry: ChangelogEntry | null; sheetId: string; onClose: () => void }) {
  return (
    <Sheet open={!!entry} onOpenChange={o => { if (!o) onClose() }} side="right" width={480} label="Change details">
      {entry && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border-soft)] py-1.5 pl-5 pr-2">
            <span className={LABEL}>Row {entry.row}</span>
            <button type="button" onClick={onClose} aria-label="Close change details"
              className={`flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-page-alt)] hover:text-[var(--text-primary)] ${FOCUS}`}>
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5"><EntryDetail entry={entry} sheetId={sheetId} inDialog /></div>
        </div>
      )}
    </Sheet>
  )
}

/** Phone: a full-screen sheet with a back button. */
export function DetailScreen({ entry, sheetId, onClose }: { entry: ChangelogEntry | null; sheetId: string; onClose: () => void }) {
  return (
    <Dialog.Root open={!!entry} onOpenChange={o => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }} tabIndex={-1} className="animate-slide-up fixed inset-0 z-[60] flex flex-col bg-[var(--bg-white)] outline-none">
          <div className="flex items-center gap-1 border-b border-[var(--border-soft)] px-1.5 pb-1.5 pt-[max(6px,env(safe-area-inset-top))]">
            <button type="button" onClick={onClose}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--text-primary)] ${FOCUS}`}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Changes
            </button>
            {entry && <span className={`ml-auto pr-3 ${LABEL}`}>Row {entry.row}</span>}
          </div>
          {entry && (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-5">
              <EntryDetail entry={entry} sheetId={sheetId} inDialog />
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
