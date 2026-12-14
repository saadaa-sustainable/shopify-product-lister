'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { IdChip, PageHero, Panel, Status, StickyTabs } from '@/components/kit'
import Skeleton from '@/components/ui/Skeleton'
import { useUrlParam } from '@/lib/use-url-param'
import { CREDIT_KINDS, DEBIT_KINDS, KIND_LABEL, NEEDS_ORDER, SHEET_COLUMNS, defaultExpiry, lineCode, normOrder, todayIST, addDays, type Kind, type ListerKind } from '@/lib/wallet-rules'

/** Wallet (canvas https://claude.ai/artifact/VoEivYEFJd5Pu1sEABJqDn): Shopify store credit with a ledger.
 *  Tabs (?tab=): overview · customers · ledger · adjust · bulk. Detail views: ?customer=<id> and ?line=<id>.
 *  Data: GET/POST /api/wallet, /api/wallet/bulk. Every add/deduct is confirmed in a popup first. */

type Dir = 'credit' | 'debit'
interface Line {
  id: number; customer_gid: string; customer_name: string; direction: Dir; kind: Kind; amount: number; balance_after: number | null; balance_before: number | null
  expires_on: string | null; reason: string; order_ref: string | null; team_note: string | null; source: 'lister' | 'bulk' | 'shopify'; actor: string | null
  idempotency_key: string; status: 'pending' | 'synced' | 'failed'; shopify_txn_gid: string | null; error: string | null; created_at: string
}
interface Account { customer_gid: string; display_name: string; contact_hint: string; balance: number; expiring_30d: number; next_expiry_on: string | null; synced_at: string | null }
interface Card { id: string; name: string; contact: string; orders: number; balance: number }
interface Page<T> { rows: T[]; total: number; page: number; size: number }
interface Batch { id: string; code: string; file_name: string; rows_total: number; rows_ready: number; rows_to_fix: number; amount_total: number; status: string; rows_done: number; rows_failed: number; created_at: string }

