'use client'

import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { canSendAgain, type Kind, KIND_LABEL, todayIST, addDays, isWalletManager, limitError, maySendAgain } from '@/lib/wallet-rules'
import { useWalletMe } from './me'

export type Dir = 'credit' | 'debit'
export interface Line {
  held?: boolean; id: number; customer_gid: string; customer_name: string; customer_contact?: string; direction: Dir; kind: Kind; amount: number; balance_after: number | null; balance_before: number | null
  expires_on: string | null; reason: string; order_ref: string | null; team_note: string | null; source: 'lister' | 'bulk' | 'shopify'; actor: string | null; batch_id: string | null
  idempotency_key: string; status: 'pending' | 'synced' | 'failed'; shopify_txn_gid: string | null; error: string | null; created_at: string; synced_at: string | null
}
export interface Account { history_loaded_at?: string | null; customer_gid: string; display_name: string; contact_hint: string; balance: number; expiring_30d: number; next_expiry_on: string | null; last_line_at: string | null; synced_at: string | null }
export interface Card { expiry_known?: boolean; id: string; name: string; contact: string; email?: string; phone?: string; orders: number; balance: number; expiring_30d?: number; next_expiry_on?: string | null; last_line_at?: string | null }
export interface Page<T> { rows: T[]; total: number; page: number; size: number }
export interface Batch { id: string; code: string; file_name: string; rows_total: number; rows_ready: number; rows_to_fix: number; amount_total: number; status: string; rows_done: number; rows_failed: number; created_by?: string | null; confirmed_by?: string | null; started_at?: string | null; finished_at?: string | null; created_at: string; mode?: 'rows' | 'job'; job_stage?: string | null; job_note?: string | null; job_done?: number | null; job_total?: number | null }

export interface OverviewData {
  figures: { held: number; holders: number; expiring_30d: number; expiring_customers: number; given_28d: number; spent_28d: number; taken_28d: number; expired_28d: number; not_synced: number
    weeks: { week: string; given: number | null; spent: number | null; net: number | null }[] }
  recent: Line[]; waiting: Line | null; top: { customer_gid: string; display_name: string; balance: number }[]
}

// paise are shown when there are any: the screen must say what is sent
export const inr = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 })}`
export const UNCONFIRMED = 'Not confirmed yet. Do not add it again. We keep checking with Shopify.'
export const signed = (l: Pick<Line, 'direction' | 'amount'>) => `${l.direction === 'credit' ? '+' : '−'}${inr(l.amount)}`
export const IST = { timeZone: 'Asia/Kolkata' } as const
export const asDate = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00+05:30` : s)
export const day = (s: string | null, year = true) => (s ? asDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), ...IST }).replace('Sept', 'Sep') : '')
export const time = (s: string) => new Date(s).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, ...IST })
export const ymd = (s: string) => new Date(new Date(s).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)
export const plural = (n: number, w: string) => `${n.toLocaleString('en-IN')} ${w}${n === 1 ? '' : 's'}`
export const custParam = (gid: string) => gid.split('/').pop() ?? gid
export const custId = (gid: string) => `#CUST-${custParam(gid)}`
export const contactBits = (c: Card) => (c.contact ?? '').split(/ \| | · /).filter(Boolean)
export const mailOf = (c: Card) => c.email ?? contactBits(c).find(p => p.includes('@')) ?? ''
export const phoneOf = (c: Card) => c.phone ?? contactBits(c).find(p => !p.includes('@')) ?? ''
export const inr2 = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?'
export const first = (n: string) => n.split(/\s+/)[0] || n
export const relDay = (s: string | null) => {
  if (!s) return '—'
  const d = ymd(s), t = todayIST()
  return d === t ? 'Today' : d === addDays(t, -1) ? 'Yesterday' : day(s, false)
}
export const amtClass = (l: Line) => (l.status !== 'synced' ? 'bad' : l.direction === 'credit' ? 'add' : '')
export const whyLine = (l: Line, withKind = false) => [withKind && KIND_LABEL[l.kind], l.reason || (l.order_ref && `Order ${l.order_ref}`),
  l.expires_on && `expires ${day(l.expires_on, false)}`, l.source === 'shopify' ? 'Shopify' : l.actor].filter(Boolean).join(' · ')

export async function api<T>(url: string, body?: unknown, method = 'POST'): Promise<T> {
  const r = await fetch(url, body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok && !(j && (j.line || j.batch))) throw new Error(j.error ?? `HTTP ${r.status}`)
  return j as T
}

