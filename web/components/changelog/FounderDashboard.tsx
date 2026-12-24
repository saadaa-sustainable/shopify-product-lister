'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, RefreshCw, ShieldCheck, GitBranch, FlaskConical, AlertTriangle } from 'lucide-react'
import type { FounderSnapshot, ChangeView } from '@/lib/shopify-change-founder'

const card = 'rounded-[14px] border border-[var(--border-primary)] bg-[var(--bg-white)] p-4'
const muted = 'text-xs text-[var(--text-secondary)]'
const heading = 'text-base font-semibold text-[var(--text-primary)]'
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 text-sm font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'
const number = (n: number) => n.toLocaleString('en-IN')
const date = (v: string) => {
  const d = new Date(v)
  return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(d) + ' IST' : 'Unknown'
}
const names = { okr: 'OKR task', master_sheet: 'Master sheet', lister: 'Lister' } as const
const status = (s: string) => s.replaceAll('_', ' ')
const messages: Record<string, string> = {
  DISABLED: 'Governance reporting is not activated. The existing Change log remains available.',
  FORBIDDEN: 'The founder view requires an authorized founder/admin account.',
  ACCESS_NOT_CONFIGURED: 'Founder access has not been configured for isolated staging.',
  REGISTER_UNAVAILABLE: 'The register could not be verified. No counts are displayed.',
}
function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className={card}><p className={muted}>{label}</p><p className="mt-1 text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">{value}</p><p className={'mt-1 '+muted}>{detail}</p></div>
}
function DeliveryStatus({ change }: { change: ChangeView }) {
  return <div className="flex flex-wrap gap-1.5">{change.deliveries.map(d => <span key={d.destination} className={'rounded-md px-2 py-1 text-xs font-medium ' + (d.state === 'verified' ? 'bg-[var(--success-bg)] text-[var(--success-text)]' : d.state === 'investigate' || d.state === 'conflict' ? 'bg-[var(--warning-bg)] text-[var(--warning-text)]' : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]')} title={d.reference ?? status(d.state)}>{names[d.destination]}: {status(d.state)}</span>)}</div>
}
export default function FounderDashboard({ changeId }: { changeId: string }) {
  const [data, setData] = useState<FounderSnapshot | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState(changeId)
  useEffect(() => setQ(changeId), [changeId])
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError(''); setData(null)
    try {
      const r = await fetch('/api/changelog/founder', { cache: 'no-store', signal })
      const body = await r.json()
      if (signal?.aborted) return
      if (!r.ok) { setError(messages[body.code] ?? 'Founder dashboard is unavailable.'); return }
      if (!body || !Array.isArray(body.changes) || !Array.isArray(body.rollouts) || !body.counts) throw Error()
      setData(body as FounderSnapshot)
    } catch { if (!signal?.aborted) setError('Founder dashboard could not be loaded.') }
    finally { if (!signal?.aborted) setLoading(false) }
  }, [])
  useEffect(() => { const c = new AbortController(); void load(c.signal); return () => c.abort() }, [load])
  const changes = useMemo(() => data?.changes.filter(c => {
    const query = q.trim().toLowerCase()
    if (query && ![c.id, c.title, c.category, c.taskId ?? '', c.rollout?.id ?? '', c.theme?.commitSha ?? ''].some(s => s.toLowerCase().includes(query))) return false
    return filter === 'all' || filter === 'review' && c.needsReview || filter === 'incomplete' && !c.reportingComplete || filter === 'theme' && !!c.theme || filter === 'rollout' && !!c.rollout
  }) ?? [], [data, filter, q])
  return <section className="mx-auto flex w-full max-w-[1400px] flex-col gap-5" aria-label="Founder dashboard">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--text-link)]">Website governance</p><h1 className="font-display text-[28px] font-semibold tracking-tight text-[var(--text-primary)]">Founder dashboard</h1><p className="mt-1 text-sm text-[var(--text-secondary)]">Approvals, reporting evidence, theme versions and experiments.</p></div>
      <button type="button" className={button} disabled={loading} onClick={() => void load()}><RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')}/>Refresh</button>
    </header>
    {loading ? <div role="status" className={card}>Loading register evidence…</div> : error ? <div role="status" className={card}><h2 className={heading}>Data unavailable</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">{error}</p></div> : data && <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]"><span>Isolated staging · latest {number(data.loaded)} of {number(data.totalRegisteredRows)} register rows. Not all Shopify activity.</span><span>Fetched {date(data.fetchedAt)}</span></div>
      <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4">
        <Stat label="Governed records" value={number(data.counts.governed)} detail="Loaded non-observation records"/>
        <Stat label="Reporting complete" value={data.counts.reportingPct === null ? '—' : data.counts.reportingPct + '%'} detail={number(data.counts.complete) + ' / ' + number(data.counts.governed) + ' with 3 current receipts'}/>
        <Stat label="Reporting incomplete" value={number(data.counts.incomplete)} detail="Governed records lacking 3 verified receipts"/>
        <Stat label="Needs review" value={number(data.counts.needsReview)} detail={number(data.counts.observed) + ' unverified observations included'}/>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className={card}>
          <h2 className={'flex items-center gap-2 ' + heading}><GitBranch className="h-4 w-4"/>Theme releases</h2>
          <p className={'mt-1 ' + muted}>Recorded commits and manifests. This view does not check the current published theme.</p>
          <div className="mt-3 flex flex-col gap-3">{data.changes.filter(c => c.theme).slice(0, 5).map(c => <div key={c.id} className="border-t border-[var(--border-soft)] pt-3"><p className="text-sm font-semibold">{c.title}</p><p className={muted}>{c.theme!.target === 'preview' ? 'Preview' : 'Main-theme target'} · manifest {c.theme!.manifest} · {date(c.at)}</p><a href={c.theme!.commitUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-[var(--text-link)]">Commit {c.theme!.commitSha.slice(0, 7)} <ArrowUpRight className="h-3 w-3"/></a></div>)}</div>
          {!data.changes.some(c => c.theme) && <p className={'mt-3 ' + muted}>No theme evidence in loaded records.</p>}
        </section>
        <section className={card}>
          <h2 className={'flex items-center gap-2 ' + heading}><FlaskConical className="h-4 w-4"/>Shopify Rollouts</h2>
          <p className={'mt-1 ' + muted}>Latest recorded snapshot per experiment in this sample; not live results.</p>
          <div className="mt-3 flex flex-col gap-3">{data.rollouts.slice(0, 5).map(r => <div key={r.id} className="border-t border-[var(--border-soft)] pt-3"><div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-semibold">Rollout {r.id.split('/').at(-1)}</p><span className={muted}>{status(r.status)}</span></div><p className={muted}>Configured allocation {r.configured}% · effective {r.effective}%</p><div className="mt-2 flex h-3 overflow-hidden rounded-full bg-[var(--bg-muted)]" aria-label={'Control '+r.controlSplit+' percent, treatment '+r.treatmentSplit+' percent'}><span className="bg-[var(--text-mid)]" style={{ width: r.controlSplit + '%' }}/><span className="bg-[var(--brand-primary)]" style={{ width: r.treatmentSplit + '%' }}/></div><p className={'mt-1 '+muted}>A {r.controlSplit}% · B {r.treatmentSplit}% of rollout · {date(r.updatedAt)}</p></div>)}</div>
          {!data.rollouts.length && <p className={'mt-3 '+muted}>No rollout evidence in loaded records.</p>}
          <p className={'mt-3 '+muted}>Conversion, ATC, revenue/session and significance: not connected. No winner is promoted here.</p>
        </section>
      </div>
      <section className={card} aria-label="Registered changes">
        <h2 className={'flex items-center gap-2 '+heading}><ShieldCheck className="h-4 w-4"/>Change register</h2>
        <div className="my-3 flex flex-wrap gap-2">
          <label className="flex-1 min-w-[180px]"><span className="sr-only">Search register</span><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Change ID, task, category, commit" className="h-11 w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 text-sm"/></label>
          <label><span className="sr-only">Filter register</span><select value={filter} onChange={e=>setFilter(e.target.value)} className="h-11 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 text-sm"><option value="all">All changes</option><option value="review">Needs review</option><option value="incomplete">Incomplete reporting</option><option value="theme">Theme</option><option value="rollout">Rollouts</option></select></label>
        </div>
        <p className={'mb-2 '+muted}>{number(changes.length)} matching loaded records</p>
        <div className="divide-y divide-[var(--border-soft)]">{changes.map(c=><article key={c.id} className="flex flex-col gap-2 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="text-sm font-semibold text-[var(--text-primary)]">{c.title}</h3><p className={muted}>{c.category} · {date(c.at)} · revision {c.revision}</p></div>{c.needsReview && <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--warning-text)]"><AlertTriangle className="h-3.5 w-3.5"/>Needs review</span>}</div>
          <p className="break-all font-mono text-xs text-[var(--text-secondary)]">{c.id}</p>
          <p className={muted}>Execution: {status(c.execution)} · Verification: {status(c.verification)} · Reporting: {c.reportingComplete?'3/3 verified':'Incomplete'}</p>
          {c.taskId && <p className={'break-all '+muted}>OKR task {c.taskId}{c.approvedBy?' · Approved profile '+c.approvedBy:''}</p>}
          <DeliveryStatus change={c}/>
          {c.revertsChangeId && <p className={'break-all '+muted}>Reverts {c.revertsChangeId}</p>}
        </article>)}</div>
        {!changes.length && <p className={'py-4 '+muted}>No matching records.</p>}
      </section>
    </>}
  </section>
}
