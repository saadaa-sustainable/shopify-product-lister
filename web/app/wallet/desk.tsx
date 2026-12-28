'use client'

import { useEffect, useRef, useState } from 'react'
import { isWalletManager, KIND_LABEL, todayIST } from '@/lib/wallet-rules'
import { dayFigures } from '@/lib/wallet-view'
import { useWalletMe } from './me'
import { amtClass, api, type Card, custId, day, Failed, type Go, initials, inr, type Line, mailOf, type OverviewData, type Page, phoneOf, Pill, plural, relDay, Retry, SearchIcon, signed, time, useLoad, whyLine } from './shared'

/** Give credit: find the customer first; under it what still needs someone, and the day. */
export default function Desk({ go }: { go: Go }) {
  const me = useWalletMe()
  const team = isWalletManager(me.role)
  const overview = useLoad<OverviewData>('/api/wallet?view=overview')
  const today = useLoad<Page<Line>>('/api/wallet?view=lines&days=1')
  const waiting = useLoad<Page<Line>>('/api/wallet?view=lines&status=pending')
  const [searching, setSearching] = useState(false)
  const reload = () => { overview.load(); today.load(); waiting.load() }
  const pending = waiting.data?.rows ?? []
  const figs = today.data && dayFigures(today.data.rows, today.data.total, todayIST(), team ? undefined : me.email)
  const names = new Map((today.data?.rows ?? []).map(l => [l.customer_gid, l.customer_name]))
  const f = overview.data?.figures

  return (
    <>
      <div className={`wl-top${searching ? ' wide' : ''}`}>
        <section className="k-hero k-hero--solo wl-find">
          <Search go={go} onSearching={setSearching} />
          {!searching && figs && figs.customers.length > 0 && <div className="wl-recent"><span>Today:</span>
            {figs.customers.slice(0, 4).map(gid => <button key={gid} type="button" onClick={() => go({ customer: gid })}><span className="k-avatar wl-ava" aria-hidden>{initials(names.get(gid) ?? '')}</span><span className="wl-ell">{names.get(gid)}</span></button>)}
          </div>}
        </section>
        {!searching && <section className="k-panel wl-panel wl-dayp">
          <div className="wl-ph"><h2>{team ? 'Team today' : 'Your day'}</h2><small>{day(new Date().toISOString(), false)}</small></div>
          {today.error ? <Failed error={today.error} retry={today.load} /> : <div className="wl-quad">
            <div><b>{figs ? inr(figs.given) : '…'}</b><span>Given{figs ? ` · ${plural(figs.credits, 'credit')}` : ''}</span></div>
            <div><b>{figs ? inr(figs.taken) : '…'}</b><span>Taken back</span></div>
            <div><b className={waiting.data?.total ? 'bad' : ''}>{waiting.data ? waiting.data.total.toLocaleString('en-IN') : '…'}</b><span>Not confirmed</span></div>
            <div><b>{f ? inr(f.held) : '…'}</b><span>{f ? `Held by ${plural(f.holders, 'customer')}` : 'Held by customers'}</span></div>
          </div>}
          {figs?.more && <span className="wl-mute">Given and taken back count the latest {today.data!.rows.length} lines only.</span>}
        </section>}
      </div>

      {waiting.error && <Failed error={waiting.error} retry={waiting.load} />}
      {pending.length > 0 && <section className="k-panel wl-panel">
        <div className="wl-ph"><h2>Needs a retry</h2>{waiting.data!.total > 5 && <button type="button" className="wl-linkbtn" onClick={() => go({ tab: 'ledger' })}>All in history</button>}</div>
        <div className="wl-stack s">{pending.slice(0, 5).map(l => <Retry key={l.id} line={l} go={go} onDone={reload} />)}</div>
      </section>}

      <section className="k-panel wl-panel">
        <div className="wl-ph"><h2>Latest lines</h2><button type="button" className="wl-linkbtn" onClick={() => go({ tab: 'ledger' })}>All history</button></div>
        {overview.error ? <Failed error={overview.error} retry={overview.load} /> : !overview.data ? <div className="wl-skel s" /> : !overview.data.recent.length ? <p className="wl-empty">No store credit moves yet. Find a customer above to give the first credit.</p>
          : overview.data.recent.map(l => (
            <button key={l.id} type="button" className="wl-row2" onClick={() => go({ line: l.id })}>
              <span className="wl-who"><b>{l.customer_name} <Pill status={l.status} /></b><span className="wl-ell" title={whyLine(l, true)}>{whyLine(l, true) || KIND_LABEL[l.kind]}</span></span>
              <span className={`wl-amt ${amtClass(l)}`}>{signed(l)}<small>{relDay(l.created_at) === 'Today' ? time(l.created_at) : relDay(l.created_at)}</small></span>
            </button>
          ))}
      </section>
    </>
  )
}

