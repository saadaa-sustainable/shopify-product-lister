'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ArrowRight, Mail, Phone, User, X } from 'lucide-react'
import { CREDIT_KINDS, DEBIT_KINDS, KIND_LABEL, NEEDS_ORDER, SHEET_COLUMNS, lineCode, normOrder, todayIST, addDays, canSendAgain, parseAmount, adjustRequest, finishedHeadline, ORDER_RE, isWalletManager, limitError, maySendAgain, type Kind, type ListerKind } from '@/lib/wallet-rules'
import { useWalletMe } from './me'

/** Wallet: a 1:1 port of canvas v4 https://claude.ai/artifact/VoEivYEFJd5Pu1sEABJqDn (boards Main, Holders, Customer, Ledger,
 *  Entry, Adjust, Bulk, PhoneMain, PhoneBulk). Tabs (?tab=): overview · customers · ledger · adjust · bulk · team (bulk and team: lead and admin); detail views ?customer=<id>, ?line=<id>.
 *  Data: GET/POST /api/wallet, /api/wallet/bulk. Every add/deduct is confirmed in a popup first. */

type Dir = 'credit' | 'debit'
interface Line {
  held?: boolean; id: number; customer_gid: string; customer_name: string; customer_contact?: string; direction: Dir; kind: Kind; amount: number; balance_after: number | null; balance_before: number | null
  expires_on: string | null; reason: string; order_ref: string | null; team_note: string | null; source: 'lister' | 'bulk' | 'shopify'; actor: string | null; batch_id: string | null
  idempotency_key: string; status: 'pending' | 'synced' | 'failed'; shopify_txn_gid: string | null; error: string | null; created_at: string; synced_at: string | null
}
interface Account { history_loaded_at?: string | null; customer_gid: string; display_name: string; contact_hint: string; balance: number; expiring_30d: number; next_expiry_on: string | null; last_line_at: string | null; synced_at: string | null }
interface Card { expiry_known?: boolean; id: string; name: string; contact: string; email?: string; phone?: string; orders: number; balance: number; expiring_30d?: number; next_expiry_on?: string | null; last_line_at?: string | null }
interface Page<T> { rows: T[]; total: number; page: number; size: number }
interface Batch { id: string; code: string; file_name: string; rows_total: number; rows_ready: number; rows_to_fix: number; amount_total: number; status: string; rows_done: number; rows_failed: number; created_by?: string | null; confirmed_by?: string | null; started_at?: string | null; finished_at?: string | null; created_at: string; mode?: 'rows' | 'job'; job_stage?: string | null; job_note?: string | null; job_done?: number | null; job_total?: number | null }

// paise are shown when there are any: the screen must say what is sent
const inr = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 })}`
const UNCONFIRMED = 'Not confirmed yet. Do not add it again. We keep checking with Shopify.'
const signed = (l: Pick<Line, 'direction' | 'amount'>) => `${l.direction === 'credit' ? '+' : '−'}${inr(l.amount)}`
const IST = { timeZone: 'Asia/Kolkata' } as const
const asDate = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00+05:30` : s)
const day = (s: string | null, year = true) => (s ? asDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), ...IST }).replace('Sept', 'Sep') : '')
const time = (s: string) => new Date(s).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, ...IST })
const ymd = (s: string) => new Date(new Date(s).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)
const plural = (n: number, w: string) => `${n.toLocaleString('en-IN')} ${w}${n === 1 ? '' : 's'}`
const custParam = (gid: string) => gid.split('/').pop() ?? gid
const custId = (gid: string) => `#CUST-${custParam(gid)}`
const contactBits = (c: Card) => (c.contact ?? '').split(/ \| | · /).filter(Boolean)
const mailOf = (c: Card) => c.email ?? contactBits(c).find(p => p.includes('@')) ?? ''
const phoneOf = (c: Card) => c.phone ?? contactBits(c).find(p => !p.includes('@')) ?? ''
const inr2 = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?'
const first = (n: string) => n.split(/\s+/)[0] || n
const relDay = (s: string | null) => {
  if (!s) return '—'
  const d = ymd(s), t = todayIST()
  return d === t ? 'Today' : d === addDays(t, -1) ? 'Yesterday' : day(s, false)
}
const amtClass = (l: Line) => (l.status !== 'synced' ? 'bad' : l.direction === 'credit' ? 'add' : '')
const whyLine = (l: Line, withKind = false) => [withKind && KIND_LABEL[l.kind], l.reason || (l.order_ref && `Order ${l.order_ref}`),
  l.expires_on && `expires ${day(l.expires_on, false)}`, l.source === 'shopify' ? 'Shopify' : l.actor].filter(Boolean).join(' · ')

async function api<T>(url: string, body?: unknown, method = 'POST'): Promise<T> {
  const r = await fetch(url, body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok && !(j && (j.line || j.batch))) throw new Error(j.error ?? `HTTP ${r.status}`)
  return j as T
}

function useLoad<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!url) return
    setError(null)
    try { setData(await api<T>(url)) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }, [url])
  useEffect(() => { load() }, [load])
  return { data, error, load, setData }
}

const TABS = [
  { id: 'overview', label: 'Overview' }, { id: 'customers', label: 'Customers' }, { id: 'ledger', label: 'Ledger' },
  { id: 'adjust', label: 'Add or deduct' }, { id: 'bulk', label: 'Bulk credit' }, { id: 'team', label: 'Team' },
] as const
const tabsFor = (role: string) => TABS.filter(t => isWalletManager(role) || (t.id !== 'bulk' && t.id !== 'team'))

/** Send again shows only where the server would allow it. */
function useMaySend() {
  const me = useWalletMe()
  return (l: Line) => canSendAgain(l) && maySendAgain(me.role, me.email, l.actor) && !limitError(me.role, l.amount)
}

type Go = (to: { tab?: string; customer?: string; line?: number }, push?: boolean) => void

export default function WalletPage() {
  return <Suspense fallback={<div className="wl"><div className="wl-skel" /></div>}><WalletScreen /></Suspense>
}

function WalletScreen() {
  const router = useRouter(), pathname = usePathname(), params = useSearchParams()
  const tabParam = params.get('tab') ?? 'overview'
  const customer = params.get('customer'), line = params.get('line')
  const me = useWalletMe()
  const tab = tabsFor(me.role).some(t => t.id === tabParam) ? tabParam : 'overview'
  const [preset, setPreset] = useState<{ card: Card; dir: Dir } | null>(null)
  // One URL write per move, so tab/customer/line never race each other.
  const go: Go = useCallback((to, push = true) => {
    const q = new URLSearchParams()
    if (to.tab && to.tab !== 'overview') q.set('tab', to.tab)
    if (to.customer) q.set('customer', custParam(to.customer))
    if (to.line) q.set('line', String(to.line))
    const url = q.size ? `${pathname}?${q}` : pathname
    if (push) router.push(url, { scroll: false }); else router.replace(url, { scroll: false })
  }, [pathname, router])
  const adjust = (card: Card | null, dir: Dir) => { setPreset(card ? { card, dir } : null); go({ tab: 'adjust' }) }

  let body
  if (line) body = <LineView id={Number(line)} go={go} onCorrect={adjust} />
  else if (customer) body = <CustomerView id={customer} go={go} onAdjust={adjust} />
  else {
    const tabs = <Tabs value={tab} onChange={t => { if (t === 'adjust') setPreset(null); go({ tab: t }, false) }} />
    if (tab === 'customers') body = <>{tabs}<Customers go={go} /></>
    else if (tab === 'ledger') body = <Ledger go={go} tabs={tabs} />
    else if (tab === 'adjust') body = <>{tabs}<Adjust preset={preset} go={go} key={preset ? `${preset.card.id}:${preset.dir}` : 'new'} /></>
    else if (tab === 'bulk') body = <>{tabs}<Bulk go={go} /></>
    else if (tab === 'team') body = <>{tabs}<Team /></>
    else body = <Overview go={go} tabs={tabs} />
  }
  return <div className="wl">{body}</div>
}

