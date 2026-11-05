'use client'

import { useRef, useState } from 'react'
import { ExternalLink, AlertTriangle, Users, Undo2, Rocket, ImagePlus } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { Glyph, IdChip, Panel } from '@/components/kit'
import type { LaunchRun } from '@/lib/color-launch-history'
import type { LiveProduct } from '@/app/api/shopify/color-launch-history/route'

const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })

const STATUS_TONE: Record<string, string> = {
  ACTIVE: 'bg-[var(--success-bg)] text-[var(--success-text)]',
  DRAFT: 'bg-[var(--warning-bg)] text-[var(--warning-text)]',
  ARCHIVED: 'bg-[var(--bg-muted)] text-[var(--text-tertiary)]',
  DELETED: 'bg-[var(--error-bg)] text-[var(--error-text)]',
}

interface Props {
  history: LaunchRun[]
  products: Record<string, LiveProduct>
  storeBase: string
  loading: boolean
  busyRun: string | null
  onUndo: (run: LaunchRun) => void
  onActivate: (run: LaunchRun) => void
  onUploadImage: (productId: string, file: File) => Promise<void>
}

/** Every launch run, newest first: colours added, sources used, products created (with their
 *  live status), and the existing family members whose product_variants got rewritten. */
export function ColorLaunchHistory({ history, products, storeBase, loading, busyRun, onUndo, onActivate, onUploadImage }: Props) {
  const [open, setOpen] = useState<string | null>(history[0]?.id ?? null)
  // History arrives after mount; default to the newest run once it does.
  const run = history.find(r => r.id === open) ?? history[0]

  return (
    <div className="flex flex-col gap-3">
      <Panel className="!p-0 overflow-hidden" aria-label="Launch history">
        <div className="k-phead !mb-0 px-4 pb-3 pt-4">
          <span className="k-chip"><Glyph kind="calendar" size={22} /></span>
          <span className="k-phead-txt">
            <h2 className="k-pt">Launch history</h2>
            <span className="k-ps">{history.length ? `${history.length} run${history.length === 1 ? '' : 's'} · tap one to see it` : 'Every run is recorded here'}</span>
          </span>
        </div>
        {loading ? (
          <div className="flex items-center gap-2 border-t border-[var(--k-line-4)] px-4 py-3 text-sm text-[var(--k-mute)]"><Spinner size={16} label="Loading history" /> Loading history…</div>
        ) : history.length === 0 ? (
          <p className="m-0 border-t border-[var(--k-line-4)] px-4 py-3 text-[13px] text-[var(--k-mute)]">No launches yet. Runs from now on are recorded here — what was created, what changed on existing products, and any errors.</p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto">
            {history.map(r => {
              const on = r.id === run?.id
              const deleted = r.created.filter(c => !products[c.id]).length
              return (
                <button key={r.id} type="button" onClick={() => setOpen(r.id)} aria-pressed={on}
                  className={`flex w-full flex-col gap-1 border-t border-[var(--k-line-4)] px-4 py-[12px] text-left ${on ? 'bg-[var(--k-cream-3)] shadow-[inset_3px_0_0_#F0C61E]' : 'hover:bg-[var(--k-hover)]'}`}>
                  <span className="flex w-full items-center gap-2">
                    <span className="flex">
                      {r.colors.slice(0, 6).map((c, i) => <span key={i} title={c.name} className="inline-block h-[18px] w-[18px] rounded-full border-2 border-[var(--k-paper)] shadow-[inset_0_0_0_1px_rgba(22,21,19,.25)]" style={{ background: c.value, marginLeft: i ? -6 : 0 }} />)}
                    </span>
                    {r.family && <IdChip>{r.family}</IdChip>}
                    <span className="ml-auto text-[12px] text-[var(--k-mute-2)]">{stamp(r.ts)}</span>
                  </span>
                  <span className="text-[13.5px] font-semibold">{r.colors.map(c => c.name).join(', ') || 'No colours'}</span>
                  <span className="text-[12px] tabular-nums text-[var(--k-mute)]">
                    {r.user} · {r.success} created · <span style={r.failed ? { color: 'var(--k-rust)' } : undefined}>{r.failed} failed</span>
                    {deleted > 0 && <span className="text-[var(--k-rust)]"> · {deleted} since deleted</span>}
                    {r.activatedAt && <span className="text-[var(--k-green)]"> · live</span>}
                    {r.undoneAt && <span className="text-[var(--k-rust)]"> · undone</span>}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </Panel>

      {run && (() => {
        const live = run.created.map(c => ({ ...c, live: products[c.id] }))
        return (
          <Panel soft className="k-rise flex flex-col gap-4" key={run.id}>
            <span className="k-cap">Run overview{run.family ? ` · ${run.family}` : ''}</span>

            <div className="flex flex-wrap gap-2">
              {run.colors.map((c, i) => (
                <span key={i} className="inline-flex items-center gap-2 rounded-[12px] border border-[var(--k-line-2)] bg-[var(--k-paper)] py-[4px] pl-[4px] pr-[10px] text-[13px] font-semibold">
                  <span className="h-[22px] w-[22px] rounded-[7px] shadow-[inset_0_0_0_1px_rgba(22,21,19,.25)]" style={{ background: c.value }} />
                  {c.name}
                  <span className="font-[family-name:var(--k-mono)] text-[10.5px] font-normal text-[var(--k-mute)]">{c.value}</span>
                  {c.group && <span className="text-[11px] font-semibold text-[var(--k-mute)]">tag {c.group}</span>}
                  <span className="text-[11px] font-semibold text-[var(--k-mute)]">{c.skus} SKUs</span>
                </span>
              ))}
            </div>

            <span className="text-[13px] text-[var(--k-ink-3)]">
              {run.success} product{run.success === 1 ? '' : 's'} created as drafts · custom.product_variants rewritten on {run.familyUpdated.length} product{run.familyUpdated.length === 1 ? '' : 's'}. {stamp(run.ts)} · {run.user}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="k-btn" disabled={busyRun === run.id || !!run.undoneAt || !run.created.length} onClick={() => onActivate(run)}>
                {busyRun === run.id ? <Spinner size={14} /> : <Rocket className="h-3.5 w-3.5" />} Set live
              </button>
              <button type="button" className="k-btn" disabled={busyRun === run.id || !!run.undoneAt || !run.created.length} onClick={() => onUndo(run)}>
                <Undo2 className="h-3.5 w-3.5" /> Undo run
              </button>
              {run.activatedAt && <span className="text-[11.5px] text-[var(--k-green)]">Set live {stamp(run.activatedAt)}{run.activatedBy ? ` by ${run.activatedBy}` : ''}</span>}
              {run.undoneAt && <span className="text-[11.5px] text-[var(--k-rust)]">Undone {stamp(run.undoneAt)}{run.undoneBy ? ` by ${run.undoneBy}` : ''}</span>}
              <span className="w-full text-[11.5px] text-[var(--k-mute)]">Set live publishes the drafts and drops the PAUSE tag. Undo deletes them — empty drafts only.</span>
            </div>

            <div>
              <p className="k-cap mb-1.5">Source product{run.sources.length === 1 ? '' : 's'}</p>
              <div className="flex flex-wrap gap-1.5">
                {run.sources.map(s => <a key={s.id} href={storeBase + s.handle} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[var(--k-line-2)] bg-[var(--k-paper)] px-2.5 py-1 text-xs font-semibold text-[var(--k-brown)] hover:underline">{s.title}</a>)}
                {run.skippedSameFamily > 0 && <span className="rounded-full px-2.5 py-1 text-xs" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>{run.skippedSameFamily} same-family selection{run.skippedSameFamily === 1 ? '' : 's'} skipped</span>}
              </div>
            </div>

            <div>
              <p className="k-cap mb-1.5">Products created ({run.created.length})</p>
              {run.created.length === 0 ? <p className="m-0 text-xs text-[var(--k-mute)]">None.</p> : (
                <div className="flex flex-col gap-2">
                  {live.map(c => {
                    const status = c.live?.status ?? 'DELETED'
                    return (
                      <div key={c.id} className="flex items-center gap-2.5 rounded-[12px] border border-[var(--k-line-2)] bg-[var(--k-paper)] p-2" style={{ opacity: c.live ? 1 : 0.7 }}>
                        <span className="h-12 w-10 flex-shrink-0 overflow-hidden rounded-md bg-[var(--k-chip-bg)]">
                          {c.live?.image ? <img src={c.live.image} alt="" className="h-full w-full object-contain" loading="lazy" /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold">{c.live?.title ?? c.title}</span>
                          <span className="mt-0.5 flex items-center gap-1.5">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_TONE[status] ?? STATUS_TONE.DRAFT}`}>{status}</span>
                            <span className="text-[11px] text-[var(--k-mute)]">{c.color}</span>
                          </span>
                        </span>
                        {c.live && <ImageDrop productId={c.id} onUpload={onUploadImage} />}
                        {c.live?.adminUrl && <a href={c.live.adminUrl} target="_blank" rel="noopener noreferrer" title="Open in Shopify admin" aria-label="Open in Shopify admin" className="k-icon-btn !text-[var(--k-brown)]"><ExternalLink className="h-3.5 w-3.5" /></a>}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div>
              <p className="k-cap mb-1.5"><Users className="mr-1 inline h-3 w-3" />custom.product_variants rewritten on {run.familyUpdated.length} product{run.familyUpdated.length === 1 ? '' : 's'}</p>
              <p className="m-0 text-xs leading-relaxed text-[var(--k-ink-3)]">
                {run.familyUpdated.length ? run.familyUpdated.map(f => f.title).join(' · ') : 'Not updated (run failed before the family step).'}
              </p>
            </div>

            {run.errors.length > 0 && (
              <div className="space-y-1 rounded-[12px] p-2.5 text-xs" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
                <p className="m-0 flex items-center gap-1 font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> {run.errors.length} note{run.errors.length === 1 ? '' : 's'}</p>
                {run.errors.slice(0, 8).map((e, i) => <p key={i} className="m-0">{e}</p>)}
                {run.errors.length > 8 && <p className="m-0">… and {run.errors.length - 8} more</p>}
              </div>
            )}
          </Panel>
        )
      })()}
    </div>
  )
}

/** Drop or pick an image straight onto a product the run created — the launch removes the
 *  source's media, so every new colour needs its own shots before it can go live. */
function ImageDrop({ productId, onUpload }: { productId: string; onUpload: (id: string, file: File) => Promise<void> }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const send = async (files: FileList | null) => {
    const list = Array.from(files ?? []).filter(f => f.type.startsWith('image/'))
    if (!list.length) return
    setBusy(true)
    try { for (const f of list) await onUpload(productId, f) } finally { setBusy(false) }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); void send(e.dataTransfer.files) }}
        title="Add images (click or drop)"
        aria-label="Add images to this product"
        className="k-icon-btn"
        style={{ color: busy ? 'var(--k-mute-2)' : 'var(--k-brown)' }}
        disabled={busy}
      >
        {busy ? <Spinner size={14} /> : <ImagePlus className="w-3.5 h-3.5" />}
      </button>
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={e => { void send(e.target.files); e.target.value = '' }} />
    </>
  )
}
