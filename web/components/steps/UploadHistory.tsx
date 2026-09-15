'use client'

import { useCallback, useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, ExternalLink, History, AlertTriangle, Rocket, Undo2, FileSpreadsheet, Users } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import type { UploadRun } from '@/lib/upload-history'
import type { LiveUploadProduct } from '@/app/api/shopify/upload-history/route'

const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })

const STATUS_TONE: Record<string, string> = {
  ACTIVE: 'bg-[var(--success-bg)] text-[var(--success-text)]',
  DRAFT: 'bg-[var(--warning-bg)] text-[var(--warning-text)]',
  ARCHIVED: 'bg-[var(--bg-muted)] text-[var(--text-tertiary)]',
  DELETED: 'bg-[var(--error-bg)] text-[var(--error-text)]',
}
const ROW_TONE: Record<string, string> = {
  success: 'var(--success-text)',
  partial: 'var(--warning-text)',
  error: 'var(--error-text)',
  skipped: 'var(--text-tertiary)',
}

/** Every spreadsheet upload, newest first: what each row produced, the live state of those
 *  products, the colour families rewritten afterwards, and what went wrong where. */
export function UploadHistory() {
  const toast = useToast()
  const [history, setHistory] = useState<UploadRun[]>([])
  const [products, setProducts] = useState<Record<string, LiveUploadProduct>>({})
  const [storeBase, setStoreBase] = useState('https://saadaa.in/products/')
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [busyRun, setBusyRun] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/shopify/upload-history', { cache: 'no-store' })
      const d = await r.json()
      if (r.ok) {
        setHistory(d.history ?? [])
        setProducts(d.products ?? {})
        if (d.storeBase) setStoreBase(d.storeBase)
        setOpen(prev => prev ?? d.history?.[0]?.id ?? null)
      }
    } catch { /* history is a nicety */ } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  const runAction = async (run: UploadRun, action: 'undo' | 'activate') => {
    const made = run.products.filter(p => p.id).length
    const label = action === 'undo'
      ? `Delete the ${made} product(s) this upload created? Only empty drafts can be removed.`
      : `Set ${made} product(s) live?`
    if (!window.confirm(label)) return
    setBusyRun(run.id)
    try {
      const r = await fetch('/api/shopify/upload-history', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, runId: run.id }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Failed')
      toast.show(action === 'undo' ? `Deleted ${d.done} product(s)` : `${d.done} product(s) live`, { tone: 'success' })
      if (d.errors?.length) toast.show(`${d.errors.length} product(s) had problems`, { tone: 'error' })
      await load()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
    } finally { setBusyRun(null) }
  }

  if (!loading && !history.length) return null

  return (
    <section className="solid-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="flex items-center gap-2 font-display text-[16px] font-bold" style={{ color: 'var(--text-primary)' }}>
          <History className="w-4 h-4" /> Upload history
        </h3>
        <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>{history.length} upload{history.length === 1 ? '' : 's'}</span>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-tertiary)' }}><Spinner size={16} label="Loading history" /> Loading history…</div>
      ) : (
        <div className="space-y-2">
          {history.map(run => {
            const isOpen = open === run.id
            const made = run.products.filter(p => p.id)
            const deleted = made.filter(p => !products[p.id]).length
            return (
              <div key={run.id} className="rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
                <button type="button" onClick={() => setOpen(isOpen ? null : run.id)} className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left">
                  <FileSpreadsheet className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} />
                  <span className="text-sm font-semibold truncate max-w-[16rem]" style={{ color: 'var(--text-primary)' }}>{run.filename || 'Spreadsheet upload'}</span>
                  <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>{stamp(run.ts)}{run.user ? ` · ${run.user}` : ''}</span>
                  <span className="ml-auto flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                    <span style={{ color: 'var(--success-text)' }}>{run.created} created</span>
                    {run.partial > 0 && <span style={{ color: 'var(--warning-text)' }}>{run.partial} partial</span>}
                    {run.failed > 0 && <span style={{ color: 'var(--error-text)' }}>{run.failed} failed</span>}
                    {deleted > 0 && <span style={{ color: 'var(--error-text)' }}>{deleted} since deleted</span>}
                    {run.families.length > 0 && <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {run.families.length}</span>}
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t px-3 pb-3 pt-3 space-y-4" style={{ borderColor: 'var(--border-soft)' }}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" size="sm" disabled={busyRun === run.id || !!run.undoneAt || !made.length} onClick={() => void runAction(run, 'activate')}>
                        {busyRun === run.id ? <Spinner size={14} /> : <Rocket className="w-3.5 h-3.5" />} Set live
                      </Button>
                      <Button variant="ghost" size="sm" disabled={busyRun === run.id || !!run.undoneAt || !made.length} onClick={() => void runAction(run, 'undo')}>
                        <Undo2 className="w-3.5 h-3.5" /> Undo upload
                      </Button>
                      {run.activatedAt && <span className="text-[11px]" style={{ color: 'var(--success-text)' }}>Set live {stamp(run.activatedAt)}{run.activatedBy ? ` by ${run.activatedBy}` : ''}</span>}
                      {run.undoneAt && <span className="text-[11px]" style={{ color: 'var(--error-text)' }}>Undone {stamp(run.undoneAt)}{run.undoneBy ? ` by ${run.undoneBy}` : ''}</span>}
                    </div>

                    {run.families.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-tertiary)' }}>Colour families rewritten</p>
                        <div className="flex flex-wrap gap-1.5">
                          {run.families.map(f => (
                            <span key={f.code} className="text-xs rounded-full px-2.5 py-1" style={{ background: f.error ? 'var(--error-bg)' : 'var(--bg-surface)', color: f.error ? 'var(--error-text)' : 'var(--text-secondary)' }}>
                              <b className="font-mono">{f.code}</b> · {f.members} member{f.members === 1 ? '' : 's'}{f.updated ? `, ${f.updated} written` : ''}{f.error ? ` · ${f.error}` : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-tertiary)' }}>Rows ({run.products.length})</p>
                      <div className="space-y-1.5">
                        {run.products.map(p => {
                          const live = p.id ? products[p.id] : undefined
                          const status = p.id ? (live?.status ?? 'DELETED') : null
                          return (
                            <div key={`${p.row}-${p.title}`} className="flex items-center gap-2.5 rounded-lg border p-2" style={{ borderColor: 'var(--border-soft)' }}>
                              <span className="w-9 h-11 rounded-md overflow-hidden flex-shrink-0" style={{ background: 'var(--bg-muted)' }}>
                                {live?.image ? <img src={live.image} alt="" className="w-full h-full object-cover" loading="lazy" /> : null}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-mono" style={{ color: 'var(--text-tertiary)' }}>row {p.row}</span>
                                  <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{live?.title ?? p.title}</span>
                                </span>
                                <span className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span className="text-[10px] font-semibold uppercase" style={{ color: ROW_TONE[p.status] }}>{p.status}</span>
                                  {status && <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${STATUS_TONE[status] ?? STATUS_TONE.DRAFT}`}>{status}</span>}
                                  {p.family && <span className="text-[10px] font-mono px-1.5 rounded" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>{p.family}</span>}
                                  {p.metafieldsTotal ? <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>metafields {p.metafieldsOk}/{p.metafieldsTotal}</span> : null}
                                  {p.channels ? <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{p.channels} channels</span> : null}
                                  {p.category && <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{p.category}</span>}
                                </span>
                                {p.issues?.length ? (
                                  <span className="mt-1 block text-[10.5px] leading-snug" style={{ color: 'var(--error-text)' }}>
                                    <AlertTriangle className="inline w-3 h-3 mr-1" />{p.issues.join(' · ')}
                                  </span>
                                ) : null}
                              </span>
                              {p.handle && <a href={storeBase + p.handle} target="_blank" rel="noopener noreferrer" title="Open the live product page" className="p-1" style={{ color: 'var(--text-link)' }}><ExternalLink className="w-3.5 h-3.5" /></a>}
                              {live?.adminUrl && <a href={live.adminUrl} target="_blank" rel="noopener noreferrer" title="Open in Shopify admin" className="p-1" style={{ color: 'var(--text-link)' }}><ExternalLink className="w-3.5 h-3.5" /></a>}
                            </div>
                          )
                        })}
                      </div>
                    </div>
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