function Tabs({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const me = useWalletMe()
  return (
    <nav className="wl-tabs" aria-label="Wallet pages">
      {tabsFor(me.role).map(t => <button key={t.id} type="button" className={`wl-tab${value === t.id ? ' on' : ''}`} aria-current={value === t.id ? 'page' : undefined} onClick={() => onChange(t.id)}>{t.label}</button>)}
    </nav>
  )
}

function Hero({ kick, title, count, text, children }: { kick: string; title: string; count?: string; text?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="wl-hero">
      <div className="grow">
        <span className="wl-kick">{kick}</span>
        <h1 className="wl-h1">{title}{count && <span className="wl-count">{count}</span>}</h1>
        {text && <p className="text">{text}</p>}
      </div>
      {children && <div className="wl-acts hero-acts">{children}</div>}
    </header>
  )
}

function Failed({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div className="wl-panel wl-banner">
      <span className="wl-st bad" />
      <span style={{ flex: '1 1 300px', fontSize: 14 }}>Could not load: {error}</span>
      <button type="button" className="wl-btn" onClick={retry}>Try again</button>
    </div>
  )
}

/** Determinate bar with the step in words on the left and the % on the right. */
function Working({ label, pct, done = false }: { label: string; pct: number; done?: boolean }) {
  return (
    <div className="wl-work" role="status" aria-live="polite">
      <div className="wl-work-top"><span className="wl-ell">{label}</span><b className="num">{pct}%</b></div>
      <div className={`wl-progress${done ? ' done' : ''}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><span style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

/** A request with no progress events of its own: eases toward 95% over about `ms`, the caller jumps it to 100 on the
 *  answer. Honest enough for a 1–2 s Shopify call, and the bar never sits still. */
function useCreep(on: boolean, ms: number) {
  const [pct, setPct] = useState(0)
  useEffect(() => {
    if (!on) { setPct(0); return }
    const t0 = performance.now()
    let raf = 0
    const tick = () => { setPct(Math.min(95, Math.round(95 * (1 - Math.exp(-2.5 * (performance.now() - t0) / ms))))); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [on, ms])
  return pct
}

/** Re-renders every second while `on`, for clocks. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { if (!on) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [on])
  return now
}
const dur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` }
/** Started · time so far · time left, from the start time and the share done (an upload-style estimate). */
function runClock(startedAt: string | null, finishedAt: string | null, pct: number, running: boolean, now: number): string {
  if (!startedAt) return ''
  const t0 = Date.parse(startedAt)
  const start = `Started ${time(startedAt)}`
  if (!running) return finishedAt ? `${start} · took ${dur(Date.parse(finishedAt) - t0)}` : start
  const gone = now - t0
  const left = pct >= 2 && pct < 100 && gone >= 10_000 ? (gone * (100 - pct)) / pct : null
  const eta = left === null ? 'working out time left' : left < 60_000 ? 'under a minute left' : `about ${Math.ceil(left / 60_000)} min left`
  return `${start} · ${dur(gone)} so far · ${eta}`
}

function Confirm({ title, text, yes, busyText = 'Sending…', busy, onYes, onNo, working }: { title: string; text: string; yes: string; busyText?: string; busy: boolean; onYes: () => void; onNo: () => void; working?: { title: string; label: string; pct: number; done: boolean } | null }) {
  return (
    <div className="wl-dlg-bg" onClick={e => { if (e.target === e.currentTarget && !busy) onNo() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="wl-cf" className="wl-dlg wl-pop">
        <h2 id="wl-cf">{working ? working.title : title}</h2>
        {working ? <Working label={working.label} pct={working.pct} done={working.done} /> : <>
          <p className="text">{text}</p>
          <div className="wl-acts">
            <button type="button" className="wl-btn" onClick={onNo} disabled={busy}>Cancel</button>
            <button type="button" className="wl-btn y" onClick={onYes} disabled={busy}>{busy ? busyText : yes}</button>
          </div>
        </>}
      </div>
    </div>
  )
}

function Steps({ items, step, done = false }: { items: { l: string; sub?: string }[]; step: number; done?: boolean }) {
  return (
    <ol className="wl-steps" aria-label="Steps">
      {items.map((it, i) => {
        const past = i + 1 < step || done, now = i + 1 === step && !done
        return (
          <li key={it.l} className={`${past ? 'past' : now ? 'now' : ''}${i < items.length - 1 ? ' grow' : ''}`} aria-current={now ? 'step' : undefined}>
            <span className="n">{past ? '✓' : i + 1}</span>
            <span className="l">{it.l}{it.sub && <span className="sub">{it.sub}</span>}</span>
            {i < items.length - 1 && <span className="bar" />}
          </li>
        )
      })}
    </ol>
  )
}

function Retry({ line, go, onDone }: { line: Line; go: Go; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  async function resend() {
    setBusy(true); setMsg(null)
    try { await api('/api/wallet', { action: 'resend', id: line.id }); onDone() } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const canSend = useMaySend()(line)
  return (
    <div className="wl-panel wl-banner">
      <span className="wl-st bad" />
      <span style={{ flex: '1 1 300px', fontSize: 14 }}>
        <button type="button" className="wl-link" style={{ color: 'var(--k-ink)', fontSize: 14 }} onClick={() => go({ line: line.id })}><b>{line.customer_name}&apos;s {inr(line.amount)} {KIND_LABEL[line.kind].toLowerCase()}</b></button>
        {line.status === 'failed' ? ` was refused by Shopify${line.error ? `: ${line.error}` : ''}` : `: ${UNCONFIRMED}`}
        {msg && <span className="err" style={{ display: 'block' }}>{msg}</span>}
      </span>
      {canSend && <button type="button" className="wl-btn k" style={{ minHeight: 36 }} onClick={resend} disabled={busy}>{busy ? 'Checking Shopify…' : 'Send again'}</button>}
    </div>
  )
}

// ── Overview (board Main) ─────────────────────────────────────────────────────────────────────────

interface OverviewData {
  figures: { held: number; holders: number; expiring_30d: number; expiring_customers: number; given_28d: number; spent_28d: number; taken_28d: number; expired_28d: number; not_synced: number
    weeks: { week: string; given: number | null; spent: number | null; net: number | null }[] }
  recent: Line[]; waiting: Line | null; top: { customer_gid: string; display_name: string; balance: number }[]
}

function Overview({ go, tabs }: { go: Go; tabs: React.ReactNode }) {
  const sheets = isWalletManager(useWalletMe().role)
  const { data, error, load } = useLoad<OverviewData>('/api/wallet?view=overview')
  const f = data?.figures
  return (
    <>
      <Hero kick="Customers · Store credit" title="Wallet" count={f ? plural(f.holders, 'holder') : undefined}
        text="Credit held by customers, what was given and what was spent. Every line is kept in the ledger and lands in Shopify.">
        <button type="button" className="wl-btn" onClick={() => go({ tab: 'adjust' })}>Add or deduct</button>
        {sheets && <button type="button" className="wl-btn y" onClick={() => go({ tab: 'bulk' })}>Bulk credit</button>}
      </Hero>
      {tabs}
      {error ? <Failed error={error} retry={load} /> : !data || !f ? <div className="wl-skel" /> : <>
        <section className="wl-panel wl-feature">
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 24, minWidth: 0 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="th">Credit held by customers</span>
              <span className="wl-big">{inr(f.held)}</span>
              {f.not_synced === 0
                ? <span className="wl-live add"><span className="wl-dot pulse" />Ledger and Shopify agree</span>
                : <span className="wl-live bad"><span className="wl-dot" />{plural(f.not_synced, 'line')} not in Shopify yet</span>}
            </div>
            <div>
              {[['Given, last 4 weeks', inr(f.given_28d)], ['Spent at checkout, last 4 weeks', inr(f.spent_28d)], ['Taken back as corrections', inr(f.taken_28d)],
                [`Expires in the next 30 days · ${plural(f.expiring_customers, 'customer')}`, inr(f.expiring_30d)]].map(([l, v]) => (
                <div key={l} className="wl-kpi"><span>{l}</span><span>{v}</span></div>
              ))}
            </div>
          </div>
          <HeldChart held={f.held} weeks={f.weeks ?? []} />
        </section>
        <div className="wl-phone-acts">
          <button type="button" className="wl-btn" onClick={() => go({ tab: 'adjust' })}>Add or deduct</button>
          {sheets && <button type="button" className="wl-btn y" onClick={() => go({ tab: 'bulk' })}>Bulk credit</button>}
        </div>
        <section className="wl-cols">
          <div className="wl-panel">
            <div className="wl-head"><h2 className="pt">Latest lines</h2><button type="button" className="wl-link" onClick={() => go({ tab: 'ledger' })}>Open ledger</button></div>
            {data.recent.length ? data.recent.map(l => (
              <button key={l.id} type="button" className="wl-row" onClick={() => go({ line: l.id })}>
                <span className="wl-who"><b>{l.customer_name}</b><small>{[whyLine(l, true), relDay(l.created_at) === 'Today' ? time(l.created_at) : relDay(l.created_at).toLowerCase()].filter(Boolean).join(' · ')}</small></span>
                <span className={`wl-amt ${amtClass(l)}`}>{signed(l)}</span>
              </button>
            )) : <p className="wl-empty">No store credit moves yet. Add the first from Add or deduct.</p>}
          </div>
          <div className="wl-stack">
            {data.waiting && <div className="wl-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span className="th bad">Needs a retry</span>
              <WaitingRow line={data.waiting} go={go} onDone={load} />
            </div>}
            <div className="wl-panel">
              <h2 className="pt" style={{ marginBottom: 4 }}>Largest balances</h2>
              {data.top.length ? data.top.map(t => (
                <button key={t.customer_gid} type="button" className="wl-row" onClick={() => go({ customer: t.customer_gid })}>
                  <span style={{ fontSize: 14 }}>{t.display_name}</span><span className="wl-amt" style={{ fontSize: 14.5 }}>{inr(t.balance)}</span>
                </button>
              )) : <p className="wl-empty">No customer holds credit yet.</p>}
            </div>
          </div>
        </section>
      </>}
    </>
  )
}

function WaitingRow({ line, go, onDone }: { line: Line; go: Go; onDone: () => void }) {
  const maySend = useMaySend()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  async function resend() {
    setBusy(true); setMsg(null)
    try { await api('/api/wallet', { action: 'resend', id: line.id }); onDone() } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
      <button type="button" className="wl-who" style={{ flex: '1 1 220px', background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit' }} onClick={() => go({ line: line.id })}>
        <b style={{ fontSize: 14.5 }}>{line.customer_name} · {inr(line.amount)} {KIND_LABEL[line.kind].toLowerCase()}</b>
        <small>{line.status === 'failed' ? `Shopify refused it${line.error ? `: ${line.error}` : ''}` : UNCONFIRMED}</small>
        {msg && <small className="bad">{msg}</small>}
      </button>
      {maySend(line) && <button type="button" className="wl-btn k" style={{ minHeight: 38 }} onClick={resend} disabled={busy}>{busy ? 'Checking…' : 'Send again'}</button>}
    </div>
  )
}

/** Credit held at the end of each of the last 12 weeks: today's balance walked back by each later week's net move. */
function HeldChart({ held, weeks }: { held: number; weeks: OverviewData['figures']['weeks'] }) {
  const pts = useMemo(() => {
    const monday = new Date(`${todayIST()}T00:00:00Z`)
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
    const by = new Map(weeks.map(w => [String(w.week).slice(0, 10), w]))
    const out: { d: string; held: number; given: number; spent: number }[] = []
    let h = held
    for (let i = 0; i < 12; i++) {
      const wk = new Date(monday); wk.setUTCDate(monday.getUTCDate() - i * 7)
      const key = wk.toISOString().slice(0, 10), w = by.get(key)
      out.unshift({ d: day(key, false), held: Math.max(0, h), given: Number(w?.given ?? 0), spent: Number(w?.spent ?? 0) })
      h -= Number(w?.net ?? 0)
    }
    return out
  }, [held, weeks])
  const [hover, setHover] = useState<number | null>(null)
  const i = hover ?? 11
  const max = Math.max(1, ...pts.map(p => p.held)) * 1.08
  const X = (k: number) => (k / 11) * 640, Y = (v: number) => 160 - (v / max) * 150
  const line = 'M' + pts.map((p, k) => `${X(k).toFixed(1)} ${Y(p.held).toFixed(1)}`).join('L')
  const xp = (X(i) / 640) * 100, yp = (Y(pts[i].held) / 170) * 100
  return (
    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}><span className="th">Last 12 weeks</span><span className="hint">Hover a week</span></div>
      <div className="wl-chart" onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 640 170" width="100%" role="img" aria-label={`Credit held over the last 12 weeks, from ${inr(pts[0].held)} to ${inr(pts[11].held)}`}>
          <path className="grid" d="M0 160H640M0 85H640M0 10H640" />
          <path className="area" d={`${line}L640 160L0 160Z`} />
          <path className="ln" d={line} />
        </svg>
        {hover != null && <span className="vline" style={{ left: `${xp}%` }} />}
        <span className="pin" style={{ left: `${xp}%`, top: `${yp}%` }} />
        {hover != null && <div className="wl-tip" style={{ left: `${Math.min(Math.max(xp, 14), 86)}%` }}>
          <span className="th">Week of {pts[i].d}</span>
          <span className="num" style={{ fontSize: 18, fontWeight: 600 }}>{inr(pts[i].held)}</span>
          <span style={{ fontSize: 12, color: 'var(--k-ink-3)' }}>given {inr(pts[i].given)} · spent {inr(pts[i].spent)}</span>
        </div>}
        {pts.map((_, k) => <span key={k} className="col" style={{ left: `calc(${(k / 11) * 100}% - 4.2%)`, width: '8.4%' }} onMouseEnter={() => setHover(k)} />)}
      </div>
      <div className="wl-axis"><span>{pts[0].d}</span><span>{pts[11].d}</span></div>
    </div>
  )
}

// ── Customers (board Holders) ─────────────────────────────────────────────────────────────────────

function Customers({ go }: { go: Go }) {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [filter, setFilter] = useState<'all' | 'expiring'>('all')
  const [page, setPage] = useState(0)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(0) }, 300); return () => clearTimeout(t) }, [q])
  // Typed search goes to Shopify (every customer, balance read live); the empty box lists wallet holders by balance.
  const searching = term.length >= 2
  const list = useLoad<Page<Account>>(searching ? null : `/api/wallet?view=accounts&filter=${filter}&page=${page}`)
  const found = useLoad<{ customers: Card[] }>(searching ? `/api/wallet?view=search&q=${encodeURIComponent(term)}` : null)
  const rows: Card[] = searching
    ? (found.data?.customers ?? []).filter(c => filter === 'all' || (c.expiring_30d ?? 0) > 0)
    : (list.data?.rows ?? []).map(a => ({ id: a.customer_gid, name: a.display_name, contact: a.contact_hint, orders: 0, balance: a.balance, expiring_30d: a.expiring_30d, next_expiry_on: a.next_expiry_on, last_line_at: a.last_line_at, expiry_known: !!a.history_loaded_at }))
  const loading = searching ? !found.data && !found.error : !list.data && !list.error
  const error = searching ? found.error : list.error
  const stale = searching && found.data && found.data !== null && q.trim() !== term
  return (
    <section className="wl-panel" style={{ padding: '18px 22px' }}>
      <div className="wl-tools">
        <label className="wl-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden style={{ color: 'var(--k-mute)' }}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Name, phone, email or Shopify ID" aria-label="Search customers" />
        </label>
        <div className="wl-seg" role="tablist" aria-label="Show">
          {([['all', 'All holders'], ['expiring', 'Expiring in 30 days']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => { setFilter(k); setPage(0) }}>{l}</button>
          ))}
        </div>
      </div>
      <div className="wl-scroll"><div className="wl-holders">
        <div className="wl-tbl-h th"><span>Customer</span><span>Contact</span><span className="wl-r">Balance</span><span>Expiring</span><span className="wl-r">Last change</span></div>
        {error ? <p className="wl-empty bad">{error} <button type="button" className="wl-link" onClick={searching ? found.load : list.load}>Try again</button></p>
          : loading ? <p className="wl-empty">{searching ? 'Searching Shopify…' : 'Loading…'}</p>
          : !rows.length ? <p className="wl-empty">{searching ? `No Shopify customer matches “${term}”. Try the phone number or email.` : filter === 'expiring' ? 'Nothing expires in the next 30 days.' : 'No customer holds store credit yet. Search above to find anyone in Shopify.'}</p>
          : rows.map(c => (
            <button key={c.id} type="button" className="wl-tbl-r" style={stale ? { opacity: .6 } : undefined} onClick={() => go({ customer: c.id })}>
              <span className="wl-ell" style={{ fontSize: 14, fontWeight: 600 }}>{c.name}</span>
              <span className="mono wl-ell" style={{ fontSize: 12.5, color: 'var(--k-mute)' }}>{c.contact || custParam(c.id)}</span>
              <span className="num wl-r" style={{ fontSize: 15, fontWeight: 600 }}>{inr(c.balance)}</span>
              {c.expiring_30d ? <span className="bad" style={{ fontSize: 13, fontWeight: 600 }}>{inr(c.expiring_30d)} on {day(c.next_expiry_on ?? null, false)}</span>
                : <span style={{ fontSize: 13, color: 'var(--k-mute-2)' }}>{c.balance > 0 && c.next_expiry_on ? day(c.next_expiry_on) : c.balance > 0 && c.expiry_known ? 'Never' : '—'}</span>}
              <span className="wl-r" style={{ fontSize: 13, color: 'var(--k-mute)' }}>{relDay(c.last_line_at ?? null)}</span>
            </button>
          ))}
      </div></div>
      <div className="wl-foot">
        <span>{searching && loading ? '' : searching ? `${plural(rows.length, 'Shopify customer')} match${rows.length === 1 ? 'es' : ''} · balances read live` : list.data ? `Showing ${rows.length.toLocaleString('en-IN')} of ${plural(list.data.total, 'holder')}` : ''}</span>
        <span style={{ display: 'flex', gap: 12 }}>
          {!searching && page > 0 && <button type="button" className="wl-link" onClick={() => setPage(p => p - 1)}>Previous</button>}
          {!searching && list.data && list.data.total > (page + 1) * list.data.size && <button type="button" className="wl-link" onClick={() => setPage(p => p + 1)}>Next {list.data.size}</button>}
          <span>{searching ? 'Best match first' : filter === 'expiring' ? 'Soonest expiry first' : 'Sorted by balance'}</span>
        </span>
      </div>
    </section>
  )
}

// ── Customer (board Customer) ─────────────────────────────────────────────────────────────────────

function CustomerView({ id, go, onAdjust }: { id: string; go: Go; onAdjust: (c: Card, d: Dir) => void }) {
  const [page, setPage] = useState(0)
  const { data, error, load } = useLoad<{ account: Account | null; customer: Card; lines: Page<Line> }>(`/api/wallet?view=customer&id=${encodeURIComponent(id)}&page=${page}`)
  const [f, setF] = useState<'all' | 'credit' | 'debit'>('all')
  const synced = useRef(false)
  // Opening a passbook rereads Shopify once when the wallet copy is older than 10 minutes (spends at checkout, expiries).
  useEffect(() => {
    if (!data || synced.current) return
    synced.current = true
    const at = data.account?.synced_at ? Date.parse(data.account.synced_at) : 0
    if (Date.now() - at > 10 * 60_000) api('/api/wallet', { action: 'sync', customerId: id }).then(load).catch(() => {})
  }, [data, id, load])
  if (error) return <Failed error={error} retry={load} />
  if (!data) return <div className="wl-skel" />
  const { customer: c, account: a, lines } = data
  const rows = lines.rows.filter(l => f === 'all' || l.direction === f)
  return (
    <>
      <Hero kick="Wallet · Customer" title={c.name}
        text={<>{plural(c.orders, 'order')} · <span className="mono">{[c.contact, `Shopify ${custParam(c.id)}`].filter(Boolean).join(' · ')}</span></>}>
        <button type="button" className="wl-btn" onClick={() => onAdjust(c, 'debit')} disabled={c.balance <= 0} title={c.balance <= 0 ? 'No balance to deduct' : undefined}>Deduct</button>
        <button type="button" className="wl-btn y" onClick={() => onAdjust(c, 'credit')}>Add credit</button>
      </Hero>
      <section className="wl-panel wl-feature" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="th">Balance</span>
          <span className="wl-big">{inr(c.balance)}</span>
          <span style={{ fontSize: 13.5, color: 'var(--k-ink-3)' }}>Spendable at checkout · {a && Math.abs(a.balance - c.balance) < 0.5 ? 'same in Shopify' : 'read from Shopify'}</span>
          {a?.expiring_30d ? <span className="bad" style={{ fontSize: 13.5, fontWeight: 600 }}>{inr(a.expiring_30d)} expires on {day(a.next_expiry_on)}</span>
            : a?.next_expiry_on ? <span className="hint">Next expiry {day(a.next_expiry_on)}</span> : null}
          <div className="wl-phone-acts" style={{ marginTop: 8 }}>
            <button type="button" className="wl-btn" onClick={() => onAdjust(c, 'debit')} disabled={c.balance <= 0}>Deduct</button>
            <button type="button" className="wl-btn y" onClick={() => onAdjust(c, 'credit')}>Add credit</button>
          </div>
        </div>
        <BalanceChart lines={lines.rows} balance={c.balance} />
      </section>
      <section className="wl-panel">
        <div className="wl-head" style={{ alignItems: 'center' }}>
          <h2 className="pt">Passbook</h2>
          <div className="wl-seg" role="tablist" aria-label="Filter lines">
            {([['all', 'All'], ['credit', 'Added'], ['debit', 'Taken']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={f === k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}
          </div>
        </div>
        <div className="wl-scroll"><div className="wl-pass">
          <div className="wl-tbl-h th"><span>Date</span><span>What</span><span className="wl-r">Amount</span><span className="wl-r">Balance</span></div>
          {rows.length ? rows.map(l => (
            <button key={l.id} type="button" className="wl-tbl-r" onClick={() => go({ line: l.id })}>
              <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>{day(l.created_at, false)}</span>
              <span className="wl-who"><b>{KIND_LABEL[l.kind]}</b><small>{whyLine(l)}</small></span>
              <span className={`wl-amt ${amtClass(l)}`}>{signed(l)}</span>
              <span className="num wl-r" style={{ fontSize: 14, color: 'var(--k-ink-3)' }}>{l.balance_after != null ? inr(l.balance_after) : '—'}</span>
            </button>
          )) : <p className="wl-empty">{lines.total ? 'No lines here.' : 'No store credit moves for this customer yet.'}</p>}
        </div></div>
        <div className="wl-foot" style={{ borderTop: 0 }}>
          <span>Lines are never edited. A mistake gets a correction line, so the passbook always adds up.</span>
          <span style={{ display: 'flex', gap: 12 }}>
            {page > 0 && <button type="button" className="wl-link" onClick={() => setPage(p => p - 1)}>Newer</button>}
            {lines.total > (page + 1) * lines.size && <button type="button" className="wl-link" onClick={() => setPage(p => p + 1)}>Older</button>}
          </span>
        </div>
      </section>
    </>
  )
}

/** Step line of the balance after each move (oldest → now), like the passbook board. */
function BalanceChart({ lines, balance }: { lines: Line[]; balance: number }) {
  const pts = lines.filter(l => l.balance_after != null && l.status === 'synced').map(l => ({ t: Date.parse(l.created_at), v: l.balance_after! })).reverse()
  if (!pts.length) return <div className="hint" style={{ textAlign: 'center' }}>The chart starts with the first move.</div>
  const t0 = pts[0].t, t1 = Math.max(Date.now(), t0 + 1)
  const max = Math.max(1, balance, ...pts.map(p => p.v)) * 1.08
  const X = (t: number) => ((t - t0) / (t1 - t0)) * 640, Y = (v: number) => 110 - (v / max) * 100
  let d = `M0 110H${X(pts[0].t).toFixed(1)}`
  for (const p of pts) d += `H${X(p.t).toFixed(1)}V${Y(p.v).toFixed(1)}`
  d += `H640V${Y(balance).toFixed(1)}`
  return (
    <div className="wl-chart" style={{ minWidth: 0, marginTop: 0 }}>
      <svg viewBox="0 0 640 120" width="100%" role="img" aria-label={`Balance from ${day(new Date(t0).toISOString())} to today, now ${inr(balance)}`}>
        <path className="grid" d="M0 110H640M0 60H640" />
        <path className="area" d={`${d}V110Z`} />
        <path className="ln" d={d} />
        <circle cx="640" cy={Y(balance)} r="5.5" fill="var(--k-y)" stroke="var(--k-ink)" strokeWidth="2" />
      </svg>
      <div className="wl-axis" style={{ marginTop: 6 }}><span>{day(new Date(t0).toISOString(), false)}</span><span>Today</span></div>
    </div>
  )
}

// ── Ledger (board Ledger) ─────────────────────────────────────────────────────────────────────────

function Ledger({ go, tabs }: { go: Go; tabs: React.ReactNode }) {
  const [f, setF] = useState<'all' | 'credit' | 'debit'>('all')
  const [days, setDays] = useState<30 | 0>(30)
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(0) }, 300); return () => clearTimeout(t) }, [q])
  const url = `/api/wallet?view=lines${f === 'all' ? '' : `&direction=${f}`}${days ? `&days=${days}` : ''}${term ? `&q=${encodeURIComponent(term)}` : ''}&page=${page}`
  const { data, error, load } = useLoad<Page<Line>>(url)
  const waiting = useLoad<Page<Line>>('/api/wallet?view=lines&status=pending')
  const groups = useMemo(() => {
    const out: { d: string; net: number; rows: Line[] }[] = []
    for (const l of data?.rows ?? []) {
      const d = ymd(l.created_at)
      if (out.at(-1)?.d !== d) out.push({ d, net: 0, rows: [] })
      const g = out.at(-1)!
      g.rows.push(l); g.net += l.direction === 'credit' ? l.amount : -l.amount
    }
    return out
  }, [data])
  const label = (d: string) => { const r = relDay(`${d}T12:00:00+05:30`); return r === 'Today' || r === 'Yesterday' ? `${r} · ${day(d, false)}` : day(d, false) }
  function csv() {
    const head = ['line', 'date', 'customer', 'type', 'amount', 'balance_after', 'expires_on', 'reason', 'order', 'source', 'by', 'status']
    const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const body = (data?.rows ?? []).map(l => [lineCode(l.id), l.created_at, l.customer_name, KIND_LABEL[l.kind], (l.direction === 'credit' ? 1 : -1) * l.amount, l.balance_after, l.expires_on, l.reason, l.order_ref, l.source, l.actor, l.status].map(esc).join(','))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv' }))
    a.download = `wallet-ledger-${todayIST()}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }
  return (
    <>
      <Hero kick="Wallet · Ledger" title="Ledger" count={data ? plural(data.total, 'line') : undefined}
        text="Every credit and debit, newest first. Lines are never edited; a mistake gets a correction line.">
        <button type="button" className="wl-btn" onClick={csv} disabled={!data?.rows.length}>Download CSV</button>
      </Hero>
      {tabs}
      {waiting.data?.rows[0] && <Retry line={waiting.data.rows[0]} go={go} onDone={() => { waiting.load(); load() }} />}
      <section className="wl-panel" style={{ padding: '18px 22px' }}>
        <div className="wl-tools">
          <label className="wl-search" style={{ flexBasis: 260 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden style={{ color: 'var(--k-mute)' }}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Customer, order, reason or sheet" aria-label="Search lines" />
          </label>
          <div className="wl-seg" role="tablist" aria-label="Direction">
            {([['all', 'All'], ['credit', 'Added'], ['debit', 'Taken']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={f === k} className={f === k ? 'on' : ''} onClick={() => { setF(k); setPage(0) }}>{l}</button>)}
          </div>
          <button type="button" className="wl-btn" aria-pressed={days === 30} onClick={() => { setDays(d => (d ? 0 : 30)); setPage(0) }}>{days ? 'Last 30 days' : 'All time'}</button>
        </div>
        <div className="wl-scroll"><div className="wl-ledger">
          {error ? <p className="wl-empty bad">{error} <button type="button" className="wl-link" onClick={load}>Try again</button></p>
            : !data ? <p className="wl-empty">Loading…</p>
            : !groups.length ? <p className="wl-empty">{term ? `No line matches “${term}”.` : days ? 'No lines in the last 30 days.' : 'No lines yet.'}</p>
            : groups.map(g => (
              <div key={g.d}>
                <div className="wl-day"><span className="th">{label(g.d)}</span><span className="num">net {g.net >= 0 ? '+' : '−'}{inr(Math.abs(g.net))}</span></div>
                {g.rows.map(l => {
                  const st = l.status === 'synced' ? 'In Shopify' : l.status === 'pending' ? 'Not confirmed yet' : 'Refused by Shopify'
                  return (
                    <button key={l.id} type="button" className="wl-tbl-r" onClick={() => go({ line: l.id })}>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--k-mute)' }}>{time(l.created_at)}</span>
                      <span className="wl-ell" style={{ fontSize: 14, fontWeight: 600 }}>{l.customer_name}</span>
                      <span className="wl-who" style={{ gap: 0 }}><span style={{ fontSize: 13 }}>{KIND_LABEL[l.kind]}</span><small style={{ fontSize: 12 }}>{whyLine(l)}</small></span>
                      <span className={`wl-amt ${amtClass(l)}`}>{signed(l)}</span>
                      <span className="num wl-r" style={{ fontSize: 13, color: 'var(--k-ink-3)' }}>{l.balance_after != null ? inr(l.balance_after) : '—'}</span>
                      <span title={st} aria-label={st} className={`wl-st${l.status === 'synced' ? '' : ' bad'}`} />
                    </button>
                  )
                })}
              </div>
            ))}
        </div></div>
        {data && (page > 0 || data.total > (page + 1) * data.size) && (
          <div className="wl-foot">
            <span>{plural(data.total, 'line')}</span>
            <span style={{ display: 'flex', gap: 12 }}>
              {page > 0 && <button type="button" className="wl-link" onClick={() => setPage(p => p - 1)}>Newer</button>}
              {data.total > (page + 1) * data.size && <button type="button" className="wl-link" onClick={() => setPage(p => p + 1)}>Older</button>}
            </span>
          </div>
        )}
      </section>
    </>
  )
}

// ── Ledger line (board Entry) ─────────────────────────────────────────────────────────────────────

const SOURCE = { lister: 'Add or deduct · Lister', bulk: 'Bulk credit sheet', shopify: 'Shopify' } as const

function LineView({ id, go, onCorrect }: { id: number; go: Go; onCorrect: (c: Card, d: Dir) => void }) {
  const { data, error, load } = useLoad<{ line: Line }>(`/api/wallet?view=line&id=${id}`)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const maySend = useMaySend()
  async function resend() {
    setBusy(true); setMsg(null)
    try { await api('/api/wallet', { action: 'resend', id }); await load() } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  async function correct() {
    setBusy(true); setMsg(null)
    try { const r = await api<{ customer: Card }>(`/api/wallet?view=customer&id=${encodeURIComponent(custParam(data!.line.customer_gid))}`); onCorrect(r.customer, data!.line.direction === 'credit' ? 'debit' : 'credit') }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  if (error) return <Failed error={error} retry={load} />
  if (!data) return <div className="wl-skel" />
  const l = data.line, add = l.direction === 'credit'
  const by = l.source === 'shopify' ? 'from Shopify' : `${add ? 'added' : 'taken'} by ${l.actor ?? (l.source === 'bulk' ? 'a sheet' : 'Lister')}`
  const facts: [string, React.ReactNode, boolean?][] = [
    ['Reason', l.reason || '—'], ['Order', l.order_ref || '—'],
    ...(add ? [['Expires', l.expires_on ? `${day(l.expires_on)}` : 'Never'] as [string, string]] : []),
    ...(l.team_note ? [['Team note', l.team_note] as [string, string]] : []),
    ['Source', SOURCE[l.source]],
    ...(l.shopify_txn_gid ? [['Shopify', l.shopify_txn_gid, true] as [string, string, boolean]] : []),
    ['Line ID', `${lineCode(l.id)} · key ${l.idempotency_key}`, true],
  ]
  return (
    <>
      <section className="wl-panel wl-feature" style={{ alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="th">{KIND_LABEL[l.kind]} · {by}</span>
          <span className={`wl-big ${amtClass(l)}`}>{signed(l)}</span>
          {l.status === 'synced'
            ? <span className="wl-live add"><span className="wl-dot" />In Shopify · {day(l.synced_at ?? l.created_at)}, {time(l.synced_at ?? l.created_at)}</span>
            : <span className="wl-live bad"><span className="wl-dot" />{l.status === 'failed' ? `Shopify refused it${l.error ? `: ${l.error}` : ''}` : UNCONFIRMED}</span>}
          {maySend(l) && <button type="button" className="wl-btn k" style={{ alignSelf: 'flex-start' }} onClick={resend} disabled={busy}>{busy ? 'Checking Shopify…' : 'Send again'}</button>}
          {msg && <span className="err">{msg}</span>}
        </div>
        {l.balance_after != null && <div>
          <div className="wl-sum" style={{ color: 'var(--k-ink-3)' }}><span>Balance before</span><span className="num">{inr(l.balance_before ?? 0)}</span></div>
          <div className="wl-sum hair"><span style={{ color: 'var(--k-ink-3)' }}>This line</span><span className={`num ${amtClass(l)}`} style={{ fontWeight: 600 }}>{signed(l)}</span></div>
          <div className="wl-sum hair" style={{ paddingBottom: 0, fontWeight: 600 }}><span>Balance after</span><span className="num">{inr(l.balance_after)}</span></div>
        </div>}
      </section>
      <div className="wl-cols" style={{ gap: 20 }}>
        <section className="wl-panel">
          <h2 className="pt" style={{ marginBottom: 8 }}>Details</h2>
          {facts.map(([k, v, mono]) => (
            <div key={k} className="wl-review"><span style={{ width: 140 }}>{k}</span><span className={mono ? 'mono' : ''} style={mono ? { fontSize: 12.5, fontWeight: 400 } : undefined}>{v}</span></div>
          ))}
        </section>
        <section className="wl-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="pt">Customer</h2>
          <button type="button" className="wl-row" style={{ display: 'flex', gap: 12, margin: 0, width: '100%', borderTop: 0, padding: 8 }} onClick={() => go({ customer: l.customer_gid })}>
            <span className="wl-ava l">{initials(l.customer_name)}</span>
            <span className="wl-who"><b style={{ fontSize: 15 }}>{l.customer_name}</b>{l.customer_contact && <small className="mono" style={{ fontSize: 12 }}>{l.customer_contact}</small>}</span>
          </button>
          <span className="hint">Lines are never edited. To undo this one, add a correction line.</span>
          <button type="button" className="wl-btn" style={{ alignSelf: 'flex-start' }} onClick={correct} disabled={busy}>Add a correction</button>
        </section>
      </div>
    </>
  )
}

// ── Add or deduct (board Adjust) ──────────────────────────────────────────────────────────────────

type ExpiryPick = 'never' | '30' | '90' | '180' | 'date'
const EXPIRY_CHIPS: [ExpiryPick, string][] = [['never', 'Never'], ['30', '30 days'], ['90', '90 days'], ['180', '180 days'], ['date', 'Pick a date']]
const defaultPick = (k: ListerKind): ExpiryPick => { const d = CREDIT_KINDS.find(x => x.id === k)?.expiryDays; return d ? (String(d) as ExpiryPick) : 'never' }

function Adjust({ preset, go }: { preset: { card: Card; dir: Dir } | null; go: Go }) {
  const [step, setStep] = useState(preset ? 2 : 1)
  const [card, setCard] = useState<Card | null>(preset?.card ?? null)
  const [dir, setDir] = useState<Dir>(preset?.dir ?? 'credit')
  const [kind, setKind] = useState<ListerKind>(preset?.dir === 'debit' ? 'correction' : 'goodwill')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [order, setOrder] = useState('')
  const [note, setNote] = useState('')
  const [exp, setExp] = useState<ExpiryPick>(defaultPick(preset?.dir === 'debit' ? 'correction' : 'goodwill'))
  const [expDate, setExpDate] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: number; after: number | null; at: string; synced: boolean; repeated: boolean } | null>(null)
  const [landed, setLanded] = useState<number | null>(null) // new balance while the bar shows 100%
  const sent = useRef<{ sig: string; key: string; expiresOn: string | null } | null>(null) // the last request: same choices again = same key and date
  const expect = useRef(1500) // last real round trip, so the bar's pace follows Shopify
  const creep = useCreep(busy && landed === null, expect.current)
  const { role } = useWalletMe()

  const add = dir === 'credit'
  const kinds = add ? CREDIT_KINDS : DEBIT_KINDS
  const amt = parseAmount(amount) ?? 0
  const expiresOn = !add || exp === 'never' ? null : exp === 'date' ? expDate || null : addDays(todayIST(), Number(exp))
  const needsOrder = NEEDS_ORDER.has(kind)
  const bal = card?.balance ?? 0
  const after = Math.max(0, add ? bal + amt : bal - amt)
  const why = amount && parseAmount(amount) === null ? 'Amount must look like 500 or 500.50' : !(amt > 0) ? 'Type an amount above ₹0' : limitError(role, amt) ? limitError(role, amt)!
    : !add && card && amt > bal ? `${first(card.name)} has ${inr(bal)}. Deduct up to that.`
    : reason.trim().length < 3 ? 'Add a reason' : needsOrder && !order.trim() ? `${KIND_LABEL[kind]} needs the order number`
    : order.trim() && !ORDER_RE.test(order.trim()) ? 'Order should look like #1601204'
    : add && exp === 'date' && (!expDate || expDate <= todayIST()) ? 'Pick an expiry after today' : ''
  const expTxt = !expiresOn ? 'Never expires' : `Expires ${day(expiresOn)}`
  const expHint = kind === 'refund' ? 'Refund credit is the customer’s own money, so it never expires by default.'
    : exp === 'never' ? 'Stays until it is spent.' : 'Shopify removes what is left on that date and the ledger gets an “Expired” line.'

  function setMode(d: Dir) {
    const k = d === 'credit' ? 'goodwill' : 'correction'
    if (step === 4) { // done screen: start a fresh entry for the same customer, on their new balance
      sent.current = null
      if (card && done) setCard({ ...card, balance: done.after ?? card.balance })
      setAmount(''); setReason(''); setOrder(''); setNote(''); setExpDate(''); setError(null); setDone(null)
      setDir(d); setKind(k); setExp(defaultPick(k)); setStep(2); return
    }
    setDir(d); setKind(k); setExp(defaultPick(k)); setStep(s => Math.min(s, card ? 2 : 1))
  }

  async function submit() {
    setBusy(true); setError(null); setLanded(null)
    const t0 = performance.now()
    try {
      sent.current = adjustRequest(sent.current, { customerId: card!.id, direction: dir, kind, amount: amt, reason, orderRef: order, exp, expDate }, todayIST(), () => `adj:${crypto.randomUUID()}`)
      const r = await api<{ repeated?: boolean; line: { id: number; status: string; error: string | null; balance_after: number | null; synced_at: string | null; created_at: string } }>('/api/wallet', {
        action: 'adjust', customerId: card!.id, key: sent.current.key, direction: dir, kind, amount: amt, reason, orderRef: order || null, teamNote: note || null, expiresOn: sent.current.expiresOn, confirm: true,
      })
      expect.current = Math.min(6000, Math.max(600, performance.now() - t0))
      if (r.line.status === 'failed') { setConfirm(false); setError(`Shopify refused it: ${r.line.error}`); sent.current = null; return }
      const synced = r.line.status === 'synced'
      if (synced) {
        setLanded(r.line.balance_after ?? after)
        await new Promise(res => setTimeout(res, 650)) // let 100% and the new balance register before the done screen
      }
      setConfirm(false)
      setDone({ id: r.line.id, after: r.line.balance_after, at: r.line.synced_at ?? r.line.created_at, synced, repeated: !!r.repeated }); setStep(4)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setConfirm(false) } finally { setBusy(false); setLanded(null) }
  }
  function again() {
    sent.current = null
    setCard(null); setAmount(''); setReason(''); setOrder(''); setNote(''); setExpDate(''); setError(null); setDone(null); setStep(1)
  }

  const stations = [
    { l: 'Customer', sub: card ? card.name : 'Search Shopify' },
    { l: add ? 'Amount and reason' : 'Deduction', sub: step > 2 ? `${add ? '+' : '−'}${inr(amt)} · ${KIND_LABEL[kind]}` : add ? 'Amount, type, expiry' : 'Amount, type' },
    { l: 'Review', sub: 'Confirm and sync' },
  ]
  return (
    <>
      <div className="wl-modebar">
        <div className="wl-mode" role="radiogroup" aria-label="Add or deduct">
          <button type="button" role="radio" aria-checked={add} className={add ? 'on' : ''} onClick={() => setMode('credit')}>Add</button>
          <button type="button" role="radio" aria-checked={!add} className={!add ? 'on' : ''} onClick={() => setMode('debit')}>Deduct</button>
        </div>
        <Steps items={stations} step={Math.min(step, 3)} done={step === 4} />
      </div>
      <div className="wl-adjust">
        <section className="wl-panel wl-form">
          {step === 1 && <CustomerPick picked={card} onPick={setCard} onClear={() => setCard(null)} />}

          {step === 2 && card && <div className="wl-pop" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <label className="wl-field"><span className="wl-lbl">Amount</span>
              <span className="wl-amtbox"><span>₹</span><input inputMode="decimal" autoFocus value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" aria-label="Amount in rupees" /></span>
            </label>
            <div className="wl-field" role="group" aria-labelledby="wl-type"><span id="wl-type" className="wl-lbl">Type</span>
              <div className="wl-chips">{kinds.map(k => <button key={k.id} type="button" aria-pressed={kind === k.id} className={kind === k.id ? 'on' : ''} onClick={() => { setKind(k.id); if (add) setExp(defaultPick(k.id)) }}>{k.label}</button>)}</div>
            </div>
            {add ? <div className="wl-field" role="group" aria-labelledby="wl-exp"><span id="wl-exp" className="wl-lbl">Expires</span>
              <div className="wl-chips">{EXPIRY_CHIPS.map(([k, l]) => <button key={k} type="button" aria-pressed={exp === k} className={exp === k ? 'on' : ''} onClick={() => setExp(k)}>{l}</button>)}</div>
              {exp === 'date' && <input className="wl-fld mono wl-pop" type="date" aria-label="Expiry date" min={addDays(todayIST(), 1)} value={expDate} onChange={e => setExpDate(e.target.value)} style={{ maxWidth: 220 }} />}
              <span className="hint">{expHint}</span>
            </div> : <span className="hint">Each credit keeps its own expiry date in Shopify.</span>}
            <label className="wl-field"><span className="wl-lbl">Reason · shown on the passbook</span><input className="wl-fld" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="Late delivery on #1601204" /></label>
            <label className="wl-field"><span className="wl-lbl">{needsOrder ? `Order number · needed for ${KIND_LABEL[kind].toLowerCase()}` : 'Order number · optional'}</span><input className="wl-fld mono" value={order} onChange={e => setOrder(e.target.value)} placeholder="#1601204" /></label>
            <label className="wl-field"><span className="wl-lbl">Team note · optional, staff only (Lister + Shopify customer page)</span><input className="wl-fld" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Anything the team should know" /></label>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <button type="button" className="wl-btn" onClick={() => setStep(1)}>Back</button>
              <button type="button" className="wl-btn y big" disabled={!!why} onClick={() => setStep(3)}>Review</button>
            </div>
            {why && amount && <span className="err" style={{ textAlign: 'right' }}>{why}</span>}
          </div>}

          {step === 3 && card && <div className="wl-pop" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="th" style={{ paddingBottom: 8 }}>Check before it goes to Shopify</span>
            {([['Customer', `${card.name}${card.contact ? ` · ${card.contact}` : ''}`], [add ? 'Adds' : 'Takes back', `${add ? '+' : '−'}${inr(amt)} · ${KIND_LABEL[kind]}`],
              ...(add ? [['Expires', expTxt]] : []), ['Reason', reason], ['Order', order.trim() ? normOrder(order) : '—'], ...(note ? [['Team note', note]] : [])] as [string, string][]).map(([k, v]) => (
              <div key={k} className="wl-review"><span>{k}</span><span className={k === 'Adds' ? 'add' : ''}>{v}</span></div>
            ))}
            {error && <p className="err">{error}</p>}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingTop: 16 }}>
              <button type="button" className="wl-btn" onClick={() => setStep(2)}>Back</button>
              <button type="button" className="wl-btn y big" onClick={() => setConfirm(true)}>{add ? 'Add' : 'Deduct'} {inr(amt)}</button>
            </div>
          </div>}

          {step === 4 && card && done && <div className="wl-pop" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {done.repeated && <span className="hint">This was already recorded. Nothing new was sent.</span>}
            {done.synced ? <>
              <span className="wl-live add"><span className="wl-dot" />In Shopify</span>
              <span className="num" style={{ fontSize: 40, lineHeight: 1.05, fontWeight: 600, letterSpacing: '-.03em' }}>{first(card.name)} has {inr(done.after ?? after)}</span>
            </> : <span className="wl-live bad"><span className="wl-dot" />{UNCONFIRMED}</span>}
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--k-mute)' }}>Ledger line {lineCode(done.id)}{done.synced && ` · Shopify transaction synced ${time(done.at)}`}</span>
            <div className="wl-acts">
              <button type="button" className="wl-btn" onClick={() => go({ line: done.id })}>Open the line</button>
              <button type="button" className="wl-btn" onClick={() => go({ customer: card.id })}>Open passbook</button>
              <button type="button" className="wl-btn y" onClick={again}>Another customer</button>
            </div>
          </div>}
        </section>

        {step < 4 && <aside className="wl-panel wl-aside wl-info">
          <h3 className="wl-info-h">Customer information</h3>
          {card ? <>
            <div className="wl-info-who">
              <span className="wl-ava xl">{initials(card.name)}</span>
              <span className="wl-who" style={{ flex: 1, minWidth: 0, gap: 4 }}><b className="wl-info-name">{card.name}</b><small className="wl-info-id" style={{ fontSize: 13.5, color: 'var(--k-mute)' }}>{custId(card.id)}</small></span>
              <span className="wl-badge">Selected</span>
            </div>
            {(mailOf(card) || phoneOf(card)) && <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {mailOf(card) && <span className="wl-info-row"><Mail size={16} aria-hidden />{mailOf(card)}</span>}
              {phoneOf(card) && <span className="wl-info-row"><Phone size={16} aria-hidden />{phoneOf(card)}</span>}
            </div>}
            <div className="wl-info-bal">
              <span className="hint">Current Shopify store credit</span>
              <span className="num">{inr2(bal)}</span>
              {card.expiring_30d ? <span className="hint">{inr(card.expiring_30d)} of it expires on {day(card.next_expiry_on ?? null)}</span> : null}
            </div>
            {step > 1 && <div>
              <div className="wl-sum hair"><span style={{ color: 'var(--k-ink-3)' }}>{KIND_LABEL[kind]}</span><span className={`num ${add ? 'add' : ''}`} style={{ fontWeight: 600 }}>{add ? '+' : '−'}{inr2(amt)}</span></div>
              <div className="wl-sum hair" style={{ paddingBottom: 0, fontWeight: 600 }}><span>Balance after</span><span className="num">{inr2(after)}</span></div>
            </div>}
          </> : <div className="wl-info-empty">
            <span className="wl-info-ico"><User size={30} aria-hidden /></span>
            <b>No customer selected</b>
            <span>Search and select a Shopify customer to continue with the next steps.</span>
          </div>}
        </aside>}
      </div>
      {step === 1 && <div className="wl-flowfoot">
        <button type="button" className="wl-btn" onClick={() => go({ tab: 'overview' })}>Cancel</button>
        <button type="button" className="wl-btn y big" disabled={!card} onClick={() => setStep(2)}>{add ? 'Continue to amount & reason' : 'Continue to deduction'}<ArrowRight size={16} aria-hidden /></button>
      </div>}
      {confirm && card && (
        <Confirm title={`${add ? 'Add' : 'Deduct'} ${inr(amt)} ${add ? 'to' : 'from'} ${card.name}?`}
          text="Shopify store credit changes in the same step. The ledger keeps this line for good, and it is added to the store credit history on the Shopify customer page. The customer is not emailed."
          yes={add ? 'Yes, add' : 'Yes, deduct'} busy={busy} onYes={submit} onNo={() => setConfirm(false)}
          working={busy ? {
            title: `${add ? 'Adding' : 'Deducting'} ${inr(amt)} ${add ? 'to' : 'from'} ${card.name}`,
            pct: landed !== null ? 100 : creep, done: landed !== null,
            label: landed !== null ? `New balance ${inr2(landed)}` : creep < 25 ? `Checking ${first(card.name)}’s wallet` : creep < 80 ? `Shopify is ${add ? 'adding' : 'deducting'} the credit` : 'Saving to the ledger',
          } : null} />
      )}
    </>
  )
}

function CustomerPick({ picked, onPick, onClear }: { picked: Card | null; onPick: (c: Card) => void; onClear: () => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ q: string; rows: Card[] } | null>(null)
  const [hi, setHi] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) { setRes(null); return }
    let live = true
    const timer = setTimeout(async () => {
      setBusy(true)
      try { setErr(null); const r = await api<{ customers: Card[] }>(`/api/wallet?view=search&q=${encodeURIComponent(t)}`); if (live) { setRes({ q: t, rows: r.customers }); setHi(0) } }
      catch (e) { if (live) setErr(e instanceof Error ? e.message : String(e)) } finally { if (live) setBusy(false) }
    }, 300)
    return () => { live = false; clearTimeout(timer) }
  }, [q])
  const rows = res?.rows ?? []
  function key(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); setHi(h => (h + 1) % rows.length) }
    else if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); setHi(h => (h - 1 + rows.length) % rows.length) }
    else if (e.key === 'Enter' && res?.q === q.trim() && rows[hi]) { e.preventDefault(); onPick(rows[hi]) }
    else if (e.key === 'Escape') { setQ(''); setRes(null) }
  }
  return (
    <div className="wl-pick">
      <span className="wl-stepk">Step 1 of 3</span>
      <div className="wl-stephead">
        <span className="wl-stepn">1</span>
        <span className="wl-who"><b>{picked ? 'Customer' : 'Customer details'}</b>
          <small>{picked ? 'Confirm the customer for this action, or change selection.' : 'Search Shopify by name, email, mobile number, or customer ID.'}</small></span>
      </div>
      {picked ? (
        <div className="wl-picked wl-pop">
          <span className="wl-ava">{initials(picked.name)}</span>
          <span className="wl-ell"><b>{picked.name}</b>{[mailOf(picked), phoneOf(picked)].filter(Boolean).map(p => ` | ${p}`).join('')}</span>
          <button type="button" className="wl-x" aria-label="Change customer" onClick={() => { onClear(); setQ(''); setRes(null) }}><X size={18} aria-hidden /></button>
        </div>
      ) : (
        <div className="wl-field">
          <label className="wl-lbl" htmlFor="wl-cust">Customer <span className="wl-req">*</span></label>
          <span className="wl-search big"><User size={17} aria-hidden style={{ color: 'var(--k-mute)', flex: 'none' }} />
            <input id="wl-cust" autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={key} autoComplete="off"
              placeholder="Name, email, mobile number or customer ID" role="combobox" aria-expanded={rows.length > 0} aria-controls="wl-cust-list" /></span>
          {busy && <span className="hint">Searching Shopify…</span>}
          {err && <p className="err">{err}</p>}
          {res && <div className="wl-hits" id="wl-cust-list" role="listbox">
            {rows.map((c, i) => (
              <button key={c.id} type="button" role="option" aria-selected={i === hi} className={`wl-sug${i === hi ? ' on' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => onPick(c)}>
                <span className="wl-ava">{initials(c.name)}</span>
                <span className="wl-who" style={{ flex: 1, minWidth: 0, gap: 2 }}><b>{c.name}</b>
                  <small className="wl-ell">{[mailOf(c), phoneOf(c), custId(c.id)].filter(Boolean).join(' | ')}</small></span>
              </button>
            ))}
            {!rows.length && <span style={{ display: 'block', padding: 16, fontSize: 13.5, color: 'var(--k-mute)' }}>No Shopify customer matches “{res.q}”. Try the mobile number or email.</span>}
          </div>}
        </div>
      )}
    </div>
  )
}

