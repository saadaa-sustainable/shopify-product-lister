'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { ArrowUpRight, ChevronLeft, X } from 'lucide-react'
import { CurvedArrow } from './Visuals'
import { Sheet } from '@/components/ui/Sheet'
import { initialsOf } from '@/components/Sidebar'
import { clip, dayLabel, pageHue, sheetUrl, splitCode, splitIds, splitTitle, type ChangelogEntry } from '@/lib/website-changelog'

const LABEL = 'text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--text-tertiary)]'
const LINK = 'inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--border-primary)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-[border-color,box-shadow] hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-xs)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:min-h-10'
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

/** Paths and theme file names inside prose read as identifiers: small mono chips; full URLs are links. */
function Inline({ text }: { text: string }) {
  return <>{splitIds(text).map((p, i) => p.url
    ? <a key={i} href={p.text} target="_blank" rel="noopener noreferrer" className={`font-medium text-[var(--text-link)] underline underline-offset-2 [overflow-wrap:anywhere] ${FOCUS}`}>{p.text}</a>
    : p.id
    ? <code key={i} className="rounded-[5px] bg-[var(--bg-muted)] px-1 py-px font-mono text-[0.84em] text-[var(--text-primary)] [overflow-wrap:anywhere]">{p.text}</code>
    : p.text)}</>
}

/**
 * Prose keeps its line breaks; a paragraph of 3+ "; " clauses becomes a bullet list;
 * code-looking blocks go monospaced and wrap anywhere.
 */
