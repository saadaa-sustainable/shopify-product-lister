'use client'

import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { Mail, Phone } from 'lucide-react'
import { addDays, adjustRequest, CREDIT_KINDS, DEBIT_KINDS, KIND_LABEL, limitError, lineCode, NEEDS_ORDER, normOrder, ORDER_RE, parseAmount, todayIST, type ListerKind } from '@/lib/wallet-rules'
import { alreadyGiven, customerMessage } from '@/lib/wallet-view'
import { useWalletMe } from './me'
import { type Account, amtClass, api, type Card, Confirm, custParam, day, type Dir, type Fact, Facts, Failed, first, type Go, initials, inr, inr2, type Line, mailOf, type Page, phoneOf, Pill, plural, Retry, signed, time, UNCONFIRMED, useCreep, useLoad, whyLine } from './shared'

export type Sent = { sig: string; key: string; expiresOn: string | null }
type CustomerData = { account: Account | null; customer: Card; lines: Page<Line> }

export default function CustomerView({ id, dir, sent, go }: { id: string; dir?: Dir; sent: MutableRefObject<Sent | null>; go: Go }) {
  const url = `/api/wallet?view=customer&id=${encodeURIComponent(id)}`
  const { data, error, load } = useLoad<CustomerData>(`${url}&page=0`)
  const [page, setPage] = useState(0)
  const older = useLoad<CustomerData>(page ? `${url}&page=${page}` : null)
  const [f, setF] = useState<'all' | 'credit' | 'debit'>('all')
  const synced = useRef(false)
  // Opening a passbook rereads Shopify once when the wallet copy is older than 10 minutes (spends at checkout, expiries).
  useEffect(() => {
    if (!data || synced.current) return
    synced.current = true
    const at = data.account?.synced_at ? Date.parse(data.account.synced_at) : 0
    if (Date.now() - at > 10 * 60_000) api('/api/wallet', { action: 'sync', customerId: id }).then(load).catch(() => {})
  }, [data, id, load])
  // A reload that fails must not take the slip (and its half-sent request) off the screen.
  if (!data) return error ? <Failed error={error} retry={load} /> : <div className="wl-skel" />
  const { customer: c, account: a } = data
  const lines = page ? older.data?.lines : data.lines
  const rows = (lines?.rows ?? []).filter(l => f === 'all' || l.direction === f)
  const waiting = data.lines.rows.filter(l => l.status === 'pending')

  return (
    <>
      {error && <Failed error={error} retry={load} />}
      <section className="wl-cust">
        <div className="wl-cust-id">
          <span className="k-avatar wl-ava xl" aria-hidden>{initials(c.name)}</span>
          <div className="wl-who">
            <h2 title={c.name}>{c.name}</h2>
            <div className="wl-contact">
              {mailOf(c) && <span><Mail size={15} aria-hidden />{mailOf(c)}</span>}
              {phoneOf(c) && <span><Phone size={15} aria-hidden />{phoneOf(c)}</span>}
              <span>{plural(c.orders, 'order')}</span>
              <span className="mono">Shopify {custParam(c.id)}</span>
            </div>
          </div>
        </div>
        <div className="wl-bal">
          <b>{inr(c.balance)}</b>
          <small>{a && Math.abs(a.balance - c.balance) < 0.5 ? 'Spendable at checkout · same in Shopify' : 'Spendable at checkout · read from Shopify'}</small>
          {a?.expiring_30d ? <small className="bad">{inr(a.expiring_30d)} expires on {day(a.next_expiry_on)}</small> : a?.next_expiry_on ? <small>Next expiry {day(a.next_expiry_on)}</small> : null}
        </div>
        <button type="button" className="k-btn" onClick={() => go({})}>Change customer</button>
      </section>

      {waiting.map(l => <Retry key={l.id} line={l} go={go} onDone={load} />)}

      <Slip card={c} recent={data.lines.rows} initialDir={dir ?? 'credit'} sent={sent} go={go} onMoved={load} />

      <section className="k-panel wl-panel">
        <div className="wl-ph">
          <h2>Passbook</h2>
          <div className="wl-chips" role="group" aria-label="Filter lines">
            {([['all', 'All'], ['credit', 'Added'], ['debit', 'Taken']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}
          </div>
        </div>
        <BalanceChart lines={data.lines.rows} balance={c.balance} />
        {page > 0 && older.error ? <Failed error={older.error} retry={older.load} /> : !lines ? <div className="wl-skel s" /> : rows.length ? (
          <div className="wl-tbl wl-t-pass">
            <div className="wl-th"><span>Date</span><span>Type and reason</span><span>Order</span><span>By</span><span className="r">Amount</span><span className="r">Balance after</span></div>
            {rows.map(l => {
              const why = [l.reason, l.expires_on && `expires ${day(l.expires_on, false)}`].filter(Boolean).join(' · ')
              const by = l.source === 'shopify' ? 'Shopify' : l.actor ?? '—'
              return (
                <button key={l.id} type="button" className="wl-tr" onClick={() => go({ line: l.id })}>
                  <span className="wl-d wl-mute">{day(l.created_at, false)}</span>
                  <span className="c1" title={whyLine(l, true)}><b>{KIND_LABEL[l.kind]}</b><Pill status={l.status} /><span className="wl-d wl-ell wl-mute">{why}</span><small className="wl-p">{[day(l.created_at, false), whyLine(l), l.reason && l.order_ref].filter(Boolean).join(' · ')}</small></span>
                  <span className="wl-d mono">{l.order_ref || '—'}</span>
                  <span className="wl-d wl-ell" title={by}>{by}</span>
                  <span className={`wl-amt r ${amtClass(l)}`}>{signed(l)}<small className="wl-p">{l.balance_after != null ? `Balance ${inr(l.balance_after)}` : ''}</small></span>
                  <span className="wl-d r num">{l.balance_after != null ? inr(l.balance_after) : '—'}</span>
                </button>
              )
            })}
          </div>
        ) : <p className="wl-empty">{lines.total ? 'No lines here.' : 'No store credit moves for this customer yet.'}</p>}
        <div className="wl-foot">
          <span>Lines are never edited. A mistake gets a correction line, so the passbook always adds up.</span>
          <span className="wl-acts">
            {page > 0 && <button type="button" className="wl-linkbtn" onClick={() => setPage(p => p - 1)}>Newer</button>}
            {!!lines && lines.total > (page + 1) * lines.size && <button type="button" className="wl-linkbtn" onClick={() => setPage(p => p + 1)}>Older</button>}
          </span>
        </div>
      </section>
    </>
  )
}

type ExpiryPick = 'never' | '30' | '90' | '180' | 'date'
const EXPIRY_CHIPS: [ExpiryPick, string][] = [['never', 'Never'], ['30', '30 days'], ['90', '90 days'], ['180', '180 days'], ['date', 'Pick a date']]
const defaultPick = (k: ListerKind): ExpiryPick => { const d = CREDIT_KINDS.find(x => x.id === k)?.expiryDays; return d ? (String(d) as ExpiryPick) : 'never' }
const firstKind = (d: Dir): ListerKind => (d === 'credit' ? 'goodwill' : 'correction')
const QUICK = [100, 200, 300, 500]
// Each chip only fills the reason box; the box stays free text.
const REASONS: Record<Dir, string[]> = { credit: ['Late delivery', 'Wrong item', 'Damaged item', 'Size issue'], debit: ['Given by mistake', 'Wrong amount'] }

type Done = { id: number; after: number; at: string; synced: boolean; repeated: boolean; refused: string | null }

/** The credit slip: fill → review → confirm popup → result. */
function Slip({ card, recent, initialDir, sent, go, onMoved }: { card: Card; recent: Line[]; initialDir: Dir; sent: MutableRefObject<Sent | null>; go: Go; onMoved: () => void }) {
  const [step, setStep] = useState<'edit' | 'review'>('edit')
  const [dir, setDir] = useState<Dir>(initialDir)
  const [kind, setKind] = useState<ListerKind>(firstKind(initialDir))
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [order, setOrder] = useState('')
  const [note, setNote] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  const [exp, setExp] = useState<ExpiryPick>(defaultPick(firstKind(initialDir)))
  const [expDate, setExpDate] = useState('')
  const [ticked, setTicked] = useState('') // which earlier line was looked at and accepted
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [landed, setLanded] = useState<number | null>(null) // new balance while the bar shows 100%
  const [copied, setCopied] = useState(false)
  const expect = useRef(1500) // last real round trip, so the bar's pace follows Shopify
  const creep = useCreep(busy && landed === null, expect.current)
  const { role } = useWalletMe()

  const add = dir === 'credit'
  const kinds = add ? CREDIT_KINDS : DEBIT_KINDS
  const amt = parseAmount(amount) ?? 0
  const expiresOn = !add || exp === 'never' ? null : exp === 'date' ? expDate || null : addDays(todayIST(), Number(exp))
  const needsOrder = NEEDS_ORDER.has(kind)
  const bal = card.balance
  const after = Math.max(0, add ? bal + amt : bal - amt)
  const invalid = amount && parseAmount(amount) === null ? 'Amount must look like 500 or 500.50' : !(amt > 0) ? 'Type an amount above ₹0' : limitError(role, amt) ? limitError(role, amt)!
    : !add && amt > bal ? `${first(card.name)} has ${inr(bal)}. Deduct up to that.`
    : reason.trim().length < 3 ? 'Add a reason' : needsOrder && !order.trim() ? `${KIND_LABEL[kind]} needs the order number`
    : order.trim() && !ORDER_RE.test(order.trim()) ? 'Order should look like #1601204'
    : add && exp === 'date' && (!expDate || expDate <= todayIST()) ? 'Pick an expiry after today' : ''
  const orderRef = ORDER_RE.test(order.trim()) ? normOrder(order) : null
  const before = add && (orderRef || !order.trim()) ? alreadyGiven(recent, orderRef, todayIST()) : null
  const why = invalid || (before && ticked !== String(before.id) ? 'Tick the box above to go on' : '')
  const expTxt = !expiresOn ? 'Never expires' : `Expires ${day(expiresOn)}`
  const expHint = kind === 'refund' ? 'Refund credit is the customer’s own money, so it never expires by default.'
    : exp === 'never' ? 'Stays until it is spent.' : 'Shopify removes what is left on that date and the ledger gets an “Expired” line.'
  const verb = add ? 'Give' : 'Take back'

  function reset(d: Dir) {
    const k = firstKind(d)
    sent.current = null
    setDir(d); setKind(k); setExp(defaultPick(k)); setAmount(''); setReason(''); setOrder(''); setNote(''); setNoteOpen(false); setExpDate(''); setTicked(''); setError(null); setDone(null); setCopied(false); setStep('edit')
  }
  function setMode(d: Dir) {
    const k = firstKind(d)
    setDir(d); setKind(k); setExp(defaultPick(k)); setStep('edit')
  }

  async function submit() {
    setBusy(true); setError(null); setLanded(null)
    const t0 = performance.now()
    try {
      sent.current = adjustRequest(sent.current, { customerId: card.id, direction: dir, kind, amount: amt, reason, orderRef: order, exp, expDate }, todayIST(), () => `adj:${crypto.randomUUID()}`)
      const r = await api<{ repeated?: boolean; line: { id: number; status: string; error: string | null; balance_after: number | null; synced_at: string | null; created_at: string } }>('/api/wallet', {
        action: 'adjust', customerId: card.id, key: sent.current.key, direction: dir, kind, amount: amt, reason, orderRef: order || null, teamNote: note || null, expiresOn: sent.current.expiresOn, confirm: true,
      })
      expect.current = Math.min(6000, Math.max(600, performance.now() - t0))
      const result = { id: r.line.id, after: r.line.balance_after ?? after, at: r.line.synced_at ?? r.line.created_at, repeated: !!r.repeated }
      if (r.line.status === 'failed') { setConfirm(false); sent.current = null; setDone({ ...result, synced: false, refused: r.line.error ?? '' }); onMoved(); return }
      const synced = r.line.status === 'synced'
      if (synced) {
        setLanded(result.after)
        await new Promise(res => setTimeout(res, 650)) // let 100% and the new balance register before the done screen
        sent.current = null // answered: the next entry is a new one
      }
      setConfirm(false)
      setDone({ ...result, synced, refused: null }); onMoved()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setConfirm(false) } finally { setBusy(false); setLanded(null) }
  }

  const facts: Fact[] = [
    ['Customer', `${card.name}${card.contact ? ` · ${card.contact}` : ''}`], [add ? 'Gives' : 'Takes back', <span key="a" className={add ? 'add' : ''}>{add ? '+' : '−'}{inr(amt)} · {KIND_LABEL[kind]}</span>],
    ...(add ? [['Expires', expTxt] as Fact] : []), ['Reason', reason], ['Order', order.trim() ? normOrder(order) : '—'], ...(note ? [['Team note', note] as Fact] : []),
  ]

  if (done) {
    const state = done.refused !== null ? 'refused' : done.synced ? 'ok' : 'wait'
    const message = customerMessage({ name: card.name, amount: amt, order: orderRef, balance: done.after, expires: expiresOn ? day(expiresOn) : null })
    return (
      <section className="wl-slip wl-pop" role="status">
        <div className="wl-res">
          <div className="wl-res-a">
            {done.repeated && <span className="wl-mute">This was already recorded. Nothing new was sent.</span>}
            <span className={`wl-stamp ${state}`}>{state === 'ok' ? 'In Shopify' : state === 'wait' ? 'Not confirmed' : add ? 'Not given' : 'Not taken'}{state === 'ok' && <small>{day(done.at)}, {time(done.at)}</small>}</span>
            <h2 className="wl-verdict">{state === 'ok' ? `${first(card.name)} has ${inr(done.after)}` : state === 'wait' ? `${inr(amt)} for ${card.name}` : 'No money moved'}</h2>
            {state !== 'ok' && <p className="wl-sub">{state === 'wait' ? UNCONFIRMED : `Shopify refused it: ${done.refused}`}</p>}
            <div className="wl-acts">
              <button type="button" className="k-btn k-btn--y" onClick={() => { sent.current = null; go({}) }}>Next customer</button>
              {state === 'refused' ? <button type="button" className="k-btn" onClick={() => { setDone(null); setStep('edit') }}>Try again</button>
                : state === 'ok' && <button type="button" className="k-btn" onClick={() => reset('credit')}>Another for {first(card.name)}</button>}
              <button type="button" className="k-btn" onClick={() => go({ line: done.id })}>Open the line</button>
              {state === 'ok' && add && <button type="button" className="k-btn" title={message} onClick={() => navigator.clipboard.writeText(message).then(() => setCopied(true), () => setError('Could not copy. Select the text and copy it.'))}>{copied ? 'Copied' : 'Copy customer message'}</button>}
            </div>
            {error && <span className="bad">{error} <span className="wl-mute">{message}</span></span>}
          </div>
          <div className="wl-res-b"><Facts rows={[[state === 'ok' ? (add ? 'Given' : 'Taken back') : 'Amount', `${inr(amt)} · ${KIND_LABEL[kind]}`], ['Reason', reason], ...(orderRef ? [['Order', orderRef] as Fact] : []), ['Ledger line', lineCode(done.id)]]} /></div>
        </div>
      </section>
    )
  }

  const title = amt > 0 ? `${verb} ${inr(amt)} ${add ? 'to' : 'from'} ${card.name}` : add ? 'Nothing to give yet' : 'Nothing to take back yet'
  return (
    <>
      <section className="wl-slip" aria-label="Credit slip">
        <span className="k-cap">{step === 'edit' ? 'Credit slip' : 'Check before it goes to Shopify'}</span>
        {step === 'edit' ? (
          <div className="wl-cols2">
            <div className="wl-col">
              <div className="wl-rf"><span className="wl-lbl">What for</span>
                <div className="wl-seg2" role="radiogroup" aria-label="Give or take back">
                  <button type="button" role="radio" aria-checked={add} onClick={() => setMode('credit')}>Give credit</button>
                  <button type="button" role="radio" aria-checked={!add} disabled={bal <= 0 && add} title={bal <= 0 ? 'No balance to deduct' : undefined} onClick={() => setMode('debit')}>Take back</button>
                </div>
              </div>
              <div className="wl-rf" role="group" aria-label="Type"><span className="wl-lbl">Type</span>
                <div className="wl-chips">{kinds.map(k => <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); if (add) setExp(defaultPick(k.id)) }}>{k.label}</button>)}</div>
              </div>
              <label className="wl-rf"><span className="wl-lbl">{needsOrder ? `Order number · needed for ${KIND_LABEL[kind].toLowerCase()}` : 'Order number · optional'}</span>
                <input className="wl-in mono" value={order} onChange={e => setOrder(e.target.value)} placeholder="#1601204" /></label>
              <div className="wl-rf">
                {noteOpen || note ? <label className="wl-field"><span className="wl-lbl">Team note · optional, staff only (Lister + Shopify customer page)</span><input className="wl-in" autoFocus value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Anything the team should know" /></label>
                  : <button type="button" className="wl-linkbtn" onClick={() => setNoteOpen(true)}>Add a team note</button>}
              </div>
            </div>
            <div className="wl-col">
              <div className="wl-rf"><label className="wl-lbl" htmlFor="wl-amt">Amount</label>
                <div className="wl-amtrow">
                  <span className="wl-amtbox"><span>₹</span><input id="wl-amt" inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" /></span>
                  <div className="wl-chips">{add ? QUICK.map(v => <button key={v} type="button" aria-pressed={amt === v} onClick={() => setAmount(String(v))}>{inr(v)}</button>)
                    : bal > 0 && <button type="button" aria-pressed={amt === bal} onClick={() => setAmount(String(bal))}>All {inr(bal)}</button>}</div>
                </div>
              </div>
              <div className="wl-rf"><label className="wl-lbl" htmlFor="wl-why">Reason · shown on the passbook</label>
                <input id="wl-why" className="wl-in" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="Late delivery on #1601204" />
                <div className="wl-chips">{REASONS[dir].map(r => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div>
              </div>
              <div className="wl-rf" role="group" aria-label="Expiry"><span className="wl-lbl">Expires</span>
                {add ? <>
                  <div className="wl-chips">{EXPIRY_CHIPS.map(([k, l]) => <button key={k} type="button" aria-pressed={exp === k} onClick={() => setExp(k)}>{l}</button>)}</div>
                  {exp === 'date' && <input className="wl-in mono" type="date" aria-label="Expiry date" min={addDays(todayIST(), 1)} value={expDate} onChange={e => setExpDate(e.target.value)} style={{ maxWidth: 220 }} />}
                  <span className="wl-mute">{expiresOn ? `${day(expiresOn)}. ` : ''}{expHint}</span>
                </> : <span className="wl-mute">Each credit keeps its own expiry date in Shopify.</span>}
              </div>
            </div>
          </div>
        ) : <Facts rows={facts} />}
        {before && <div className="wl-note" role="alert">
          <span><b>{inr(before.amount)} was already given {orderRef ? `for order ${orderRef}` : 'today'}</b> ({lineCode(before.id)}, {day(before.created_at, false)}{before.actor ? `, ${before.actor}` : ''}{before.status === 'pending' ? ', not confirmed' : ''}).</span>
          <label className="wl-check"><input type="checkbox" checked={ticked === String(before.id)} onChange={e => setTicked(e.target.checked ? String(before.id) : '')} /> I checked. This is a separate credit.</label>
        </div>}
        {error && <div className="wl-note bad" role="alert"><span>{error}</span></div>}
        <div className={`wl-givebar ${step}`}>
          <div className="wl-sum">
            <span className="wl-sum-t">{title}</span>
            <span className={`wl-sum-s${why && amount ? ' bad' : ''}`} role="status">{why || `Balance ${inr(bal)} → ${inr(after)}${!add ? '' : expiresOn ? ` · expires ${day(expiresOn)}` : ' · never expires'}`}</span>
          </div>
          {step === 'edit' ? <button type="button" className="k-btn k-btn--y wl-go wl-d" disabled={!!why} onClick={() => setStep('review')}>Review</button>
            : <div className="wl-acts">
              <button type="button" className="k-btn wl-go" onClick={() => setStep('edit')}>Back</button>
              <button type="button" className="k-btn k-btn--y wl-go" disabled={!!why} onClick={() => setConfirm(true)}>{verb} {inr(amt)}</button>
            </div>}
        </div>
      </section>
      {step === 'edit' && <div className="wl-dock">
        <span><b>{amt > 0 ? `${inr(amt)} ${add ? 'to' : 'from'} ${first(card.name)}` : card.name}</b>{why || `Balance will be ${inr(after)}`}</span>
        <button type="button" className="k-btn k-btn--y" disabled={!!why} onClick={() => { setStep('review'); window.setTimeout(() => document.querySelector('.wl-slip')?.scrollIntoView({ block: 'start' }), 0) }}>Review</button>
      </div>}
      {confirm && (
        <Confirm title={`${verb} ${inr(amt)} ${add ? 'to' : 'from'} ${card.name}?`} facts={[...facts, ['Balance', `${inr2(bal)} → ${inr2(after)}`]]}
          text="Shopify store credit changes in the same step. The ledger keeps this line for good, and it is added to the store credit history on the Shopify customer page. The customer is not emailed."
          yes={`Yes, ${verb.toLowerCase()} ${inr(amt)}`} busy={busy} onYes={submit} onNo={() => setConfirm(false)}
          working={busy ? {
            title: `${add ? 'Giving' : 'Taking back'} ${inr(amt)} ${add ? 'to' : 'from'} ${card.name}`,
            pct: landed !== null ? 100 : creep, done: landed !== null,
            label: landed !== null ? `New balance ${inr2(landed)}` : creep < 25 ? `Checking ${first(card.name)}’s wallet` : creep < 80 ? `Shopify is ${add ? 'adding' : 'deducting'} the credit` : 'Saving to the ledger',
          } : null} />
      )}
    </>
  )
}

/** Step line of the balance after each move (oldest → now). */
function BalanceChart({ lines, balance }: { lines: Line[]; balance: number }) {
  const pts = lines.filter(l => l.balance_after != null && l.status === 'synced').map(l => ({ t: Date.parse(l.created_at), v: l.balance_after! })).reverse()
  if (!pts.length) return null
  const t0 = pts[0].t, t1 = Math.max(Date.now(), t0 + 1)
  const max = Math.max(1, balance, ...pts.map(p => p.v)) * 1.08
  const X = (t: number) => ((t - t0) / (t1 - t0)) * 640, Y = (v: number) => 60 - (v / max) * 56
  let d = `M0 60H${X(pts[0].t).toFixed(1)}`
  for (const p of pts) d += `H${X(p.t).toFixed(1)}V${Y(p.v).toFixed(1)}`
  d += `H640V${Y(balance).toFixed(1)}`
  return (
    <div className="wl-chart wl-balchart">
      <svg viewBox="0 0 640 60" preserveAspectRatio="none" width="100%" height="60" role="img" aria-label={`Balance from ${day(new Date(t0).toISOString())} to today, now ${inr(balance)}`}>
        <path className="grid" d="M0 60H640" />
        <path className="area" d={`${d}V60Z`} />
        <path className="ln" d={d} />
      </svg>
      <div className="wl-axis"><span>Balance since {day(new Date(t0).toISOString(), false)}</span><span>Today</span></div>
    </div>
  )
}