// ── Team (lead and admin) ─────────────────────────────────────────────────────────────────────────

interface Person { name: string; email: string; role: string; status: string }
const ROLE_NAME: Record<string, string> = { wallet: 'Store credit', wallet_lead: 'Store credit lead' }
const ROLE_CAN: Record<string, string> = { wallet: 'up to ₹500 a credit', wallet_lead: 'up to ₹2,000 a credit, sheets, team' }

function Team() {
  const me = useWalletMe()
  const { data, error, load } = useLoad<{ members: Person[] }>('/api/wallet/team')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('wallet')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null)
  const [removing, setRemoving] = useState<Person | null>(null)
  const address = email.trim().toLowerCase()
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
  const problem = (e: unknown) => setMsg({ bad: true, text: e instanceof Error ? e.message : String(e) })

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true); setMsg(null)
    try {
      const r = await api<{ mailed: boolean }>('/api/wallet/team', { email: address, name, role })
      setMsg({ bad: false, text: r.mailed ? `${address} is added and has the invite email.` : `${address} is added, but the invite email did not go. Tell them to sign in with Google.` })
      setEmail(''); setName('')
      await load()
    } catch (err) { problem(err) } finally { setBusy(false) }
  }
  async function remove() {
    setBusy(true); setMsg(null)
    try {
      await api('/api/wallet/team', { email: removing!.email }, 'DELETE')
      setMsg({ bad: false, text: `${removing!.email} no longer has access.` })
      await load()
    } catch (err) { problem(err) } finally { setBusy(false); setRemoving(null) }
  }
  const mayRemove = (p: Person) => p.email !== me.email && (me.role === 'admin' || (p.role === 'wallet' && p.status !== 'deactivated'))
  return (
    <>
      <section className="wl-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 className="pt">Add a person</h2>
        <form onSubmit={add} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <label className="wl-field" style={{ flex: '2 1 240px' }}><span className="wl-lbl">Work email</span><input className="wl-fld" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@saadaa.in" autoComplete="off" /></label>
          <label className="wl-field" style={{ flex: '1 1 180px' }}><span className="wl-lbl">Name · optional</span><input className="wl-fld" value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label>
          {me.role === 'admin' && <label className="wl-field" style={{ flex: '1 1 180px' }}><span className="wl-lbl">Role</span><select className="wl-fld" value={role} onChange={e => setRole(e.target.value)}>{Object.entries(ROLE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
          <button type="submit" className="wl-btn y big" disabled={!valid || busy}>{busy && !removing ? 'Adding…' : 'Add'}</button>
        </form>
        {address && !valid && <span className="hint">Type the full email address.</span>}
        {msg && <span className={msg.bad ? 'err' : 'hint'} role="status">{msg.text}</span>}
      </section>
      {error ? <Failed error={error} retry={load} /> : !data ? <div className="wl-skel" /> : <section className="wl-panel">
        <h2 className="pt" style={{ marginBottom: 4 }}>Store credit team</h2>
        {data.members.length ? data.members.map(p => (
          <div key={p.email} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 0', borderTop: '1px solid var(--k-line-4)' }}>
            <span className="wl-who" style={{ flex: 1 }}><b>{p.name}{p.email === me.email ? ' (you)' : ''}</b><small>{[p.email, `${ROLE_NAME[p.role] ?? p.role}: ${ROLE_CAN[p.role] ?? ''}`, p.status === 'deactivated' && 'Deactivated'].filter(Boolean).join(' · ')}</small></span>
            {mayRemove(p) && <button type="button" className="wl-btn" onClick={() => setRemoving(p)} disabled={busy}>Remove</button>}
          </div>
        )) : <p className="wl-empty">No store credit team yet. Add the first person above.</p>}
      </section>}
      {removing && <Confirm title={`Remove ${removing.name}?`} text={`${removing.email} loses access to Wallet. Lines they made stay in the ledger.`}
        yes="Yes, remove" busyText="Removing…" busy={busy} onYes={remove} onNo={() => setRemoving(null)} />}
    </>
  )
}

// ── Bulk credit (board Bulk) ──────────────────────────────────────────────────────────────────────

interface SheetRow { row_no: number; raw: Record<string, string>; direction: Dir | null; amount: number | null; reason: string | null; expires_on: string | null; display_name: string | null }
interface BatchView { batch: Batch; rows?: SheetRow[]; problems: { row_no: number; raw: Record<string, string>; problem: string; line_id: number | null }[]; summary?: { customers: number; adds: number; add_amount: number; deducts: number; deduct_amount: number } | null; dup?: { id: string; code: string; status: string } | null
  repeat?: { id: string; code: string; status: string; rows: number } | null; pending?: number; moved?: { added: number; deducted: number; wallets: number } | null }

const JOB_MIN_ROWS = 300 // same as lib/wallet-job
const COLUMN_HELP = ['Mobile number, email or Shopify customer ID', 'Rupees, above 0', 'add or deduct; blank = add', 'Shown on the customer’s passbook', 'Order number, optional', 'YYYY-MM-DD, adds only; blank = never']
const JOB_STAGES = ['resolve', 'lines', 'credit', 'debit', 'history']
const JOB_STAGE_LABEL: Record<string, string> = { resolve: 'Finding the customers in Shopify', lines: 'Writing ledger lines', credit: 'Adding in Shopify', debit: 'Deducting in Shopify', history: 'Updating customer pages', done: 'Done' }
// Share of the bar each stage owns; inside a stage Shopify's own count of finished lines moves it.
const JOB_SPAN: Record<string, [number, number]> = { resolve: [0, 15], lines: [15, 20], credit: [20, 60], debit: [60, 95], history: [95, 100], done: [100, 100] }
function jobPct(b: Batch): number {
  if (b.status === 'done') return 100
  const [a, z] = JOB_SPAN[b.job_stage ?? 'resolve'] ?? [0, 0]
  const f = b.job_total ? Math.min(1, (b.job_done ?? 0) / b.job_total) : 0
  return Math.round(a + (z - a) * f)
}
async function gzipBase64(f: File): Promise<string> {
  const gz = await new Response(f.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
  let bin = ''
  const u = new Uint8Array(gz)
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(bin)
}

function Bulk({ go }: { go: Go }) {
  const list = useLoad<{ batches: Batch[] }>('/api/wallet/bulk')
  const [view, setView] = useState<BatchView | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const [allFix, setAllFix] = useState(false)
  const [jobPick, setJobPick] = useState(false)
  const [again, setAgain] = useState('') // sheet id whose repeated rows were confirmed
  const [pane, setPane] = useState<'new' | 'history'>('new')
  const [allRows, setAllRows] = useState(false)
  const stop = useRef(false)
  const file = useRef<HTMLInputElement>(null)

  async function upload(f: File) {
    setError(null); setBusy(true); setAllFix(false)
    try {
      // big sheets go compressed: a lakh rows is ~5 MB of text, over the server's request limit
      const sheet = f.size > 1_000_000 ? { csvGz: await gzipBase64(f) } : { csv: await f.text() }
      setView(await api<BatchView>('/api/wallet/bulk', { action: 'check', fileName: f.name, ...sheet })); setJobPick(false); setAllRows(false)
    }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  async function run() {
    if (!view) return
    setConfirm(false); setBusy(true); setError(null); stop.current = false
    try {
      let v = view
      const job = v.batch.rows_ready > JOB_MIN_ROWS || jobPick
      // show the running card at once; the first answer from Shopify replaces it with real counts
      if (v.batch.status === 'checked') setView({ ...v, batch: { ...v.batch, status: 'running', mode: job ? 'job' : 'rows', job_stage: job ? 'resolve' : null, started_at: new Date().toISOString() } })
      const repeatOk = again === v.batch.id
      for (;;) {
        v = await api<BatchView>('/api/wallet/bulk', { action: 'run', id: v.batch.id, confirm: true, job, repeatOk }); setView(v)
        if (v.batch.status !== 'running' || stop.current) break
        if (v.batch.mode === 'job') await new Promise(r => setTimeout(r, 5000)) // Shopify works on its side; look again in 5 s
      }
      list.load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      const now = await api<BatchView>(`/api/wallet/bulk?id=${view.batch.id}`).catch(() => null) // what the server really holds
      if (now) setView(now)
    } finally { setBusy(false) }
  }
  async function cancel() {
    if (!view) return
    stop.current = true
    setError(null)
    await api('/api/wallet/bulk', { action: 'cancel', id: view.batch.id }).catch(e => setError(e instanceof Error ? e.message : String(e)))
    setView(await api<BatchView>(`/api/wallet/bulk?id=${view.batch.id}`)); list.load()
  }
  // examples live on the page only: the download is a blank sheet, so an untouched template can never credit anyone
  const sampleRows = [['9876543210', '500', 'add', 'Late delivery', '#1601204', ''], ['anita@example.com', '250', 'add', 'Festive goodwill', '', addDays(todayIST(), 90)], ['8204127830262', '100', 'deduct', 'Credit given twice', '', '']]
  const blank = `${SHEET_COLUMNS.join(',')}\n`
  const open = async (id: string) => { setAllFix(false); setAllRows(false); setError(null); setView(await api<BatchView>(`/api/wallet/bulk?id=${id}`)); setPane('new') }
  const fresh = () => { setView(null); setError(null); list.load() }

  const b = view?.batch
  const sum = view?.summary ?? null
  const pending = view?.pending ?? 0, moved = view?.moved
  const handled = b ? Math.min(b.rows_ready, b.rows_done + b.rows_failed + pending) : 0
  const rawPct = !b ? 0 : b.mode === 'job' ? jobPct(b) : b.rows_ready ? Math.round((handled / b.rows_ready) * 100) : 0
  const peak = useRef<{ id: string; pct: number }>({ id: '', pct: 0 }) // a stage switch must never move the bar back
  if (b && peak.current.id !== b.id) peak.current = { id: b.id, pct: 0 }
  const pct = b?.status === 'running' ? (peak.current.pct = Math.max(peak.current.pct, rawPct)) : rawPct
  const now = useNow(b?.status === 'running')
  const who = b ? plural(sum?.customers ?? b.rows_ready, 'customer') : ''
  const mixed = !!sum && sum.adds > 0 && sum.deducts > 0
  const onlyDeduct = sum ? sum.adds === 0 && sum.deducts > 0 : !!b && b.amount_total < 0
  const workLabel = !b ? '' : b.mode === 'job'
    ? `${JOB_STAGE_LABEL[b.job_stage ?? 'resolve'] ?? b.job_stage}${b.job_total ? ` · ${(b.job_done ?? 0).toLocaleString('en-IN')} of ${b.job_total.toLocaleString('en-IN')}` : ''}`
    : `${handled.toLocaleString('en-IN')} of ${b.rows_ready.toLocaleString('en-IN')} lines through Shopify`
  const stepNo = !b ? 1 : b.status === 'checked' ? 2 : 3
  const finished = b && ['done', 'cancelled', 'failed'].includes(b.status)
  const goal = !b ? '' : (mixed ? `${who} · ${inr(sum!.add_amount)} in, ${inr(sum!.deduct_amount)} out`
      : `${who} ${onlyDeduct ? 'lose' : 'get'} ${inr(sum ? (onlyDeduct ? sum.deduct_amount : sum.add_amount) : Math.abs(b.amount_total))}`)
  const head = !b ? '' : b.status === 'checked' || b.status === 'running' ? goal // the bar carries the count while it runs
    : b.status === 'done' ? (moved ? finishedHeadline(moved, pending) : 'Run finished') : b.status === 'cancelled' ? `Stopped at ${b.rows_done.toLocaleString('en-IN')} of ${b.rows_ready.toLocaleString('en-IN')}` : 'This sheet failed'
  const sub = !b ? '' : b.status === 'checked' ? `${b.rows_to_fix ? `${plural(b.rows_to_fix, 'row')} need a fix and stay out.` : `All ${plural(b.rows_total, 'row')} are ready.`} Shopify matches each customer when the run starts; nothing moves before you confirm.`
    : b.status === 'running' && b.mode === 'job' ? (/^(Waiting|Could not)/.test(b.job_note ?? '') ? `${b.job_note}.` : 'One Shopify bulk job: you can close this page. The Lister checks on it every 5 minutes.')
    : b.status === 'running' ? (busy ? 'Keep this page open while it runs. It never credits anyone twice.' : 'Paused. Press Continue to carry on; nobody is credited twice.')
    : `Sheet ${b.code}${b.mode === 'job' && b.job_note ? ` · ${b.job_note}` : ''} · ${b.rows_failed.toLocaleString('en-IN')} failed${pending ? ` · ${pending.toLocaleString('en-IN')} not confirmed yet, do not add again` : ''} · ${plural(b.rows_to_fix, 'row')} left out · every line is in the ledger.`
  const fixes = view?.problems ?? []
  const rows = view?.rows ?? []
  const runs = list.data?.batches ?? []
  const anyRunning = runs.some(x => x.status === 'running')
  useEffect(() => { // history keeps itself current while a run is going
    if (pane !== 'history' || !anyRunning) return
    const t = setInterval(() => list.load(), 10_000)
    return () => clearInterval(t)
  }, [pane, anyRunning, list.load]) // eslint-disable-line react-hooks/exhaustive-deps
  const runPct = (x: Batch) => x.mode === 'job' ? jobPct(x) : x.rows_ready ? Math.round(((x.rows_done + x.rows_failed) / x.rows_ready) * 100) : 0
  const runState = (x: Batch) => x.status === 'running' ? 'Running' : x.status === 'cancelled' ? 'Stopped' : x.status === 'failed' ? 'Failed' : 'Done' // failures have their own column
  const when = (t?: string | null) => (t ? `${day(t, false)}, ${time(t)}` : '—')
  return (
    <>
      <div className="wl-seg" role="tablist" aria-label="Bulk credit" style={{ alignSelf: 'flex-start' }}>
        <button type="button" role="tab" aria-selected={pane === 'new'} className={pane === 'new' ? 'on' : ''} onClick={() => setPane('new')}>New run</button>
        <button type="button" role="tab" aria-selected={pane === 'history'} className={pane === 'history' ? 'on' : ''} onClick={() => { setPane('history'); list.load() }}>Run history{runs.length ? ` · ${runs.length}` : ''}</button>
      </div>
      {pane === 'history' && <section className="wl-panel" style={{ padding: 0 }}>
        {!list.data ? <p className="wl-empty">Loading…</p> : !runs.length ? <p className="wl-empty">No runs yet. A sheet shows here once it starts.</p> : <div className="wl-sheet wl-runs" style={{ border: 0 }}><table>
          <thead><tr>{['Run', 'File', 'Lines', 'Done', 'Failed', 'Net', 'Status', 'Started', 'Finished', 'By'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{runs.map(x => (
            <tr key={x.id} tabIndex={0} onClick={() => open(x.id)} onKeyDown={e => { if (e.key === 'Enter') open(x.id) }}>
              <td data-l="Run" className="mono">{x.code}</td><td data-l="File" className="wl-ell" style={{ maxWidth: 220 }}>{x.file_name}</td>
              <td data-l="Lines" className="num">{x.rows_ready.toLocaleString('en-IN')}</td><td data-l="Done" className="num">{x.rows_done.toLocaleString('en-IN')}</td>
              <td data-l="Failed" className={`num${x.rows_failed ? ' bad' : ''}`}>{x.rows_failed.toLocaleString('en-IN')}</td>
              <td data-l="Net" className="num">{x.amount_total < 0 ? '−' : ''}{inr(Math.abs(x.amount_total))}</td>
              <td data-l="Status">{x.status === 'running' ? <span className="wl-minibar"><span className="wl-progress" role="progressbar" aria-label={`${x.code} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={runPct(x)}><span style={{ width: `${runPct(x)}%` }} /></span><b className="num">{runPct(x)}%</b></span> : runState(x)}</td><td data-l="Started">{when(x.started_at)}</td><td data-l="Finished">{when(x.finished_at)}</td><td data-l="By" className="wl-ell" style={{ maxWidth: 160 }}>{x.confirmed_by ?? x.created_by ?? '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>}
      </section>}
      {pane === 'new' && <>
      <Steps items={[{ l: 'Upload' }, { l: 'Review' }, { l: 'Run' }]} step={stepNo} done={!!finished} />
      <section className="wl-panel" style={{ padding: 26 }}>
        {!b && <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <label className={`wl-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) upload(f) }}>
            <svg width="56" height="56" viewBox="0 0 24 24" className="wl-g" aria-hidden><path className="kp" d="M6 2.8h8.6L19 7.2v13a1.2 1.2 0 0 1-1.2 1.2H6a1.2 1.2 0 0 1-1.2-1.2V4A1.2 1.2 0 0 1 6 2.8Z" /><path className="ky" d="M14.6 2.8v4.4H19" /><path d="M8 11h8M8 14h3" stroke="var(--k-sand)" /><circle className="kr" cx="15.4" cy="17" r="3.2" /><path d="M15.4 18.6v-3.2M14 16.6l1.4-1.4 1.4 1.4" stroke="#FFFFFF" strokeWidth="1.3" /></svg>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{busy ? 'Checking the sheet…' : 'Drop the sheet here'}</span>
            <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>CSV · up to 2,00,000 rows · nothing is sent before you confirm</span>
            <input ref={file} type="file" accept=".csv,text/csv" disabled={busy} aria-label="Choose a CSV sheet" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
          {error && <span className="err">{error}</span>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span className="wl-who" style={{ gap: 2 }}><b>Sheet format</b><small style={{ whiteSpace: 'normal' }}>Use these column names. The rows below are examples only.</small></span>
              <a className="wl-btn" href={`data:text/csv;charset=utf-8,${encodeURIComponent(blank)}`} download="wallet-sheet.csv">Download blank sheet</a>
            </div>
            <div className="wl-sheet"><table>
              <thead><tr>{SHEET_COLUMNS.map(c => <th key={c} scope="col">{c}{c === 'phone_or_email' || c === 'amount' || c === 'reason' ? ' *' : ''}</th>)}</tr></thead>
              <tbody>
                {sampleRows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={j === 0 || j === 5 ? 'mono' : ''}>{v || '—'}</td>)}</tr>)}
                <tr className="wl-colhelp">{COLUMN_HELP.map((h, j) => <td key={j}>{h}</td>)}</tr>
              </tbody>
            </table></div>
            <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>Up to 2,00,000 rows; one sheet runs at a time. Customers are not emailed.</span>
          </div>
        </div>}
        {b && <div className="wl-pop" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="th">{b.file_name}</span>
            <h2 className="wl-head2">{head}</h2>
            <p className="text" style={{ fontSize: 15 }}>{sub}</p>
          </div>
          {b.status === 'checked' && <>
            <div className="wl-figs">
              <div><span className="th">Ready</span><b>{b.rows_ready.toLocaleString('en-IN')}</b></div>
              <div><span className="th">To fix</span><b className={b.rows_to_fix ? 'bad' : ''}>{b.rows_to_fix.toLocaleString('en-IN')}</b></div>
              {sum ? <>
                {sum.adds > 0 && <div><span className="th">Added</span><b>+{inr(sum.add_amount)}</b></div>}
                {sum.deducts > 0 && <div><span className="th">Deducted</span><b>−{inr(sum.deduct_amount)}</b></div>}
              </> : <div><span className="th">{b.amount_total >= 0 ? 'Credit given' : 'Credit taken'}</span><b>{inr(Math.abs(b.amount_total))}</b></div>}
            </div>
            {rows.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              <span className="th">What each customer gets</span>
              <div className="wl-sheet"><table>
                <thead><tr>{['Row', 'Customer', 'Type', 'Amount', 'Reason', 'Expires'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>{(allRows ? rows : rows.slice(0, 20)).map(r => (
                  <tr key={r.row_no}>
                    <td className="mono" style={{ color: 'var(--k-mute)' }}>{r.row_no}</td>
                    <td className="mono wl-ell" style={{ maxWidth: 260 }}>{r.display_name || r.raw.phone_or_email}</td>
                    <td>{r.direction === 'debit' ? 'Deduct' : 'Add'}</td>
                    <td className={`num${r.direction === 'debit' ? '' : ' add'}`}>{r.direction === 'debit' ? '−' : '+'}{inr2(Number(r.amount ?? 0))}</td>
                    <td className="wl-ell" style={{ maxWidth: 280 }}>{r.reason}</td>
                    <td>{r.direction === 'debit' ? '—' : r.expires_on ? day(r.expires_on) : 'Never'}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              {(rows.length > 20 && !allRows) ? <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>Showing 20 of {b.rows_ready.toLocaleString('en-IN')} · <button type="button" className="wl-link" onClick={() => setAllRows(true)}>show {rows.length < b.rows_ready ? `the first ${rows.length}` : `all ${rows.length}`}</button></span>
                : b.rows_ready > rows.length ? <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>Showing the first {rows.length.toLocaleString('en-IN')} of {b.rows_ready.toLocaleString('en-IN')}; the rest follow the same sheet.</span> : null}
            </div>}
            {b.rows_ready > JOB_MIN_ROWS
              ? <p style={{ fontSize: 13, color: 'var(--k-mute)', margin: 0 }}>Runs as one Shopify bulk job: Shopify does the work on its side, so you can close this page.</p>
              : <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--k-mute)' }}>
                  <input type="checkbox" checked={jobPick} onChange={e => setJobPick(e.target.checked)} /> Run as one Shopify bulk job (for big sheets; nothing to keep open)</label>}
          </>}
          {b.status !== 'checked' && <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Working label={b.status === 'running' ? workLabel : b.status === 'done' ? (pending ? 'Run finished' : 'Every line is through') : `Stopped at ${handled.toLocaleString('en-IN')} of ${b.rows_ready.toLocaleString('en-IN')}`} pct={pct} done={b.status === 'done'} />
            <span className="wl-clock">{[b.mode === 'job' && b.status === 'running' ? `Step ${Math.max(1, JOB_STAGES.indexOf(b.job_stage ?? 'resolve') + 1)} of ${JOB_STAGES.length}` : '', runClock(b.started_at ?? null, b.finished_at ?? null, pct, b.status === 'running', now)].filter(Boolean).join(' · ')}</span>
          </div>}
          {fixes.length > 0 && <div>
            <span className="th" style={{ display: 'block', paddingBottom: 8 }}>{b.status === 'checked' ? 'Rows to fix' : 'Rows left out or failed'}</span>
            {(allFix ? fixes : fixes.slice(0, 5)).map(p => (
              <div key={p.row_no} className="wl-fix">
                <span className="mono" style={{ fontSize: 12, color: 'var(--k-mute)' }}>Row {p.row_no}</span>
                <span className="mono wl-ell" style={{ fontSize: 12.5 }}>{p.raw.phone_or_email || '—'}</span>
                <span className="bad">{p.problem}</span>
              </div>
            ))}
            {fixes.length > 5 && !allFix && <span style={{ display: 'block', padding: '12px 8px 0', borderTop: '1px solid var(--k-line-4)', fontSize: 13, color: 'var(--k-mute)' }}>
              + {plural(fixes.length - 5, 'more row')} · <button type="button" className="wl-link" onClick={() => setAllFix(true)}>show all {fixes.length}</button></span>}
          </div>}
          {b.status === 'checked' && view?.repeat && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p className="err">{plural(view.repeat.rows, 'row')} of this sheet already ran as {view.repeat.code}. Running it moves that money again. <button type="button" className="wl-link" onClick={() => open(view.repeat!.id)}>Open {view.repeat.code}</button></p>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={again === b.id} onChange={e => setAgain(e.target.checked ? b.id : '')} /> Move that money again</label>
          </div>}
          {b.status === 'checked' && !view?.repeat && view?.dup && <p className="err">A sheet named {b.file_name} {view.dup.status === 'running' ? 'is already running' : 'already ran'} as {view.dup.code}. Running this one too moves the money again. <button type="button" className="wl-link" onClick={() => open(view.dup!.id)}>Open {view.dup.code}</button></p>}
          {error && <p className="err">{error}</p>}
          <div className="wl-acts">
            {b.status === 'checked' && <>
              <button type="button" className="wl-btn" onClick={cancel} disabled={busy}>Discard</button>
              <button type="button" className="wl-btn" onClick={fresh}>Another sheet</button>
              <button type="button" className="wl-btn y big" style={{ fontSize: 15 }} disabled={!b.rows_ready || busy || (!!view?.repeat && again !== b.id)} onClick={() => setConfirm(true)}>
                {mixed ? `Run ${plural(b.rows_ready, 'line')}` : `${onlyDeduct ? 'Deduct from' : 'Credit'} ${who}`}</button>
            </>}
            {b.status === 'running' && (busy ? <button type="button" className="wl-btn" onClick={cancel}>Stop</button>
              : <><button type="button" className="wl-btn" onClick={cancel}>Stop</button><button type="button" className="wl-btn y" onClick={run}>Continue</button></>)}
            {finished && <>
              <button type="button" className="wl-btn" onClick={fresh}>Another sheet</button>
              <button type="button" className="wl-btn k" onClick={() => go({ tab: 'ledger' })}>See in ledger</button>
            </>}
          </div>
        </div>}
      </section>
      </>}
      {confirm && b && <Confirm title={mixed ? `Add ${inr(sum!.add_amount)} and deduct ${inr(sum!.deduct_amount)} across ${who}?`
          : onlyDeduct ? `Deduct ${inr(sum?.deduct_amount ?? Math.abs(b.amount_total))} from ${who}?` : `Give ${inr(sum?.add_amount ?? b.amount_total)} to ${who}?`}
        text={`Shopify store credit, each line with its own expiry.${b.rows_to_fix ? ` The ${plural(b.rows_to_fix, 'row')} to fix stay out.` : ''} Every line runs once, even if the run restarts.`}
        yes={mixed || onlyDeduct ? 'Yes, run it' : 'Yes, credit them'} busy={busy} onYes={run} onNo={() => setConfirm(false)} />}
    </>
  )
}