const inr = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`
const signed = (l: Pick<Line, 'direction' | 'amount'>) => `${l.direction === 'credit' ? '+' : '−'}${inr(l.amount)}`
const day = (s: string | null, year = true) => (s ? new Date(s.length === 10 ? `${s}T12:00:00+05:30` : s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'Asia/Kolkata' }) : '')
const when = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const plural = (n: number, w: string) => `${n.toLocaleString('en-IN')} ${w}${n === 1 ? '' : 's'}`
const custParam = (gid: string) => gid.split('/').pop() ?? gid

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok && !(j && (j.line || j.batch))) throw new Error(j.error ?? `HTTP ${r.status}`)
  return j as T
}

const TABS = [
  { id: 'overview', label: 'Overview' }, { id: 'customers', label: 'Customers' }, { id: 'ledger', label: 'Ledger' },
  { id: 'adjust', label: 'Add or deduct' }, { id: 'bulk', label: 'Bulk sheet' },
]

export default function WalletPage() {
  return <Suspense fallback={null}><WalletScreen /></Suspense>
}

function WalletScreen() {
  const [tabParam, setTab] = useUrlParam('tab', 'overview')
  const [customer, setCustomer] = useUrlParam('customer')
  const [line, setLine] = useUrlParam('line')
  const [preset, setPreset] = useState<{ card: Card; dir: Dir } | null>(null)
  const tab = TABS.some(t => t.id === tabParam) ? tabParam : 'overview'
  const openCustomer = (gid: string) => { setLine(null); setCustomer(custParam(gid), { push: true }) }
  const openLine = (id: number) => setLine(String(id), { push: true })
  const go = (t: string) => { setCustomer(null); setLine(null); setTab(t) }

  let body
  if (line) body = <LineView id={Number(line)} onBack={() => history.back()} onCustomer={openCustomer} />
  else if (customer) body = <CustomerView id={customer} onBack={() => history.back()} onLine={openLine}
    onAdjust={(card, dir) => { setPreset({ card, dir }); go('adjust') }} />
  else if (tab === 'customers') body = <Customers onOpen={openCustomer} />
  else if (tab === 'ledger') body = <Ledger onLine={openLine} />
  else if (tab === 'adjust') body = <Adjust preset={preset} onDone={openLine} key={preset ? `${preset.card.id}:${preset.dir}` : 'new'} />
  else if (tab === 'bulk') body = <Bulk />
  else body = <Overview onLine={openLine} onCustomer={openCustomer} go={go} />

  return (
    <div className="wl-page">
      <PageHero glyph="key" kicker="Customers · Wallet" title="Wallet"
        text="Shopify store credit with a reason and an expiry on every move, kept in one ledger." />
      <StickyTabs label="Wallet sections" items={TABS} value={customer || line ? '' : tab} onChange={t => { if (t === 'adjust') setPreset(null); go(t) }} />
      {body}
    </div>
  )
}

function useLoad<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!url) return
    setError(null)
    try { setData(await api<T>(url)) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }, [url])
  useEffect(() => { setData(null); load() }, [load])
  return { data, error, load, setData }
}

function Failed({ what, error, retry }: { what: string; error: string; retry: () => void }) {
  return (
    <Panel title={`${what} could not load`} glyph="alert" actions={<button type="button" className="k-btn" onClick={retry}>Try again</button>}>
      <Status tone="bad">{error}</Status>
    </Panel>
  )
}

function LineRow({ l, onClick, showWho = true }: { l: Line; onClick: () => void; showWho?: boolean }) {
  const state = l.status === 'synced' ? null : l.status === 'pending' ? 'Waiting for Shopify' : 'Not done'
  return (
    <button type="button" className="wl-line" onClick={onClick}>
      <span style={{ minWidth: 0 }}>
        <span className="wl-who">{showWho ? l.customer_name : KIND_LABEL[l.kind]}</span>
        <span className="wl-sub" style={{ display: 'block' }}>
          {[showWho && KIND_LABEL[l.kind], l.reason || l.order_ref, when(l.created_at), l.expires_on && `expires ${day(l.expires_on)}`].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className={`wl-amt ${l.direction === 'credit' ? 'add' : ''}`}>
        {signed(l)}
        <small>{state ? <Status tone={l.status === 'failed' ? 'bad' : 'warn'}>{state}</Status> : l.balance_after != null ? `${inr(l.balance_after)} after` : ''}</small>
      </span>
    </button>
  )
}

// ── Overview ──────────────────────────────────────────────────────────────────────────────────────

interface OverviewData {
  figures: { held: number; holders: number; expiring_30d: number; expiring_customers: number; given_28d: number; spent_28d: number; taken_28d: number; expired_28d: number; not_synced: number }
  recent: Line[]; expiring: Account[]
}

function Overview({ onLine, onCustomer, go }: { onLine: (id: number) => void; onCustomer: (gid: string) => void; go: (t: string) => void }) {
  const { data, error, load } = useLoad<OverviewData>('/api/wallet?view=overview')
  if (error) return <Failed what="Wallet" error={error} retry={load} />
  if (!data) return <Skeleton height="420px" borderRadius="22px" />
  const f = data.figures
  return (
    <>
      <div className="wl-stats">
        <div className="wl-stat"><span className="wl-lbl">Held now</span><b>{inr(f.held)}</b><span>{plural(f.holders, 'customer')}</span></div>
        <div className="wl-stat"><span className="wl-lbl">Expires in 30 days</span><b>{inr(f.expiring_30d)}</b><span>{plural(f.expiring_customers, 'customer')}</span></div>
        <div className="wl-stat"><span className="wl-lbl">Given, last 28 days</span><b>{inr(f.given_28d)}</b><span>{inr(f.taken_28d)} deducted</span></div>
        <div className="wl-stat"><span className="wl-lbl">Spent at checkout</span><b>{inr(f.spent_28d)}</b><span>{inr(f.expired_28d)} expired unused</span></div>
      </div>
      {f.not_synced > 0 && (
        <Panel title={`${plural(f.not_synced, 'line')} not in Shopify yet`} glyph="alert" soft
          actions={<button type="button" className="k-btn" onClick={() => go('ledger')}>Open the ledger</button>}>
          <p className="wl-note">Waiting lines are checked and sent again tonight. Lines marked Not done need a new entry.</p>
        </Panel>
      )}
      <div className="wl-grid2">
        <Panel title="Latest moves" glyph="log" actions={<button type="button" className="k-btn" onClick={() => go('ledger')}>All lines</button>}>
          <div className="wl-list">
            {data.recent.length ? data.recent.map(l => <LineRow key={l.id} l={l} onClick={() => onLine(l.id)} />) : <p className="wl-note">No store credit moves yet. Add the first from Add or deduct.</p>}
          </div>
        </Panel>
        <Panel title="Expiring soon" glyph="alarm">
          <div className="wl-list">
            {data.expiring.length ? data.expiring.map(a => (
              <button key={a.customer_gid} type="button" className="wl-line" onClick={() => onCustomer(a.customer_gid)}>
                <span><span className="wl-who">{a.display_name}</span><span className="wl-sub" style={{ display: 'block' }}>{day(a.next_expiry_on)}</span></span>
                <span className="wl-amt">{inr(a.expiring_30d)}<small>of {inr(a.balance)}</small></span>
              </button>
            )) : <p className="wl-note">Nothing expires in the next 30 days.</p>}
          </div>
        </Panel>
      </div>
    </>
  )
}

// ── Customers ─────────────────────────────────────────────────────────────────────────────────────

function Customers({ onOpen }: { onOpen: (gid: string) => void }) {
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [filter, setFilter] = useState<'all' | 'expiring'>('all')
  const [page, setPage] = useState(0)
  useEffect(() => { const t = setTimeout(() => { setDebounced(q); setPage(0) }, 300); return () => clearTimeout(t) }, [q])
  const { data, error, load } = useLoad<Page<Account>>(`/api/wallet?view=accounts&q=${encodeURIComponent(debounced)}&filter=${filter}&page=${page}`)
  return (
    <Panel title="Customers with store credit" glyph="people" sub={data ? plural(data.total, 'customer') : undefined}>
      <div className="wl-list">
        <div className="wl-tools">
          <label className="k-search"><span aria-hidden>⌕</span><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name" aria-label="Search customers by name" /></label>
          <div className="k-seg" role="group" aria-label="Filter">
            <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => { setFilter('all'); setPage(0) }}>All</button>
            <button type="button" className={filter === 'expiring' ? 'on' : ''} onClick={() => { setFilter('expiring'); setPage(0) }}>Expiring in 30 days</button>
          </div>
        </div>
        {error ? <Status tone="bad">{error} <button type="button" className="k-btn" onClick={load}>Try again</button></Status>
          : !data ? <Skeleton height="240px" borderRadius="14px" />
          : !data.rows.length ? <p className="wl-note">{debounced ? `No wallet customer named "${debounced}". To give credit to someone new, use Add or deduct.` : 'No customers in the wallet yet.'}</p>
          : data.rows.map(a => (
            <button key={a.customer_gid} type="button" className="wl-line" onClick={() => onOpen(a.customer_gid)}>
              <span style={{ minWidth: 0 }}><span className="wl-who">{a.display_name}</span><span className="wl-sub" style={{ display: 'block' }}>{a.contact_hint || custParam(a.customer_gid)}</span></span>
              <span className="wl-amt">{inr(a.balance)}{a.expiring_30d > 0 && <small>{inr(a.expiring_30d)} expires {day(a.next_expiry_on, false)}</small>}</span>
            </button>
          ))}
        {data && data.total > (page + 1) * data.size && <button type="button" className="k-btn wl-more" onClick={() => setPage(p => p + 1)}>Next {data.size}</button>}
        {page > 0 && <button type="button" className="k-btn wl-more" onClick={() => setPage(p => p - 1)}>Back</button>}
      </div>
    </Panel>
  )
}

function CustomerView({ id, onBack, onLine, onAdjust }: { id: string; onBack: () => void; onLine: (id: number) => void; onAdjust: (c: Card, d: Dir) => void }) {
  const { data, error, load } = useLoad<{ account: Account | null; customer: Card; lines: Page<Line> }>(`/api/wallet?view=customer&id=${encodeURIComponent(id)}`)
  const [syncing, setSyncing] = useState(false)
  async function sync() {
    setSyncing(true)
    try { await api('/api/wallet', { action: 'sync', customerId: id }); await load() } finally { setSyncing(false) }
  }
  if (error) return <Failed what="This customer" error={error} retry={load} />
  if (!data) return <Skeleton height="420px" borderRadius="22px" />
  const { customer: c, account: a, lines } = data
  return (
    <>
      <button type="button" className="wl-back" onClick={onBack}>← Back</button>
      <div className="wl-grid2">
        <Panel title={c.name} glyph="people" sub={c.contact || undefined}>
          <div className="wl-list">
            <div className="wl-big">{inr(c.balance)}</div>
            <p className="wl-note">{a?.expiring_30d ? `${inr(a.expiring_30d)} expires on ${day(a.next_expiry_on)}` : a?.next_expiry_on ? `Next expiry ${day(a.next_expiry_on)}` : 'Nothing expiring'}</p>
            <div className="wl-acts">
              <button type="button" className="k-btn k-btn--y" onClick={() => onAdjust(c, 'credit')}>Add credit</button>
              <button type="button" className="k-btn" onClick={() => onAdjust(c, 'debit')} disabled={c.balance <= 0} title={c.balance <= 0 ? 'No balance to deduct' : undefined}>Deduct</button>
              <button type="button" className="k-btn" onClick={sync} disabled={syncing}>{syncing ? 'Reading Shopify…' : 'Reread Shopify'}</button>
            </div>
          </div>
        </Panel>
        <Panel title="Customer" glyph="key">
          <dl className="wl-facts">
            <dt>Shopify ID</dt><dd><IdChip>{custParam(c.id)}</IdChip></dd>
            <dt>Orders</dt><dd>{c.orders.toLocaleString('en-IN')}</dd>
            <dt>Last read</dt><dd>{a?.synced_at ? when(a.synced_at) : 'Not yet'}</dd>
          </dl>
        </Panel>
      </div>
      <Panel title="Ledger" glyph="log" sub={plural(lines.total, 'line')}>
        <div className="wl-list">
          {lines.rows.length ? lines.rows.map(l => <LineRow key={l.id} l={l} showWho={false} onClick={() => onLine(l.id)} />) : <p className="wl-note">No store credit moves for this customer yet.</p>}
        </div>
      </Panel>
    </>
  )
}

// ── Ledger ────────────────────────────────────────────────────────────────────────────────────────

const LEDGER_FILTERS = [
  { id: 'all', label: 'All', q: '' }, { id: 'credit', label: 'Added', q: '&direction=credit' }, { id: 'debit', label: 'Deducted', q: '&direction=debit' },
  { id: 'pending', label: 'Waiting', q: '&status=pending' }, { id: 'failed', label: 'Not done', q: '&status=failed' },
]

function Ledger({ onLine }: { onLine: (id: number) => void }) {
  const [f, setF] = useState('all')
  const [page, setPage] = useState(0)
  const { data, error, load } = useLoad<Page<Line>>(`/api/wallet?view=lines${LEDGER_FILTERS.find(x => x.id === f)!.q}&page=${page}`)
  return (
    <Panel title="Ledger" glyph="log" sub={data ? plural(data.total, 'line') : undefined}>
      <div className="wl-list">
        <div className="k-seg" role="group" aria-label="Filter lines">
          {LEDGER_FILTERS.map(x => <button key={x.id} type="button" className={f === x.id ? 'on' : ''} onClick={() => { setF(x.id); setPage(0) }}>{x.label}</button>)}
        </div>
        {error ? <Status tone="bad">{error} <button type="button" className="k-btn" onClick={load}>Try again</button></Status>
          : !data ? <Skeleton height="300px" borderRadius="14px" />
          : !data.rows.length ? <p className="wl-note">No lines here.</p>
          : data.rows.map(l => <LineRow key={l.id} l={l} onClick={() => onLine(l.id)} />)}
        {data && data.total > (page + 1) * data.size && <button type="button" className="k-btn wl-more" onClick={() => setPage(p => p + 1)}>Next {data.size}</button>}
        {page > 0 && <button type="button" className="k-btn wl-more" onClick={() => setPage(p => p - 1)}>Back</button>}
      </div>
    </Panel>
  )
}

const SOURCE = { lister: 'Lister', bulk: 'Bulk sheet', shopify: 'Shopify' } as const

function LineView({ id, onBack, onCustomer }: { id: number; onBack: () => void; onCustomer: (gid: string) => void }) {
  const { data, error, load, setData } = useLoad<{ line: Line }>(`/api/wallet?view=line&id=${id}`)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  async function resend() {
    setBusy(true); setMsg(null)
    try { const r = await api<{ line: Line }>('/api/wallet', { action: 'resend', id }); setData({ line: { ...data!.line, ...r.line } }); load() }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  if (error) return <Failed what="This line" error={error} retry={load} />
  if (!data) return <Skeleton height="360px" borderRadius="22px" />
  const l = data.line
  return (
    <>
      <button type="button" className="wl-back" onClick={onBack}>← Back</button>
      <Panel title={`${signed(l)} · ${KIND_LABEL[l.kind]}`} glyph="log" sub={lineCode(l.id)}
        actions={l.status === 'pending' && l.source !== 'shopify' ? <button type="button" className="k-btn k-btn--y" onClick={resend} disabled={busy}>{busy ? 'Checking Shopify…' : 'Send again'}</button> : undefined}>
        <div className="wl-list">
          {l.balance_after != null && <div className="wl-big">{inr(l.balance_before ?? 0)} → {inr(l.balance_after)}</div>}
          {l.status !== 'synced' && <Status tone={l.status === 'failed' ? 'bad' : 'warn'}>{l.status === 'failed' ? `Not done: ${l.error ?? 'Shopify refused it'}` : `Waiting for Shopify${l.error ? `: ${l.error}` : ''}`}</Status>}
          {msg && <p className="wl-err">{msg}</p>}
          <dl className="wl-facts">
            <dt>Customer</dt><dd><button type="button" className="wl-back" style={{ color: 'var(--k-ink)', textDecoration: 'underline' }} onClick={() => onCustomer(l.customer_gid)}>{l.customer_name}</button></dd>
            {l.reason && <><dt>Reason</dt><dd>{l.reason}</dd></>}
            {l.order_ref && <><dt>Order</dt><dd>{l.order_ref}</dd></>}
            {l.direction === 'credit' && <><dt>Expires</dt><dd>{l.expires_on ? day(l.expires_on) : 'Never'}</dd></>}
            {l.team_note && <><dt>Team note</dt><dd>{l.team_note}</dd></>}
            <dt>When</dt><dd>{when(l.created_at)}</dd>
            <dt>By</dt><dd>{SOURCE[l.source]}{l.actor ? ` · ${l.actor}` : ''}</dd>
            {l.shopify_txn_gid && <><dt>Shopify</dt><dd><IdChip>{custParam(l.shopify_txn_gid)}</IdChip></dd></>}
          </dl>
        </div>
      </Panel>
    </>
  )
}

// ── Add or deduct ─────────────────────────────────────────────────────────────────────────────────

type ExpiryPick = 'default' | 'never' | 'date'

function Adjust({ preset, onDone }: { preset: { card: Card; dir: Dir } | null; onDone: (id: number) => void }) {
  const [step, setStep] = useState(preset ? 2 : 1)
  const [card, setCard] = useState<Card | null>(preset?.card ?? null)
  const [dir, setDir] = useState<Dir>(preset?.dir ?? 'credit')
  const [kind, setKind] = useState<ListerKind>(preset?.dir === 'debit' ? 'correction' : 'goodwill')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [order, setOrder] = useState('')
  const [note, setNote] = useState('')
  const [exp, setExp] = useState<ExpiryPick>('default')
  const [expDate, setExpDate] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = useRef(`adj:${crypto.randomUUID()}`)

  const kinds = dir === 'credit' ? CREDIT_KINDS : DEBIT_KINDS
  const amt = Number(amount)
  const expiresOn = dir === 'debit' ? null : exp === 'never' ? null : exp === 'date' ? expDate || null : defaultExpiry(kind)
  const needsOrder = NEEDS_ORDER.has(kind)
  const after = card ? card.balance + (dir === 'credit' ? amt : -amt) : 0
  const formError = !(amt > 0) ? 'Enter an amount' : amt > 50_000 ? 'At most ₹50,000 in one line'
    : dir === 'debit' && card && amt > card.balance ? `More than the balance (${inr(card.balance)})`
    : reason.trim().length < 3 ? 'Add a reason' : needsOrder && !order.trim() ? `${KIND_LABEL[kind]} needs the order number`
    : exp === 'date' && dir === 'credit' && (!expDate || expDate <= todayIST()) ? 'Pick an expiry after today' : null

  function setDirection(d: Dir) { setDir(d); setKind(d === 'credit' ? 'goodwill' : 'correction'); setExp('default') }

  async function submit() {
    setBusy(true); setError(null)
    try {
      const r = await api<{ line: { id: number; status: string; error: string | null } }>('/api/wallet', {
        action: 'adjust', customerId: card!.id, key: key.current, direction: dir, kind, amount: amt, reason, orderRef: order || null, teamNote: note || null, expiresOn, confirm: true,
      })
      setConfirm(false)
      if (r.line.status === 'failed') { setError(`Shopify refused it: ${r.line.error}`); key.current = `adj:${crypto.randomUUID()}`; return }
      onDone(r.line.id)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setConfirm(false) } finally { setBusy(false) }
  }

  const steps = ['Customer', 'Amount and reason', 'Review']
  return (
    <Panel title={dir === 'credit' ? 'Add store credit' : 'Deduct store credit'} glyph="key">
      <div className="wl-form">
        <div className="wl-steps">{steps.map((s, i) => <span key={s} className={step === i + 1 ? 'on' : ''}><i>{i + 1}</i>{s}</span>)}</div>

        {step === 1 && <CustomerSearch picked={card} onPick={c => { setCard(c); setStep(2) }} />}

        {step === 2 && card && <>
          <div className="wl-pick"><span><b>{card.name}</b> <span className="wl-note">· {inr(card.balance)} now</span></span><button type="button" className="k-btn" onClick={() => setStep(1)}>Change</button></div>
          <div className="k-seg" role="group" aria-label="Add or deduct">
            <button type="button" className={dir === 'credit' ? 'on' : ''} onClick={() => setDirection('credit')}>Add</button>
            <button type="button" className={dir === 'debit' ? 'on' : ''} onClick={() => setDirection('debit')} disabled={card.balance <= 0}>Deduct</button>
          </div>
          <div className="wl-fld" role="group" aria-labelledby="wl-type"><span id="wl-type">Type</span><div className="wl-chips">{kinds.map(k => <button key={k.id} type="button" aria-pressed={kind === k.id} className={kind === k.id ? 'on' : ''} onClick={() => { setKind(k.id); setExp('default') }}>{k.label}</button>)}</div></div>
          <label>Amount (₹)<input className="k-field" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="500" /></label>
          {dir === 'credit' && (
            <div className="wl-fld" role="group" aria-labelledby="wl-exp"><span id="wl-exp">Expires</span>
              <div className="wl-chips">
                <button type="button" aria-pressed={exp === 'default'} className={exp === 'default' ? 'on' : ''} onClick={() => setExp('default')}>{defaultExpiry(kind) ? `${day(defaultExpiry(kind))} (${CREDIT_KINDS.find(k => k.id === kind)?.expiryDays} days)` : 'Never (default)'}</button>
                {defaultExpiry(kind) && <button type="button" aria-pressed={exp === 'never'} className={exp === 'never' ? 'on' : ''} onClick={() => setExp('never')}>Never</button>}
                <button type="button" aria-pressed={exp === 'date'} className={exp === 'date' ? 'on' : ''} onClick={() => setExp('date')}>Pick a date</button>
              </div>
              {exp === 'date' && <input className="k-field" type="date" aria-label="Expiry date" min={addDays(todayIST(), 1)} value={expDate} onChange={e => setExpDate(e.target.value)} />}
              {kind === 'refund' && <small>Refund credit is the customer&apos;s own money, so it never expires unless you pick a date.</small>}
            </div>
          )}
          <label>Reason <small>shown in the ledger</small><input className="k-field" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="Late delivery on her last order" /></label>
          <label>Order {needsOrder ? <small>needed for {KIND_LABEL[kind].toLowerCase()}</small> : <small>optional</small>}<input className="k-field" value={order} onChange={e => setOrder(e.target.value)} placeholder="#1601204" /></label>
          <label>Team note <small>optional, only the team sees it</small><input className="k-field" value={note} onChange={e => setNote(e.target.value)} maxLength={500} /></label>
          <div className="wl-acts"><button type="button" className="k-btn k-btn--y" disabled={!!formError} onClick={() => setStep(3)}>Review</button>{formError && amount && <span className="wl-err">{formError}</span>}</div>
        </>}

        {step === 3 && card && <>
          <dl className="wl-facts">
            <dt>Customer</dt><dd>{card.name}</dd>
            <dt>{dir === 'credit' ? 'Add' : 'Deduct'}</dt><dd><b>{inr(amt)}</b> · {KIND_LABEL[kind]}</dd>
            <dt>Balance</dt><dd>{inr(card.balance)} → <b>{inr(after)}</b></dd>
            {dir === 'credit' && <><dt>Expires</dt><dd>{expiresOn ? day(expiresOn) : 'Never'}</dd></>}
            <dt>Reason</dt><dd>{reason}</dd>
            {order.trim() && <><dt>Order</dt><dd>{normOrder(order)}</dd></>}
            {note && <><dt>Team note</dt><dd>{note}</dd></>}
          </dl>
          <p className="wl-note">Saved in the ledger and sent to Shopify store credit at once. The customer is not emailed.</p>
          {error && <p className="wl-err">{error}</p>}
          <div className="wl-acts">
            <button type="button" className="k-btn" onClick={() => setStep(2)}>Edit</button>
            <button type="button" className="k-btn k-btn--y" onClick={() => setConfirm(true)}>{dir === 'credit' ? 'Add' : 'Deduct'} {inr(amt)}</button>
          </div>
        </>}
      </div>
      {confirm && card && (
        <Confirm title={`${dir === 'credit' ? 'Add' : 'Deduct'} ${inr(amt)} ${dir === 'credit' ? 'to' : 'from'} ${card.name}?`}
          text={`This changes their Shopify store credit to ${inr(after)}.`} yes={dir === 'credit' ? 'Add credit' : 'Deduct'}
          busy={busy} onYes={submit} onNo={() => setConfirm(false)} />
      )}
    </Panel>
  )
}

function CustomerSearch({ picked, onPick }: { picked: Card | null; onPick: (c: Card) => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ q: string; rows: Card[] } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) { setRes(null); return }
    const timer = setTimeout(async () => {
      try { setErr(null); const r = await api<{ customers: Card[] }>(`/api/wallet?view=search&q=${encodeURIComponent(t)}`); setRes({ q: t, rows: r.customers }) }
      catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
    }, 350)
    return () => clearTimeout(timer)
  }, [q])
  return (
    <div className="wl-list">
      <label className="k-search"><span aria-hidden>⌕</span><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Name, email, mobile or Shopify ID" aria-label="Find a Shopify customer" /></label>
      {err && <p className="wl-err">{err}</p>}
      {res && !res.rows.length && <p className="wl-note">No Shopify customer matches “{res.q}”.</p>}
      {res?.rows.map(c => (
        <button key={c.id} type="button" className="wl-line" onClick={() => onPick(c)} style={picked?.id === c.id ? { borderColor: 'var(--k-y-line)' } : undefined}>
          <span style={{ minWidth: 0 }}><span className="wl-who">{c.name}</span><span className="wl-sub" style={{ display: 'block' }}>{[c.contact, plural(c.orders, 'order')].filter(Boolean).join(' · ')}</span></span>
          <span className="wl-amt">{inr(c.balance)}<small>store credit</small></span>
        </button>
      ))}
    </div>
  )
}

function Confirm({ title, text, yes, busy, onYes, onNo }: { title: string; text: string; yes: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="wl-dlg-bg" role="dialog" aria-modal="true" aria-label={title} onClick={e => { if (e.target === e.currentTarget && !busy) onNo() }}>
      <div className="wl-dlg">
        <h2>{title}</h2>
        <p className="wl-note">{text}</p>
        <div className="wl-acts">
          <button type="button" className="k-btn" onClick={onNo} disabled={busy}>Cancel</button>
          <button type="button" className="k-btn k-btn--y" onClick={onYes} disabled={busy}>{busy ? 'Sending…' : yes}</button>
        </div>
      </div>
    </div>
  )
}

// ── Bulk sheet ────────────────────────────────────────────────────────────────────────────────────

interface BatchView { batch: Batch; problems: { row_no: number; raw: Record<string, string>; problem: string; line_id: number | null }[] }

function Bulk() {
  const list = useLoad<{ batches: Batch[] }>('/api/wallet/bulk')
  const [view, setView] = useState<BatchView | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stop = useRef(false)
  const file = useRef<HTMLInputElement>(null)

  async function upload(f: File) {
    setError(null); setBusy(true)
    try { setView(await api<BatchView>('/api/wallet/bulk', { action: 'check', fileName: f.name, csv: await f.text() })); list.load() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  async function run() {
    if (!view) return
    setConfirm(false); setBusy(true); setError(null); stop.current = false
    try {
      let v = view
      do { v = await api<BatchView>('/api/wallet/bulk', { action: 'run', id: v.batch.id, confirm: true }); setView(v) } while (v.batch.status === 'running' && !stop.current)
      list.load()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  async function cancel() {
    if (!view) return
    stop.current = true
    await api('/api/wallet/bulk', { action: 'cancel', id: view.batch.id }).catch(() => {})
    setView(await api<BatchView>(`/api/wallet/bulk?id=${view.batch.id}`)); list.load()
  }
  const sample = `${SHEET_COLUMNS.join(',')}\n9876543210,500,add,Late delivery,#1601204,\nanita@example.com,250,add,Festive goodwill,,${addDays(todayIST(), 90)}\n`

  const b = view?.batch
  const pct = b && b.rows_ready ? Math.round(((b.rows_done + b.rows_failed) / b.rows_ready) * 100) : 0
  return (
    <>
      <Panel title="Bulk sheet" glyph="sheet" sub="CSV, up to 3,000 rows, one sheet runs at a time">
        <div className="wl-list">
          {!b && <>
            <button type="button" className="wl-drop" onClick={() => file.current?.click()} disabled={busy}>
              <b>{busy ? 'Checking the sheet…' : 'Choose a CSV file'}</b>
              <span className="wl-note">Columns: <span className="wl-code">{SHEET_COLUMNS.join(', ')}</span></span>
              <span className="wl-note">type is add or deduct (blank = add) · expires_on YYYY-MM-DD, adds only, blank = never</span>
            </button>
            <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
            <a className="k-btn wl-more" href={`data:text/csv;charset=utf-8,${encodeURIComponent(sample)}`} download="wallet-sheet-sample.csv">Download a sample sheet</a>
          </>}
          {b && <>
            <div className="wl-stats">
              <div className="wl-stat"><span className="wl-lbl">Ready</span><b>{b.rows_ready.toLocaleString('en-IN')}</b><span>of {plural(b.rows_total, 'row')}</span></div>
              <div className="wl-stat"><span className="wl-lbl">To fix</span><b>{b.rows_to_fix.toLocaleString('en-IN')}</b><span>skipped when it runs</span></div>
              <div className="wl-stat"><span className="wl-lbl">Net change</span><b>{inr(b.amount_total)}</b><span>adds minus deducts</span></div>
              <div className="wl-stat"><span className="wl-lbl">{b.code}</span><b style={{ fontSize: 18 }}>{b.status === 'checked' ? 'Checked' : b.status === 'running' ? 'Running' : b.status === 'done' ? 'Done' : b.status === 'cancelled' ? 'Stopped' : 'Failed'}</b><span>{b.file_name}</span></div>
            </div>
            {b.status !== 'checked' && <><div className="wl-bar" aria-label={`${pct}% done`}><span style={{ width: `${pct}%` }} /></div>
              <p className="wl-note">{b.rows_done.toLocaleString('en-IN')} done · {b.rows_failed.toLocaleString('en-IN')} not done{b.status === 'running' && !busy ? ' · press Continue to carry on' : ''}</p></>}
            {error && <p className="wl-err">{error}</p>}
            <div className="wl-acts">
              {b.status === 'checked' && <button type="button" className="k-btn k-btn--y" disabled={!b.rows_ready || busy} onClick={() => setConfirm(true)}>Run {plural(b.rows_ready, 'row')}</button>}
              {b.status === 'running' && !busy && <button type="button" className="k-btn k-btn--y" onClick={run}>Continue</button>}
              {(b.status === 'checked' || b.status === 'running') && <button type="button" className="k-btn" onClick={cancel}>{b.status === 'running' ? 'Stop' : 'Discard'}</button>}
              {!busy && <button type="button" className="k-btn" onClick={() => { setView(null); setError(null) }}>Another sheet</button>}
            </div>
            {view!.problems.length > 0 && (
              <div className="wl-tbl"><table>
                <thead><tr><th>Row</th><th>Customer</th><th>Amount</th><th>What to fix</th></tr></thead>
                <tbody>{view!.problems.map(p => <tr key={p.row_no}><td>{p.row_no}</td><td>{p.raw.phone_or_email}</td><td>{p.raw.amount}</td><td>{p.problem}</td></tr>)}</tbody>
              </table></div>
            )}
          </>}
          {!b && error && <p className="wl-err">{error}</p>}
        </div>
      </Panel>
      {!b && list.data && list.data.batches.length > 0 && (
        <Panel title="Recent sheets" glyph="log">
          <div className="wl-list">
            {list.data.batches.map(x => (
              <button key={x.id} type="button" className="wl-line" onClick={async () => setView(await api<BatchView>(`/api/wallet/bulk?id=${x.id}`))}>
                <span style={{ minWidth: 0 }}><span className="wl-who">{x.code} · {x.file_name}</span><span className="wl-sub" style={{ display: 'block' }}>{when(x.created_at)} · {x.rows_done}/{x.rows_ready} done{x.rows_failed ? ` · ${x.rows_failed} not done` : ''}</span></span>
                <span className="wl-amt">{inr(x.amount_total)}<small>{x.status}</small></span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      {confirm && b && <Confirm title={`Run ${plural(b.rows_ready, 'row')}?`} text={`Changes Shopify store credit by ${inr(b.amount_total)} in total. Rows to fix are skipped. Keep this page open while it runs.`}
        yes="Run the sheet" busy={busy} onYes={run} onNo={() => setConfirm(false)} />}
    </>
  )
}
