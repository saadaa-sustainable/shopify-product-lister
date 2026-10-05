'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, ExternalLink, AlertTriangle, Rocket, Undo2, FileSpreadsheet, Users, Download, RefreshCw, Pin, GitCompare, RotateCcw } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Panel } from '@/components/kit'
import { useToast } from '@/components/ui/Toast'
import { useWizard } from '@/context/wizard'
import type { UploadRun } from '@/lib/upload-history'
import { statsFor, ordered, runToCsv, diffRuns } from '@/lib/upload-history-view'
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
export function UploadHistory({ onLoaded }: { onLoaded?: (d: { history: UploadRun[]; products: Record<string, LiveUploadProduct> }) => void } = {}) {
  const toast = useToast()
  // A ref, so a new callback each parent render does not re-create load() and refetch.
  const onLoadedRef = useRef(onLoaded)
  useEffect(() => { onLoadedRef.current = onLoaded })
  const { dispatch } = useWizard()
  const [history, setHistory] = useState<UploadRun[]>([])
  const [products, setProducts] = useState<Record<string, LiveUploadProduct>>({})
  const [storeBase, setStoreBase] = useState('https://saadaa.in/products/')
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [busyRun, setBusyRun] = useState<string | null>(null)
  const [busyRow, setBusyRow] = useState<string | null>(null)
  const [compare, setCompare] = useState<string[]>([])
  const [showCompare, setShowCompare] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/shopify/upload-history', { cache: 'no-store' })
      const d = await r.json()
      if (r.ok) {
        setHistory(d.history ?? [])
        setProducts(d.products ?? {})
        if (d.storeBase) setStoreBase(d.storeBase)
        setOpen(prev => prev ?? d.history?.[0]?.id ?? null)
        onLoadedRef.current?.({ history: d.history ?? [], products: d.products ?? {} })
      }
    } catch { /* history is a nicety */ } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])


  const downloadCsv = (run: UploadRun) => {
    const blob = new Blob([runToCsv(run)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `upload-${(run.filename || 'batch').replace(/\.[^.]+$/, '')}-${run.ts.slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  /** Loads the rows that failed back into the wizard, as if that short sheet had been picked. */
  const rerunFailed = (run: UploadRun) => {
    const rows = (run.failedRows ?? []).map(r => r.data).filter(Boolean)
    if (!rows.length) { toast.show('No stored rows for this upload', { tone: 'error' }); return }
    if (!window.confirm(`Load ${rows.length} failed row(s) from "${run.filename ?? 'this upload'}" into the wizard? Anything currently loaded is replaced.`)) return
    dispatch({ type: 'LOAD_FILE', filename: `${run.filename ?? 'upload'} (failed rows)`, rows })
    toast.show(`${rows.length} row(s) loaded — validate, then publish`, { tone: 'success' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  /** Re-sends just the metafields, category and channels for a product that already exists. */
  const retryRow = async (run: UploadRun, row: number, productId: string) => {
    const stored = run.failedRows?.find(r => r.row === row)?.data
    if (!stored) { toast.show('That row was not stored, so it cannot be retried', { tone: 'error' }); return }
    setBusyRow(`${run.id}:${row}`)
    try {
      const r = await fetch('/api/shopify/upload-retry', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, row: stored, suggestedCategory: run.products.find(p => p.row === row)?.category }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Retry failed')
      toast.show(d.ok ? `Row ${row} clean now` : `Row ${row} still has ${d.issues.length} issue(s)`, { tone: d.ok ? 'success' : 'error' })
      await load()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Retry failed', { tone: 'error' })
    } finally { setBusyRow(null) }
  }

  const togglePin = async (run: UploadRun) => {
    try {
      const r = await fetch('/api/shopify/upload-history', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pin', runId: run.id }),
      })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await load()
    } catch (e) { toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' }) }
  }

  const toggleCompare = (id: string) =>
    setCompare(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id].slice(-2))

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
    <Panel id="history" className="scroll-mt-16" glyph="calendar" title="Upload history" sub="Every run, who ran it, what it created"
      actions={<span className="text-[13px] text-[var(--k-mute)]">{history.length} upload{history.length === 1 ? '' : 's'}</span>}>

      {!loading && history.length > 0 && (() => {
        const s = statsFor(history)
        return (
          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-[16px] border border-[var(--k-line-2)] bg-[var(--k-cream-3)] px-4 py-3">
            <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>Last 7 days</span>
            <span className="text-[13px]" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}><b style={{ color: 'var(--text-primary)' }}>{s.created}</b> created</span>
            <span className="text-[13px]" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}><b style={{ color: 'var(--text-primary)' }}>{s.runs}</b> upload{s.runs === 1 ? '' : 's'}</span>
            <span className="text-[13px]" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}><b style={{ color: s.failureRate > 20 ? 'var(--error-text)' : 'var(--text-primary)' }}>{s.failureRate}%</b> not clean</span>
            {s.worstMetafield && (
              <span className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                most failed: <b className="font-mono text-[12px]" style={{ color: 'var(--text-primary)' }}>{s.worstMetafield.key}</b> ×{s.worstMetafield.count}
              </span>
            )}
            {compare.length > 0 && (
              <span className="ml-auto flex items-center gap-2">
                <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>{compare.length}/2 picked</span>
                <Button variant="secondary" size="sm" disabled={compare.length !== 2} onClick={() => setShowCompare(true)}>
                  <GitCompare className="w-3.5 h-3.5" /> Compare
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setCompare([])}>Clear</Button>
              </span>
            )}
          </div>
        )
      })()}

      {loading ? (
        <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-tertiary)' }}><Spinner size={16} label="Loading history" /> Loading history…</div>
      ) : (
        <div className="space-y-2">
          {ordered(history).map(run => {
            const isOpen = open === run.id
            const made = run.products.filter(p => p.id)
            const deleted = made.filter(p => !products[p.id]).length
            return (
              <div key={run.id} className={`rounded-[16px] border ${isOpen ? 'border-[var(--k-line-hover)] bg-[var(--k-paper)]' : 'border-[var(--k-line-2)] bg-[var(--k-cream-4)]'}`}>
                <button type="button" onClick={() => setOpen(isOpen ? null : run.id)} className="w-full min-h-[44px] flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left">
                  <FileSpreadsheet className="w-4 h-4 flex-shrink-0" style={{ color: run.pinned ? 'var(--text-link)' : 'var(--text-tertiary)' }} />
                  <span className="min-w-0 break-all font-[family-name:var(--k-mono)] text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{run.filename || 'Spreadsheet upload'}</span>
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

                <div className="flex flex-wrap items-center gap-2 px-3 pb-2 -mt-1">
                  <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer" style={{ color: 'var(--text-tertiary)' }}>
                    <input type="checkbox" checked={compare.includes(run.id)} onChange={() => toggleCompare(run.id)} />
                    compare
                  </label>
                  <button type="button" onClick={() => void togglePin(run)} title={run.pinned ? 'Unpin' : 'Pin so it is never aged out'}
                    className="inline-flex items-center gap-1 text-[11px]" style={{ color: run.pinned ? 'var(--text-link)' : 'var(--text-tertiary)' }}>
                    <Pin className="w-3 h-3" /> {run.pinned ? 'pinned' : 'pin'}
                  </button>
                  <button type="button" onClick={() => downloadCsv(run)} className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-link)' }}>
                    <Download className="w-3 h-3" /> CSV
                  </button>
                  {(run.failedRows?.length ?? 0) > 0 && (
                    <button type="button" onClick={() => rerunFailed(run)} className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-link)' }}>
                      <RefreshCw className="w-3 h-3" /> re-run {run.failedRows!.length} failed row{run.failedRows!.length === 1 ? '' : 's'}
                    </button>
                  )}
                </div>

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
                            <div key={`${p.row}-${p.title}`} className="flex items-center gap-2.5 rounded-[12px] border border-[var(--k-line-4)] bg-[var(--k-paper)] p-2">
                              <span className="w-9 h-11 rounded-md overflow-hidden flex-shrink-0 bg-[var(--k-chip-bg)]">
                                {live?.image ? <img src={live.image} alt="" className="w-full h-full object-contain" loading="lazy" /> : null}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-baseline gap-1.5">
                                  <span className="flex-none text-[10px] font-mono" style={{ color: 'var(--text-tertiary)' }}>row {p.row}</span>
                                  <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{live?.title ?? p.title}</span>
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
                              {p.id && (p.status === 'partial' || p.status === 'error') && run.failedRows?.some(r => r.row === p.row) && (
                                <button type="button" title="Re-send metafields, category and channels" disabled={busyRow === `${run.id}:${p.row}`}
                                  onClick={() => void retryRow(run, p.row, p.id)} className="p-1" style={{ color: 'var(--text-link)' }}>
                                  {busyRow === `${run.id}:${p.row}` ? <Spinner size={14} /> : <RotateCcw className="w-3.5 h-3.5" />}
                                </button>
                              )}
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
      {showCompare && compare.length === 2 && (() => {
        const [a, b] = compare.map(id => history.find(h => h.id === id)!).filter(Boolean)
        if (!a || !b) return null
        // Older on the left, so "changed" reads as a progression.
        const [left, right] = new Date(a.ts) <= new Date(b.ts) ? [a, b] : [b, a]
        const rows = diffRuns(left, right)
        const KIND_LABEL: Record<string, string> = {
          'changed': 'outcome changed', 'only-b': 'only in the newer', 'only-a': 'only in the older', 'same': 'unchanged',
        }
        const KIND_TONE: Record<string, string> = {
          'changed': 'var(--warning-text)', 'only-b': 'var(--success-text)', 'only-a': 'var(--error-text)', 'same': 'var(--text-tertiary)',
        }
        return (
          <Modal open onClose={() => setShowCompare(false)} title="Compare uploads" width={760}>
            <p className="text-xs mb-3" style={{ color: 'var(--text-tertiary)' }}>
              <b style={{ color: 'var(--text-primary)' }}>{left.filename ?? 'older'}</b> {stamp(left.ts)}
              {'  →  '}
              <b style={{ color: 'var(--text-primary)' }}>{right.filename ?? 'newer'}</b> {stamp(right.ts)}
              {' · matched by product name'}
            </p>
            <div className="space-y-1 max-h-[55vh] overflow-y-auto">
              {rows.map((d, i) => (
                <div key={i} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5" style={{ borderColor: 'var(--border-soft)' }}>
                  <span className="text-[10px] font-semibold uppercase w-[8.5rem] flex-shrink-0" style={{ color: KIND_TONE[d.kind] }}>{KIND_LABEL[d.kind]}</span>
                  <span className="text-xs font-medium truncate flex-1" style={{ color: 'var(--text-primary)' }}>{d.title}</span>
                  <span className="text-[11px] flex-shrink-0" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                    {d.statusA ?? '—'}{d.statusB !== undefined && d.statusB !== d.statusA ? ` → ${d.statusB}` : ''}
                    {d.rowA != null && <span className="ml-2">row {d.rowA}{d.rowB != null && d.rowB !== d.rowA ? ` → ${d.rowB}` : ''}</span>}
                  </span>
                </div>
              ))}
            </div>
          </Modal>
        )
      })()}
    </Panel>
  )
}