function Search({ go, onSearching }: { go: Go; onSearching: (v: boolean) => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ q: string; rows: Card[] } | null>(null)
  const [hi, setHi] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tries, setTries] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (window.matchMedia('(pointer: fine)').matches) input.current?.focus() }, [])
  useEffect(() => { onSearching(q.trim().length >= 2) }, [q, onSearching])
  useEffect(() => {
    const t = q.trim()
    setErr(null)
    if (t.length < 2) { setRes(null); setBusy(false); return }
    let live = true
    const timer = setTimeout(async () => {
      setBusy(true)
      try { const r = await api<{ customers: Card[] }>(`/api/wallet?view=search&q=${encodeURIComponent(t)}`); if (live) { setRes({ q: t, rows: r.customers }); setHi(0) } }
      catch (e) { if (live) setErr(e instanceof Error ? e.message : String(e)) } finally { if (live) setBusy(false) }
    }, 300)
    return () => { live = false; clearTimeout(timer) }
  }, [q, tries])
  const rows = res?.rows ?? []
  const pick = (c: Card) => go({ customer: c.id })
  function key(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); setHi(h => (h + 1) % rows.length) }
    else if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); setHi(h => (h - 1 + rows.length) % rows.length) }
    else if (e.key === 'Enter' && res?.q === q.trim() && rows[hi]) { e.preventDefault(); pick(rows[hi]) }
    else if (e.key === 'Escape') { setQ(''); setRes(null) }
  }
  const digits = q.replace(/\D/g, '')
  return (
    <>
      <label className="wl-find-l" htmlFor="wl-cust">Who is the credit for?</label>
      <div className="k-search wl-q">
        <SearchIcon />
        <input id="wl-cust" ref={input} value={q} onChange={e => setQ(e.target.value)} onKeyDown={key} autoComplete="off" placeholder="Phone, email, name or customer ID"
          role="combobox" aria-expanded={rows.length > 0} aria-controls="wl-cust-list" />
        {q && <button type="button" className="k-icon-btn" aria-label="Clear search" onClick={() => { setQ(''); setRes(null); input.current?.focus() }}>✕</button>}
      </div>
      {busy && <span className="wl-mute" role="status">Searching Shopify…</span>}
      {err && <div className="wl-note bad" role="alert"><span>{err}</span><button type="button" className="k-btn" onClick={() => setTries(n => n + 1)}>Try again</button></div>}
      {res && !err && (rows.length ? <>
        {rows.length > 1 && digits.length >= 10 && <div className="wl-note" role="status"><span><b>{rows.length} customers match this number.</b> Check the name and email before you pick.</span></div>}
        <div className="wl-hits" id="wl-cust-list" role="listbox">
          {rows.map((c, i) => (
            <button key={c.id} type="button" role="option" aria-selected={i === hi} className={`wl-hit${i === hi ? ' on' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => pick(c)}>
              <span className="k-avatar wl-ava l wl-d" aria-hidden>{initials(c.name)}</span>
              <span className="wl-who"><b>{c.name}</b><span>{[mailOf(c), phoneOf(c)].filter(Boolean).join(' · ')}</span><span>{plural(c.orders, 'order')} · {custId(c.id)}</span></span>
              <span className="wl-amt">{inr(c.balance)}<small>store credit</small></span>
            </button>
          ))}
        </div>
      </> : <div className="wl-note" role="status"><span><b>No Shopify customer matches “{res.q}”.</b> Try the mobile number or email.</span></div>)}
    </>
  )
}
