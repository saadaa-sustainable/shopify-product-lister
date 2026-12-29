'use client'

import { useEffect, useMemo, useState } from 'react'
import { KIND_LABEL, lineCode, todayIST, addDays } from '@/lib/wallet-rules'
import { amtClass, api, asDate, type Account, type Card, custParam, day, type Dir, type Fact, Facts, Failed, type Go, initials, inr, type Line, type OverviewData, Overlay, type Page, Pill, plural, relDay, Retry, SearchIcon, signed, time, UNCONFIRMED, useLoad, useMaySend, whyLine, ymd } from './shared'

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
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}><span className="k-cap">Last 12 weeks</span><span className="wl-mute">Hover a week</span></div>
      <div className="wl-chart" onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 640 170" preserveAspectRatio="none" width="100%" height="170" role="img" aria-label={`Credit held over the last 12 weeks, from ${inr(pts[0].held)} to ${inr(pts[11].held)}`}>
          <path className="grid" d="M0 160H640M0 85H640M0 10H640" />
          <path className="area" d={`${line}L640 160L0 160Z`} />
          <path className="ln" d={line} />
        </svg>
        {hover != null && <span className="vline" style={{ left: `${xp}%` }} />}
        <span className="pin" style={{ left: `${xp}%`, top: `${yp}%` }} />
        {hover != null && <div className="wl-tip" style={{ left: `${Math.min(Math.max(xp, 14), 86)}%` }}>
          <span className="k-cap">Week of {pts[i].d}</span>
          <span className="num" style={{ fontSize: 18, fontWeight: 600 }}>{inr(pts[i].held)}</span>
          <span style={{ fontSize: 12, color: 'var(--k-ink-3)' }}>given {inr(pts[i].given)} · spent {inr(pts[i].spent)}</span>
        </div>}
        {pts.map((_, k) => <span key={k} className="col" style={{ left: `calc(${(k / 11) * 100}% - 4.2%)`, width: '8.4%' }} onMouseEnter={() => setHover(k)} />)}
      </div>
      <div className="wl-axis"><span>{pts[0].d}</span><span>{pts[11].d}</span></div>
    </div>
  )
}

