'use client'

import { useRef, useState } from 'react'
import { ChevronDown, ChevronUp, ExternalLink, History, AlertTriangle, Users, Sparkles, Undo2, Rocket, ImagePlus } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { Button } from '@/components/ui/Button'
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

  return (
    <section className="solid-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="flex items-center gap-2 font-display text-[16px] font-bold" style={{ color: 'var(--text-primary)' }}><History className="w-4 h-4" /> Launch history</h3>
        <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>{history.length} run{history.length === 1 ? '' : 's'}</span>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-tertiary)' }}><Spinner size={16} label="Loading history" /> Loading history…</div>
      ) : history.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>No launches yet. Runs from now on are recorded here — what was created, what changed on existing products, and any errors.</p>
      ) : (
        <div className="space-y-2">
          {history.map(run => {
            const isOpen = open === run.id
            const live = run.created.map(c => ({ ...c, live: products[c.id] }))
            const deleted = live.filter(c => !c.live).length
            return (
              <div key={run.id} className="rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
                <button type="button" onClick={() => setOpen(isOpen ? null : run.id)} className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left">
                  <div className="flex -space-x-1.5">
                    {run.colors.slice(0, 6).map((c, i) => <span key={i} title={`${c.name}${c.group ? ` · ${c.group}` : ''}`} className="w-6 h-6 rounded-full border-2" style={{ background: c.value, borderColor: 'var(--bg-white)' }} />)}
                  </div>
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {run.colors.map(c => c.name).join(', ')}
                    {run.family && <span className="ml-2 text-xs font-mono px-1.5 py-0.5 rounded" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>{run.family}</span>}
                  </span>
                  <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>{stamp(run.ts)} · {run.user}</span>
                  <span className="ml-auto flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                    <span>{run.success} created</span>
                    {run.failed > 0 && <span style={{ color: 'var(--error-text)' }}>{run.failed} failed</span>}
                    {deleted > 0 && <span style={{ color: 'var(--error-text)' }}>{deleted} since deleted</span>}
                    <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {run.familyUpdated.length}</span>
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t px-3 pb-3 pt-3 space-y-4" style={{ borderColor: 'var(--border-soft)' }}>
                    {/* run actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" size="sm" disabled={busyRun === run.id || !!run.undoneAt || !run.created.length} onClick={() => onActivate(run)}>
                        {busyRun === run.id ? <Spinner size={14} /> : <Rocket className="w-3.5 h-3.5" />} Set live
                      </Button>
                      <Button variant="ghost" size="sm" disabled={busyRun === run.id || !!run.undoneAt || !run.created.length} onClick={() => onUndo(run)}>
                        <Undo2 className="w-3.5 h-3.5" /> Undo run
                      </Button>
                      {run.activatedAt && <span className="text-[11px]" style={{ color: 'var(--success-text)' }}>Set live {stamp(run.activatedAt)}{run.activatedBy ? ` by ${run.activatedBy}` : ''}</span>}
                      {run.undoneAt && <span className="text-[11px]" style={{ color: 'var(--error-text)' }}>Undone {stamp(run.undoneAt)}{run.undoneBy ? ` by ${run.undoneBy}` : ''}</span>}
                      <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Set live publishes the drafts and drops the PAUSE tag. Undo deletes them — empty drafts only.</span>
                    </div>

                    {/* colours */}
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-tertiary)' }}>Colours added</p>
                      <div className="flex flex-wrap gap-2">
                        {run.colors.map((c, i) => (
                          <span key={i} className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs" style={{ borderColor: 'var(--border-soft)' }}>
                            <span className="w-3.5 h-3.5 rounded-full border" style={{ background: c.value, borderColor: 'var(--border-strong)' }} />
                            <b style={{ color: 'var(--text-primary)' }}>{c.name}</b>
                            <span className="font-mono" style={{ color: 'var(--text-tertiary)' }}>{c.value}</span>
                            {c.group && <span className="px-1.5 rounded" style={{ background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>tag {c.group}</span>}
                            <span style={{ color: 'var(--text-tertiary)' }}>{c.skus} SKUs</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* sources */}
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-tertiary)' }}>Source product{run.sources.length === 1 ? '' : 's'}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {run.sources.map(s => <a key={s.id} href={storeBase + s.handle} target="_blank" rel="noopener noreferrer" className="text-xs rounded-full px-2.5 py-1 hover:underline" style={{ background: 'var(--bg-surface)', color: 'var(--text-link)' }}>{s.title}</a>)}
                        {run.skippedSameFamily > 0 && <span className="text-xs rounded-full px-2.5 py-1" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>{run.skippedSameFamily} same-family selection{run.skippedSameFamily === 1 ? '' : 's'} skipped</span>}
                      </div>
                    </div>

                    {/* created */}
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-tertiary)' }}><Sparkles className="inline w-3 h-3 mr-1" />Products created ({run.created.length})</p>
                      {run.created.length === 0 ? <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>None.</p> : (
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {live.map(c => {
                            const status = c.live?.status ?? 'DELETED'
                            return (
                              <div key={c.id} className="flex items-center gap-2.5 rounded-lg border p-2" style={{ borderColor: 'var(--border-soft)', opacity: c.live ? 1 : 0.7 }}>
                                <span className="w-10 h-12 rounded-md overflow-hidden flex-shrink-0" style={{ background: 'var(--bg-muted)' }}>
                                  {c.live?.image ? <img src={c.live.image} alt="" className="w-full h-full object-cover" loading="lazy" /> : null}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{c.live?.title ?? c.title}</span>
                                  <span className="flex items-center gap-1.5 mt-0.5">
                                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${STATUS_TONE[status] ?? STATUS_TONE.DRAFT}`}>{status}</span>
                                    <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{c.color}</span>
                                  </span>
                                </span>
                                {c.live && <ImageDrop productId={c.id} onUpload={onUploadImage} />}
                                {c.live?.adminUrl && <a href={c.live.adminUrl} target="_blank" rel="noopener noreferrer" title="Open in Shopify admin" className="p-1" style={{ color: 'var(--text-link)' }}><ExternalLink className="w-3.5 h-3.5" /></a>}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {/* family metafield */}
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-tertiary)' }}><Users className="inline w-3 h-3 mr-1" />custom.product_variants rewritten on {run.familyUpdated.length} product{run.familyUpdated.length === 1 ? '' : 's'}</p>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {run.familyUpdated.length ? run.familyUpdated.map(f => f.title).join(' · ') : 'Not updated (run failed before the family step).'}
                      </p>
                    </div>

                    {run.errors.length > 0 && (
                      <div className="rounded-lg p-2.5 text-xs space-y-1" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
                        <p className="font-semibold flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> {run.errors.length} note{run.errors.length === 1 ? '' : 's'}</p>
                        {run.errors.slice(0, 8).map((e, i) => <p key={i}>{e}</p>)}
                        {run.errors.length > 8 && <p>… and {run.errors.length - 8} more</p>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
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
        className="p-1 rounded-md"
        style={{ color: busy ? 'var(--text-tertiary)' : 'var(--text-link)' }}
        disabled={busy}
      >
        {busy ? <Spinner size={14} /> : <ImagePlus className="w-3.5 h-3.5" />}
      </button>
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={e => { void send(e.target.files); e.target.value = '' }} />
    </>
  )
}