function RichText({ text, small }: { text: string; small?: boolean }) {
  const size = small ? 'text-[13.5px]' : 'text-[14.5px]'
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {splitCode(text).map((p, i) => {
        if (p.code) return <pre key={i} className="m-0 min-w-0 whitespace-pre-wrap rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-3 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">{p.text}</pre>
        const clauses = p.text.split(/;\s+/).map(c => c.trim()).filter(Boolean)
        if (clauses.length >= 3) {
          return (
            <ul key={i} className={`m-0 flex min-w-0 list-none flex-col gap-2.5 p-0 leading-[1.55] text-[var(--text-mid)] ${size}`}>
              {clauses.map((c, k) => (
                <li key={k} className="flex gap-2.5">
                  <span className="mt-[8px] h-1.5 w-1.5 flex-none rounded-full bg-[var(--border-mid)]" aria-hidden="true" />
                  <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"><Inline text={c} /></span>
                </li>
              ))}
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
    <span className="inline-flex flex-none items-center justify-center rounded-full bg-[var(--brand-primary)] font-semibold text-[var(--primary-foreground)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden="true">
      {initialsOf(name)}
    </span>
  )
}

function SideCard({ label, text, after }: { label: string; text: string; after?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border p-3.5"
      style={after
        ? { borderColor: 'color-mix(in srgb, var(--brand-primary) 45%, var(--border-primary))', background: 'color-mix(in srgb, var(--brand-primary) 10%, var(--bg-white))' }
        : { borderColor: 'var(--border-soft)', background: 'var(--bg-page-alt)' }}>
      <span className={LABEL} style={after ? { color: 'var(--text-link)' } : undefined}>{label}</span>
      {text ? <RichText text={text} small /> : <span className="text-sm text-[var(--text-tertiary)]">—</span>}
    </div>
  )
}

/**
 * One change in full — the desktop side panel, the tablet drawer and the phone sheet all render this.
 * `inDialog` makes the heading the dialog's accessible title; `phone` moves the stage into the
 * sheet header and makes the sheet link a full-width button.
 */
export function EntryDetail({ entry, sheetId, inDialog, phone }: { entry: ChangelogEntry; sheetId: string; inDialog?: boolean; phone?: boolean }) {
  const { title, summary } = entry.cleanTitle ? { title: entry.cleanTitle, summary: entry.cleanSummary } : splitTitle(entry.description)
  const Heading = inDialog ? Dialog.Title : 'h2'
  const meta = [
    entry.reportedOn && entry.reportedOn !== entry.day ? `Reported ${dayLabel(entry.reportedOn)}` : '',
    entry.status,
    entry.page && entry.page !== entry.pageLabel ? `Sheet page: ${entry.page}` : '',
    entry.doc && !entry.doc.url ? `Doc: ${entry.doc.label}` : '',
  ].filter(Boolean)
  return (
    <article className="@container flex min-w-0 flex-col gap-[18px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[12.5px] text-[var(--text-secondary)]">
        <span className="max-w-full font-semibold text-[var(--text-primary)]"><PageTag page={entry.pageLabel} /></span>
        <span className="tabular-nums">· {dayLabel(entry.day)}{entry.time ? `, ${entry.time}` : ''}</span>
        {entry.by && <span>· {entry.by}</span>}
        {!phone && <span className="ml-auto"><StagePill stage={entry.stage} /></span>}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <Heading className={`font-display m-0 font-semibold leading-[1.2] tracking-[-.015em] text-[var(--text-primary)] [overflow-wrap:anywhere] ${phone ? 'text-[23px]' : 'text-[22px]'}`}>{title || 'No description'}</Heading>
        {summary && <RichText text={summary} />}
      </div>

      {(entry.before || entry.after) && (
        <section aria-label="Before and after" className="grid min-w-0 items-stretch gap-2.5 @min-[380px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <SideCard label="Before" text={entry.before} />
          <span className="self-center justify-self-center">
            <span className="hidden @min-[380px]:block"><CurvedArrow /></span>
            <span className="block @min-[380px]:hidden"><CurvedArrow vertical /></span>
          </span>
          <SideCard label="After" text={entry.after} after />
        </section>
      )}

      {entry.files.length > 0 && (
        <section className="flex min-w-0 flex-col gap-2" aria-label="Files changed">
          <h3 className={`m-0 ${LABEL}`}>Files</h3>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {entry.files.map(f => (
              <li key={f} className="min-w-0 max-w-full rounded-md bg-[var(--bg-muted)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] [overflow-wrap:anywhere]">{f}</li>
            ))}
          </ul>
        </section>
      )}

      <div className={`flex min-w-0 border-t border-[var(--border-soft)] pt-3.5 ${phone ? 'flex-col gap-3' : 'flex-wrap items-center gap-x-4 gap-y-2'}`}>
        <a href={sheetUrl(sheetId, entry.row)} target="_blank" rel="noreferrer"
          className={phone ? `${LINK} w-full justify-center text-sm` : `inline-flex min-h-10 items-center gap-1 text-[13px] font-semibold text-[var(--text-link)] hover:underline ${FOCUS}`}>
          Open row {entry.row} in the sheet <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        {entry.doc?.url && (
          <a href={entry.doc.url} target="_blank" rel="noreferrer" className={`inline-flex min-h-10 items-center gap-1 text-[13px] font-semibold text-[var(--text-link)] hover:underline ${FOCUS}`}>
            {entry.doc.label ? `Changelog doc · ${entry.doc.label}` : 'Changelog doc'} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
        {entry.codeUrl && (
          <a href={entry.codeUrl} target="_blank" rel="noreferrer" className={`inline-flex min-h-10 items-center gap-1 text-[13px] font-semibold text-[var(--text-link)] hover:underline ${FOCUS}`}>
            Code change <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
        {entry.impact && (
          <span className="min-w-0 text-[13px] text-[var(--text-tertiary)]">Area: <span className="font-mono text-xs text-[var(--text-mid)] [overflow-wrap:anywhere]">{entry.impact}</span></span>
        )}
      </div>
      {meta.length > 0 && <p className="m-0 -mt-2 text-xs text-[var(--text-tertiary)] [overflow-wrap:anywhere]">{meta.join(' · ')}</p>}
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
          <div className="flex min-h-14 items-center gap-1 border-b border-[var(--border-primary)] px-2 pt-[env(safe-area-inset-top)]">
            <button type="button" onClick={onClose} aria-label="Back to change log"
              className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-primary)] ${FOCUS}`}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-[15px] font-semibold text-[var(--text-primary)]">Change</span>
            {entry && <span className="ml-auto mr-2"><StagePill stage={entry.stage} /></span>}
          </div>
          {entry && (
            <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-[max(20px,env(safe-area-inset-bottom))] pt-[18px]">
              <EntryDetail entry={entry} sheetId={sheetId} inDialog phone />
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