export function Customers({ go }: { go: Go }) {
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
  const overview = useLoad<OverviewData>('/api/wallet?view=overview')
  const o = overview.data?.figures
  return (
    <>
      {overview.error ? <Failed error={overview.error} retry={overview.load} /> : <div className="wl-stats">
        <div><b>{o ? o.holders.toLocaleString('en-IN') : '…'}</b><span>Customers with credit</span></div>
        <div><b>{o ? inr(o.held) : '…'}</b><span>Held in total</span></div>
        <div><b>{o ? inr(o.expiring_30d) : '…'}</b><span>Expires in the next 30 days{o ? ` · ${plural(o.expiring_customers, 'customer')}` : ''}</span></div>
      </div>}
      <section className="k-panel wl-panel">
        <div className="wl-tools">
          <label className="k-search">
            <SearchIcon />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Name, phone, email or Shopify ID" aria-label="Search customers" />
          </label>
          <div className="wl-chips" role="group" aria-label="Show">
            {([['all', 'All holders'], ['expiring', 'Expiring in 30 days']] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setPage(0) }}>{l}</button>
            ))}
          </div>
        </div>
        <div className="wl-tbl wl-t-cust">
          <div className="wl-th"><span>Customer</span><span>Contact</span><span>Expiring</span><span>Last change</span><span className="r">Balance</span></div>
          {error ? <Failed error={error} retry={searching ? found.load : list.load} />
            : loading ? <p className="wl-empty">{searching ? 'Searching Shopify…' : 'Loading…'}</p>
            : !rows.length ? <p className="wl-empty">{searching ? `No Shopify customer matches “${term}”. Try the phone number or email.` : filter === 'expiring' ? 'Nothing expires in the next 30 days.' : 'No customer holds store credit yet. Search above to find anyone in Shopify.'}</p>
            : rows.map(c => {
              const expiry = c.expiring_30d ? `${inr(c.expiring_30d)} on ${day(c.next_expiry_on ?? null, false)}` : c.balance > 0 && c.next_expiry_on ? day(c.next_expiry_on) : c.balance > 0 && c.expiry_known ? 'Never' : '—'
              const contact = c.contact || custParam(c.id)
              return (
                <button key={c.id} type="button" className="wl-tr" style={stale ? { opacity: .6 } : undefined} onClick={() => go({ customer: c.id })}>
                  <span className="c1"><span className="k-avatar wl-ava wl-d" aria-hidden>{initials(c.name)}</span><b className="wl-ell" title={c.name}>{c.name}</b><small className="wl-p">{contact}</small><small className={`wl-p${c.expiring_30d ? ' bad' : ''}`}>{c.expiring_30d ? `Expiring ${expiry}` : `Expiry ${expiry}`}</small></span>
                  <span className="wl-d wl-mute wl-ell" title={contact}>{contact}</span>
                  <span className={`wl-d ${c.expiring_30d ? 'bad' : 'wl-mute'}`}>{expiry}</span>
                  <span className="wl-d wl-mute">{relDay(c.last_line_at ?? null)}</span>
                  <span className="wl-amt r">{inr(c.balance)}<small className="wl-p">{relDay(c.last_line_at ?? null)}</small></span>
                </button>
              )
            })}
        </div>
        <div className="wl-foot">
          <span>{searching && loading ? '' : searching ? `${plural(rows.length, 'Shopify customer')} match${rows.length === 1 ? 'es' : ''} · balances read live` : list.data ? `Showing ${rows.length.toLocaleString('en-IN')} of ${plural(list.data.total, 'holder')}` : ''}</span>
          <span className="wl-acts">
            {!searching && page > 0 && <button type="button" className="wl-linkbtn" onClick={() => setPage(p => p - 1)}>Previous</button>}
            {!searching && list.data && list.data.total > (page + 1) * list.data.size && <button type="button" className="wl-linkbtn" onClick={() => setPage(p => p + 1)}>Next {list.data.size}</button>}
            <span>{searching ? 'Best match first' : filter === 'expiring' ? 'Soonest expiry first' : 'Sorted by balance'}</span>
          </span>
        </div>
      </section>
    </>
  )
}

