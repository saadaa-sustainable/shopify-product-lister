'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, ExternalLink, Eye, History, Layers, RefreshCw, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import type { CategoryMove, GenderDiff, PageDiff, SnapshotPush, SubPage } from '@/lib/subpage-snapshots'

const CONFIRM = 'This will write to Shopify — confirm?'
const STORE = 'https://saadaa.in'
const API = '/api/shopify/subpage-snapshots'

type PageRow = SubPage & { t: number | null; count: number }

async function post<T>(body: object): Promise<T> {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || 'Request failed')
  return json as T
}

const TONE = {
  error: { background: 'var(--error-bg)', color: 'var(--error-text)' },
  success: { background: 'var(--success-bg)', color: 'var(--success-text)' },
  warning: { background: 'var(--warning-bg)', color: 'var(--warning-text)' },
  muted: { background: 'var(--bg-muted)', color: 'var(--text-mid)' },
}

const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })

function age(t: number | null): string {
  if (!t) return 'never synced'
  const h = (Date.now() / 1000 - t) / 3600
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min ago`
  if (h < 48) return `${Math.round(h)} h ago`
  return `${Math.round(h / 24)} days ago`
}

function StoreLink({ handle }: { handle: string }) {
  if (!handle) return null
  return (
    <a href={`${STORE}/collections/${handle}`} target="_blank" rel="noreferrer"
      className="inline-flex items-center gap-0.5 font-mono text-[11px]" style={{ color: 'var(--text-link)' }}>
      /collections/{handle} <ExternalLink className="h-3 w-3" aria-hidden="true" />
    </a>
  )
}

/** Rank move as "3 → 1" with an arrow; new and gone categories say so. */
function Move({ c }: { c: CategoryMove }) {
  if (c.before === null) return <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={TONE.success}>new</span>
  if (c.after === null) return <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={TONE.error}>gone</span>
  if (c.before === c.after) return null
  const up = c.after < c.before
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <span className="inline-flex items-center gap-0.5 font-mono text-[11px]" style={{ color: up ? 'var(--success-text)' : 'var(--error-text)' }}>
      <Icon className="h-3 w-3" aria-hidden="true" />{c.before} → {c.after}
    </span>
  )
}

function GenderReport({ g }: { g: GenderDiff }) {
  const label = g.gender === 'women' ? 'Women' : 'Men'
  if (!g.categories.length) return null
  const colourMoves = g.categories.filter(c => c.before !== null && c.after !== null && c.topBefore.join('|') !== c.topAfter.join('|'))
  return (
    <div className="min-w-0 flex-1 rounded-lg border" style={{ borderColor: 'var(--border-soft)' }}>
      <p className="flex items-center justify-between px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>
        <span>{label}</span>
        <span className="normal-case" style={{ color: g.reordered ? 'var(--warning-text)' : 'var(--text-mid)' }}>{g.reordered ? 'order changes' : 'order unchanged'}</span>
      </p>
      <ol className="divide-y text-xs" style={{ borderColor: 'var(--border-soft)' }}>
        {g.categories.map(c => (
          <li key={c.name} className="flex items-center gap-2 px-3 py-1" style={{ opacity: c.after === null ? 0.55 : 1 }}>
            <span className="w-6 flex-shrink-0 font-mono" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>{c.after ?? '–'}</span>
            <span className="min-w-0 flex-1 truncate" style={{ textDecoration: c.after === null ? 'line-through' : undefined }}>{c.name}</span>
            <Move c={c} />
          </li>
        ))}
      </ol>
      {colourMoves.length > 0 && (
        <div className="space-y-1.5 border-t px-3 py-2 text-[11px]" style={{ borderColor: 'var(--border-soft)' }}>
          <p className="font-bold" style={{ color: 'var(--text-secondary)' }}>Top colours</p>
          {colourMoves.map(c => (
            <div key={c.name}>
              <p className="font-semibold">{c.name}</p>
              <p style={{ color: 'var(--text-mid)' }}>{c.topBefore.join(', ') || '–'}</p>
              <p style={{ color: 'var(--text-primary)' }}>→ {c.topAfter.join(', ') || '–'}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function PageReport({ d }: { d: PageDiff }) {
  const tone = d.error ? TONE.error : d.changed ? TONE.warning : TONE.muted
  return (
    <section className="overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
      <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs font-bold" style={{ background: 'var(--bg-page-alt)' }}>
        <span>{d.page.title}</span>
        <span className="flex items-center gap-2 font-mono font-normal" style={{ fontVariantNumeric: 'tabular-nums' }}>
          <span style={{ color: 'var(--text-mid)' }}>{d.beforeCount} → {d.afterCount} products</span>
          {d.added.length > 0 && <span style={{ color: 'var(--success-text)' }}>+{d.added.length}</span>}
          {d.removed.length > 0 && <span style={{ color: 'var(--error-text)' }}>−{d.removed.length}</span>}
          <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={tone}>{d.error ? 'will not publish' : d.changed ? 'changes' : 'up to date'}</span>
        </span>
      </header>
      {d.error && (
        <p className="flex items-start gap-1.5 px-3 py-2 text-xs" style={TONE.error}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" /> {d.error}
        </p>
      )}
      <div className="flex flex-col gap-2 p-2 sm:flex-row">
        {d.genders.map(g => <GenderReport key={g.gender} g={g} />)}
      </div>
      {(d.added.length > 0 || d.removed.length > 0) && (
        <details className="border-t px-3 py-2 text-[11px]" style={{ borderColor: 'var(--border-soft)' }}>
          <summary className="cursor-pointer font-semibold" style={{ color: 'var(--text-link)' }}>Added / removed products</summary>
          <ul className="mt-1 space-y-0.5">
            {d.added.map(t => <li key={`a-${t}`} style={{ color: 'var(--success-text)' }}>+ {t}</li>)}
            {d.removed.map(t => <li key={`r-${t}`} style={{ color: 'var(--error-text)' }}>− {t}</li>)}
          </ul>
        </details>
      )}
    </section>
  )
}

function PushHistory({ history }: { history: SnapshotPush[] }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!history.length) return null
  return (
    <section className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
      <header className="border-b px-4 py-3 sm:px-5" style={{ borderColor: 'var(--border-soft)' }}>
        <h2 className="flex items-center gap-2 text-sm font-bold"><History className="h-4 w-4" aria-hidden="true" /> History</h2>
        <p className="text-xs" style={{ color: 'var(--text-mid)' }}>Last {history.length} sync{history.length === 1 ? '' : 's'} that wrote to the theme.</p>
      </header>
      <ul className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
        {history.map(h => {
          const isOpen = open === h.id
          return (
            <li key={h.id}>
              <button type="button" onClick={() => setOpen(isOpen ? null : h.id)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left sm:px-5">
                <span className="text-xs" style={{ color: 'var(--text-mid)' }}>{stamp(h.ts)}</span>
                <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{h.user}</span>
                <span className="ml-auto flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-mid)', fontVariantNumeric: 'tabular-nums' }}>
                  {h.written > 0 && <span style={{ color: 'var(--success-text)' }}>{h.written} written</span>}
                  {h.failed > 0 && <span style={{ color: 'var(--error-text)' }}>{h.failed} refused</span>}
                  {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </span>
              </button>
              {isOpen && (
                <ul className="list-disc space-y-0.5 px-4 pb-3 pl-9 text-xs sm:px-5 sm:pl-10" style={{ color: 'var(--text-secondary)' }}>
                  {h.lines.map((l, i) => <li key={i}>{l}</li>)}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function SubpagesPage() {
  const toast = useToast()
  const [pages, setPages] = useState<PageRow[]>([])
  const [history, setHistory] = useState<SnapshotPush[]>([])
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<PageDiff[] | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [asking, setAsking] = useState(false)
  const [syncing, setSyncing] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const d = await post<{ pages: PageRow[]; history: SnapshotPush[] }>({ action: 'status' })
      setPages(d.pages)
      setHistory(d.history)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the sub-pages', { tone: 'error' })
    } finally { setLoading(false) }
  }, [toast])

  useEffect(() => { void load() }, [load])

  const runPreview = async () => {
    setShowPreview(true); setPreview(null); setPreviewing(true)
    try {
      const d = await post<{ diffs: PageDiff[] }>({ action: 'preview' })
      setPreview(d.diffs)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Preview failed', { tone: 'error' })
      setShowPreview(false)
    } finally { setPreviewing(false) }
  }

  const sync = async () => {
    setSyncing(true)
    try {
      const d = await post<{ written: string[] }>({ action: 'publish' })
      toast.show(d.written.length ? `${d.written.length} snapshot${d.written.length === 1 ? '' : 's'} published` : 'Every snapshot was already up to date', { tone: 'success' })
    } catch (e) {
      // A refused page still lets the others publish, so reload either way.
      toast.show(e instanceof Error ? e.message : 'Sync failed', { tone: 'error' })
    } finally {
      setSyncing(false); setAsking(false); setShowPreview(false)
      void load()
    }
  }

  const changes = preview?.filter(d => d.changed || d.error).length ?? 0

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-[62ch] text-xs" style={{ color: 'var(--text-mid)' }}>
          Each sub-page paints from a product snapshot that ranks categories and colours by
          0.7 × 30-day units sold + 0.3 × units in stock. The nightly job rebuilds every snapshot so the order follows sales.
          A rebuild with no products, or one that loses more than half of them, is refused.
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" className="text-xs" onClick={() => void runPreview()} disabled={previewing || syncing || !pages.length}>
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview nightly sync
          </Button>
          <Button size="sm" className="text-xs" onClick={() => setAsking(true)} disabled={syncing || !pages.length} loading={syncing}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Sync now
          </Button>
        </div>
      </div>

      {loading && !pages.length && <div className="py-10 text-center"><Spinner /></div>}
      {!loading && !pages.length && (
        <EmptyState icon={<Layers className="h-6 w-6" />} title="No sub-pages found" hint="The live theme has no templates/collection.shop-sub-*.json with a source collection." />
      )}

      {pages.length > 0 && (
        <section className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
          <ul className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
            {pages.map(p => (
              <li key={p.source} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{p.title}</p>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                    <StoreLink handle={p.source} />
                    <StoreLink handle={p.men} />
                    <StoreLink handle={p.women} />
                  </div>
                </div>
                <div className="text-right text-[11px]" style={{ color: 'var(--text-mid)', fontVariantNumeric: 'tabular-nums' }}>
                  <p title={p.t ? stamp(new Date(p.t * 1000).toISOString()) : undefined}
                    style={{ color: p.t && Date.now() / 1000 - p.t > 36 * 3600 ? 'var(--warning-text)' : undefined }}>
                    Synced {age(p.t)}
                  </p>
                  <p>{p.count} products</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <PushHistory history={history} />

      <Modal open={showPreview} onClose={() => setShowPreview(false)} title="Preview nightly sync" width={860}>
        {previewing && <div className="py-10 text-center"><Spinner /><p className="mt-2 text-xs" style={{ color: 'var(--text-mid)' }}>Rebuilding every snapshot from the live catalogue…</p></div>}
        {preview && (
          <>
            <p className="mb-2 text-xs" style={{ color: 'var(--text-mid)' }}>
              {changes} of {preview.length} page{preview.length === 1 ? '' : 's'} change. Nothing is written until you sync.
            </p>
            <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
              {preview.map(d => <PageReport key={d.page.source} d={d} />)}
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="secondary" size="sm" className="text-xs" onClick={() => setShowPreview(false)}>Close</Button>
              <Button size="sm" className="text-xs" disabled={!changes} onClick={() => setAsking(true)}>Sync now</Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={asking} onClose={() => !syncing && setAsking(false)} title="Sync sub-page snapshots">
        <p className="text-xs" style={{ color: 'var(--text-mid)' }}>
          Rebuilds every sub-page snapshot from the live catalogue and writes the changed ones to the live theme.
        </p>
        <p className="mt-3 text-sm font-bold" style={{ color: 'var(--warning-text)' }}>{CONFIRM}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" size="sm" className="text-xs" onClick={() => setAsking(false)} disabled={syncing}>Cancel</Button>
          <Button size="sm" className="text-xs" loading={syncing} disabled={syncing} onClick={() => void sync()}>Confirm</Button>
        </div>
      </Modal>
    </div>
  )
}