export function useLoad<T>(url: string | null) {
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


/** Tab ids stay as before so saved links keep working; `adjust` now opens Give credit. */
export const TABS = [
  { id: 'overview', label: 'Give credit' }, { id: 'bulk', label: 'Sheet' }, { id: 'customers', label: 'Customers' },
  { id: 'ledger', label: 'History' }, { id: 'team', label: 'Team' },
] as const
export const tabsFor = (role: string) => TABS.filter(t => isWalletManager(role) || (t.id !== 'bulk' && t.id !== 'team'))

/** Send again shows only where the server would allow it. */
export function useMaySend() {
  const me = useWalletMe()
  return (l: Line) => canSendAgain(l) && maySendAgain(me.role, me.email, l.actor) && !limitError(me.role, l.amount)
}

export type Go = (to: { tab?: string; customer?: string; line?: number }, push?: boolean) => void

export function Failed({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div className="wl-note bad" role="alert">
      <span>Could not load: {error}</span>
      <button type="button" className="k-btn" onClick={retry}>Try again</button>
    </div>
  )
}

/** Determinate bar with the step in words on the left and the % on the right. */
export function Working({ label, pct, done = false }: { label: string; pct: number; done?: boolean }) {
  return (
    <div className="wl-work" role="status" aria-live="polite">
      <div className="wl-work-top"><span className="wl-ell">{label}</span><b className="num">{pct}%</b></div>
      <div className={`wl-progress${done ? ' done' : ''}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><span style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

/** A request with no progress events of its own: eases toward 95% over about `ms`, the caller jumps it to 100 on the
 *  answer. Honest enough for a 1–2 s Shopify call, and the bar never sits still. */
export function useCreep(on: boolean, ms: number) {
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
export function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { if (!on) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [on])
  return now
}
export const dur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` }
/** Started · time so far · time left, from the start time and the share done (an upload-style estimate). */
export function runClock(startedAt: string | null, finishedAt: string | null, pct: number, running: boolean, now: number): string {
  if (!startedAt) return ''
  const t0 = Date.parse(startedAt)
  const start = `Started ${time(startedAt)}`
  if (!running) return finishedAt ? `${start} · took ${dur(Date.parse(finishedAt) - t0)}` : start
  const gone = now - t0
  const left = pct >= 2 && pct < 100 && gone >= 10_000 ? (gone * (100 - pct)) / pct : null
  const eta = left === null ? 'working out time left' : left < 60_000 ? 'under a minute left' : `about ${Math.ceil(left / 60_000)} min left`
  return `${start} · ${dur(gone)} so far · ${eta}`
}

/** Dialogs and the line drawer sit on <body>: the page column is a size container, which would trap `fixed`. */
export function Overlay({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(false)
  useEffect(() => setOn(true), [])
  return on ? createPortal(children, document.body) : null
}

export type Fact = [string, React.ReactNode]
export const Facts = ({ rows }: { rows: Fact[] }) => <dl className="wl-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>

export function Confirm({ title, text, facts, yes, busyText = 'Sending…', busy, onYes, onNo, working }: { title: string; text: string; facts?: Fact[]; yes: string; busyText?: string; busy: boolean; onYes: () => void; onNo: () => void; working?: { title: string; label: string; pct: number; done: boolean } | null }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onNo() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [busy, onNo])
  return (
    <Overlay>
      <div className="wl-dlg-bg" onClick={e => { if (e.target === e.currentTarget && !busy) onNo() }}>
        <div role="dialog" aria-modal="true" aria-labelledby="wl-cf" className="wl-dlg wl-pop">
          <h2 id="wl-cf">{working ? working.title : title}</h2>
          {working ? <Working label={working.label} pct={working.pct} done={working.done} /> : <>
            {facts && <Facts rows={facts} />}
            <p className="wl-dlg-text">{text}</p>
            <div className="wl-acts end">
              <button type="button" className="k-btn" autoFocus onClick={onNo} disabled={busy}>Cancel</button>
              <button type="button" className="k-btn k-btn--y" onClick={onYes} disabled={busy}>{busy ? busyText : yes}</button>
            </div>
          </>}
        </div>
      </div>
    </Overlay>
  )
}

/** A line that is not in Shopify: what it is, why, and Send again where the server allows it. */
export function Retry({ line, go, onDone }: { line: Line; go: Go; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  async function resend() {
    setBusy(true); setMsg(null)
    try { await api('/api/wallet', { action: 'resend', id: line.id }); onDone() } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const canSend = useMaySend()(line)
  return (
    <div className="wl-note">
      <span>
        <button type="button" className="wl-linkbtn" onClick={() => go({ line: line.id })}>{line.customer_name}&apos;s {inr(line.amount)} {KIND_LABEL[line.kind].toLowerCase()}</button>
        {line.status === 'failed' ? ` was refused by Shopify${line.error ? `: ${line.error}` : ''}` : `: ${UNCONFIRMED}`}
        {msg && <span className="bad" style={{ display: 'block' }}>{msg}</span>}
      </span>
      {canSend && <button type="button" className="k-btn k-btn--k" onClick={resend} disabled={busy}>{busy ? 'Checking Shopify…' : 'Send again'}</button>}
    </div>
  )
}

export const Pill = ({ status }: { status: Line['status'] }) => status === 'synced' ? null
  : <span className={`wl-pill ${status === 'pending' ? 'amber' : 'rust'}`}>{status === 'pending' ? 'Not confirmed' : 'Refused'}</span>

export const SearchIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