export function History({ go }: { go: Go }) {
  const [f, setF] = useState<'all' | 'credit' | 'debit' | 'pending' | 'failed'>('all')
  const [days, setDays] = useState<30 | 0>(30)
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(0) }, 300); return () => clearTimeout(t) }, [q])
  const url = `/api/wallet?view=lines${f === 'all' ? '' : f === 'pending' || f === 'failed' ? `&status=${f}` : `&direction=${f}`}${days ? `&days=${days}` : ''}${term ? `&q=${encodeURIComponent(term)}` : ''}&page=${page}`
  const { data, error, load } = useLoad<Page<Line>>(url)
  const waiting = useLoad<Page<Line>>('/api/wallet?view=lines&status=pending')
  const overview = useLoad<OverviewData>('/api/wallet?view=overview')
  const o = overview.data?.figures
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
      {overview.error ? <Failed error={overview.error} retry={overview.load} /> : <div className="wl-stats">
        <div><b>{o ? inr(o.given_28d) : '…'}</b><span>Given, last 4 weeks</span></div>
        <div><b>{o ? inr(o.spent_28d) : '…'}</b><span>Spent at checkout, last 4 weeks</span></div>
        <div><b>{o ? inr(o.taken_28d) : '…'}</b><span>Taken back as corrections</span></div>
        <div><b className={o?.not_synced ? 'bad' : ''}>{o ? o.not_synced.toLocaleString('en-IN') : '…'}</b><span>{!o ? 'Lines not in Shopify' : o.not_synced ? `${o.not_synced === 1 ? 'Line' : 'Lines'} not in Shopify yet` : 'Ledger and Shopify agree'}</span></div>
      </div>}
      {waiting.data?.rows[0] && <Retry line={waiting.data.rows[0]} go={go} onDone={() => { waiting.load(); load(); overview.load() }} />}
      <section className="k-panel wl-panel">
        <div className="wl-ph"><h2>Every credit</h2>{data && <small>{plural(data.total, 'line')}</small>}<button type="button" className="k-btn" onClick={csv} disabled={!data?.rows.length}>Download CSV</button></div>
        <div className="wl-tools">
          <label className="k-search">
            <SearchIcon />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Customer, order, reason or sheet" aria-label="Search lines" />
          </label>
          <div className="wl-chips" role="group" aria-label="Show">
            {([['all', 'All'], ['credit', 'Added'], ['debit', 'Taken'], ['pending', 'Not confirmed'], ['failed', 'Refused']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => { setF(k); setPage(0) }}>{l}</button>)}
            <button type="button" aria-pressed={days === 30} onClick={() => { setDays(d => (d ? 0 : 30)); setPage(0) }}>{days ? 'Last 30 days' : 'All time'}</button>
          </div>
        </div>
        {error ? <Failed error={error} retry={load} />
          : !data ? <p className="wl-empty">Loading…</p>
          : !groups.length ? <p className="wl-empty">{term ? `No line matches “${term}”.` : days ? 'No lines in the last 30 days.' : 'No lines yet.'}</p>
          : <div className="wl-tbl wl-t-hist">
            <div className="wl-th"><span>Customer</span><span>Type and reason</span><span>Order</span><span>By</span><span>Time</span><span className="r">Amount</span><span className="r">Balance after</span><span /></div>
            {groups.map(g => (
              <div key={g.d}>
                <div className="wl-day"><span className="k-cap">{label(g.d)}</span><span className="num">net {g.net >= 0 ? '+' : '−'}{inr(Math.abs(g.net))}</span></div>
                {g.rows.map(l => {
                  const st = l.status === 'synced' ? 'In Shopify' : l.status === 'pending' ? 'Not confirmed yet' : 'Refused by Shopify'
                  const by = l.source === 'shopify' ? 'Shopify' : l.actor ?? '—'
                  const why = [l.reason, l.expires_on && `expires ${day(l.expires_on, false)}`].filter(Boolean).join(' · ')
                  return (
                    <button key={l.id} type="button" className="wl-tr" onClick={() => go({ line: l.id })}>
                      <span className="c1"><b className="wl-ell" title={l.customer_name}>{l.customer_name}</b><Pill status={l.status} /><small className="wl-p">{[time(l.created_at), KIND_LABEL[l.kind], whyLine(l), l.reason && l.order_ref].filter(Boolean).join(' · ')}</small></span>
                      <span className="wl-d wl-two" title={whyLine(l, true)}><span className="wl-ell">{KIND_LABEL[l.kind]}</span><small className="wl-ell wl-mute">{why}</small></span>
                      <span className="wl-d mono">{l.order_ref || '—'}</span>
                      <span className="wl-d wl-ell" title={by}>{by}</span>
                      <span className="wl-d wl-mute">{time(l.created_at)}</span>
                      <span className={`wl-amt r ${amtClass(l)}`}>{signed(l)}<small className="wl-p">{l.balance_after != null ? `Balance ${inr(l.balance_after)}` : ''}</small></span>
                      <span className="wl-d r num">{l.balance_after != null ? inr(l.balance_after) : '—'}</span>
                      <span className="wl-d"><span title={st} aria-label={st} className={`wl-st${l.status === 'synced' ? '' : ' bad'}`} /></span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>}
        {data && (page > 0 || data.total > (page + 1) * data.size) && (
          <div className="wl-foot">
            <span>Page {page + 1}</span>
            <span className="wl-acts">
              {page > 0 && <button type="button" className="wl-linkbtn" onClick={() => setPage(p => p - 1)}>Newer</button>}
              {data.total > (page + 1) * data.size && <button type="button" className="wl-linkbtn" onClick={() => setPage(p => p + 1)}>Older</button>}
            </span>
          </div>
        )}
      </section>
      {o && <section className="k-panel wl-panel"><HeldChart held={o.held} weeks={o.weeks ?? []} /></section>}
    </>
  )
}

const SOURCE = { lister: 'Add or deduct · Lister', bulk: 'Bulk credit sheet', shopify: 'Shopify' } as const

/** One line, over the page it was opened from. */
export function LineDrawer({ id, go, onClose, onCorrect }: { id: number; go: Go; onClose: () => void; onCorrect: (gid: string, d: Dir) => void }) {
  const { data, error, load } = useLoad<{ line: Line }>(`/api/wallet?view=line&id=${id}`)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const maySend = useMaySend()
  async function resend() {
    setBusy(true); setMsg(null)
    try { await api('/api/wallet', { action: 'resend', id }); await load() } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const l = data?.line, add = l?.direction === 'credit'
  const by = !l ? '' : l.source === 'shopify' ? 'from Shopify' : `${add ? 'added' : 'taken'} by ${l.actor ?? (l.source === 'bulk' ? 'a sheet' : 'Lister')}`
  const facts: Fact[] = !l ? [] : [
    ['Type', KIND_LABEL[l.kind]], ['Reason', l.reason || '—'], ['Order', l.order_ref || '—'],
    ...(add ? [['Expires', l.expires_on ? day(l.expires_on) : 'Never'] as Fact] : []),
    ...(l.team_note ? [['Team note', l.team_note] as Fact] : []),
    ...(l.balance_after != null ? [['Balance before', inr(l.balance_before ?? 0)], ['This line', <span key="s" className={amtClass(l)}>{signed(l)}</span>], ['Balance after', inr(l.balance_after)]] as Fact[] : []),
    ['Source', SOURCE[l.source]],
    ...(l.shopify_txn_gid ? [['Shopify', <span key="g" className="mono">{l.shopify_txn_gid}</span>] as Fact] : []),
    ['Line ID', <span key="k" className="mono">{lineCode(l.id)} · key {l.idempotency_key}</span>],
  ]
  return (
    <Overlay>
      <div className="wl-scrim" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
        <section role="dialog" aria-modal="true" aria-label="Ledger line" className="wl-drawer">
          <div className="wl-drawer-h">
            <div className="wl-who">
              {l && <span className={`wl-pill ${l.status === 'synced' ? 'green' : l.status === 'pending' ? 'amber' : 'rust'}`}>{l.status === 'synced' ? 'In Shopify' : l.status === 'pending' ? 'Not confirmed' : 'Refused by Shopify'}</span>}
              <h2>{l ? `${inr(l.amount)} ${add ? 'added to' : 'taken from'} ${l.customer_name}` : lineCode(id)}</h2>
              {l && <span>{by}</span>}
            </div>
            <button type="button" className="k-btn" autoFocus onClick={onClose}>Close</button>
          </div>
          {error ? <Failed error={error} retry={load} /> : !l ? <div className="wl-skel s" /> : <>
            {l.status !== 'synced' && <div className="wl-note"><span>{l.status === 'failed' ? `Shopify refused it${l.error ? `: ${l.error}` : ''}` : UNCONFIRMED}</span></div>}
            <Facts rows={facts} />
            <div>
              <span className="k-cap">What happened</span>
              <ol className="wl-tl">
                <li>Saved in the Lister<small>{day(l.created_at)}, {time(l.created_at)}</small></li>
                {l.status === 'synced' ? <li>In Shopify<small>{day(l.synced_at ?? l.created_at)}, {time(l.synced_at ?? l.created_at)}</small></li>
                  : <li className="todo">{l.status === 'pending' ? 'Waiting for Shopify to confirm' : 'Refused by Shopify, no money moved'}</li>}
              </ol>
            </div>
            <button type="button" className="wl-row2 boxed" onClick={() => go({ customer: l.customer_gid })}>
              <span className="k-avatar wl-ava l" aria-hidden>{initials(l.customer_name)}</span>
              <span className="wl-who"><b>{l.customer_name}</b>{l.customer_contact && <span>{l.customer_contact}</span>}</span>
              <span className="wl-mute">Open</span>
            </button>
            <div className="wl-acts">
              {maySend(l) && <button type="button" className="k-btn k-btn--k" onClick={resend} disabled={busy}>{busy ? 'Checking Shopify…' : 'Send again'}</button>}
              <button type="button" className="k-btn" onClick={() => onCorrect(l.customer_gid, add ? 'debit' : 'credit')}>Add a correction</button>
            </div>
            {msg && <span className="bad">{msg}</span>}
            <span className="wl-mute">Lines are never edited. To undo this one, add a correction line.</span>
          </>}
        </section>
      </div>
    </Overlay>
  )
}
