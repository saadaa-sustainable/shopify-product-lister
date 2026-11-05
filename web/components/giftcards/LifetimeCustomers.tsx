'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { DateRangePicker, Status } from '@/components/kit'
import CardFace from '@/components/giftcards/CardFace'
import { BadgeChip } from '@/components/giftcards/OrderDrawer'
import Skeleton from '@/components/ui/Skeleton'
import {
  BATCH_CAP, LIFETIME_DEFAULT, cardsTotal, chunks, dateTimeText, dayText, grantSplit, hasCard, inr, monthText, todayIST, type LifetimeFilters,
} from '@/lib/giftcards-format'
import { fulfilmentBadge, paymentBadge, type Badge } from '@/lib/giftcards-order'
import { SKIP_TEXT } from '@/lib/gift-card-customers'
import { NO_RANGE, rangeBounds, rangeLabel, rangeParams, rangePhrase, type DateRange } from '@/lib/date-range'
import type { LifetimeCustomer, LifetimePage, LifetimeRow, SendResult } from '@/lib/lifetime-gift-cards'

/** "₹5,000+ customers" tab on /giftcards (approved spec gc-canvas-move/Loyal.dc.html): program header, filters with
 *  a live count (the period: a date range in the URL, ?from=&to= IST days, decides which orders count), the customers
 *  table (lowest total first, 50 a page), a floating bulk bar, the customer drawer with every order, and the send
 *  dialog with an email preview. Data: GET /api/giftcards/lifetime(+/customer);
 *  sending: POST /api/giftcards/lifetime/send in runs of 50, one batch id, at most BATCH_CAP cards. */

const ADMIN = 'https://admin.shopify.com/store/saadaa-design'
const CARD_NAME = 'Thank you gift'
const SUBJECT = 'Your Saadaa gift card is here'
const num = (gid: string) => gid.split('/').pop()
const n = (x: number) => x.toLocaleString('en-IN')
const firstName = (name: string) => name.split(' ')[0]
const GRANT: Record<string, Badge> = { issued: { text: 'Sent', tone: 'ok' }, issuing: { text: 'Check in Shopify', tone: 'warn' }, failed: { text: 'Failed · can retry', tone: 'off' } }
const grantBadge = (g: string | null): Badge => (g && GRANT[g]) || { text: 'Not sent', tone: 'muted' }

type Pills<K extends keyof LifetimeFilters> = { key: K; label: string; opts: [LifetimeFilters[K], string][] }
const SPEND: Pills<'spend'> = { key: 'spend', label: 'Lifetime spent', opts: [['5000', '₹5,000+'], ['10000', '₹10,000+']] }
const ORDERS: Pills<'orders'> = { key: 'orders', label: 'Orders', opts: [['any', 'Any'], ['3', '3 or more']] }

export default function LifetimeCustomers({ version = 0, onEdit, onSent }: { version?: number; onEdit?: () => void; onSent?: () => void }) {
  const [f, setF] = useState<LifetimeFilters>(LIFETIME_DEFAULT)
  const [cursors, setCursors] = useState<(string | null)[]>([null])   // page stack: the last one is this page
  const [page, setPage] = useState<LifetimePage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [reload, setReload] = useState(0)
  const [picked, setPicked] = useState<Map<string, LifetimeRow>>(new Map())
  const [capNote, setCapNote] = useState(false)
  const [drawer, setDrawer] = useState<{ row: LifetimeRow; opener: HTMLElement | null } | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [ask, setAsk] = useState<LifetimeRow[] | null>(null)
  const params = useSearchParams(), router = useRouter(), pathname = usePathname()
  const today = todayIST(new Date())
  const range = rangeParams(params, today) ?? NO_RANGE   // a bad ?from / ?to reads as lifetime

  useEffect(() => {
    const ac = new AbortController()
    const q = new URLSearchParams({ spend: f.spend, orders: f.orders, fresh: f.fresh ? '1' : '0' })
    if (range.from) q.set('from', range.from)
    if (range.to) q.set('to', range.to)
    const after = cursors.at(-1)
    if (after) q.set('after', after)
    setBusy(true)
    setError(null)
    fetch(`/api/giftcards/lifetime?${q}`, { cache: 'no-store', signal: ac.signal })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`); setPage(j) })
      .catch(e => { if (!ac.signal.aborted) setError(e instanceof Error ? e.message : String(e)) })
      .finally(() => { if (!ac.signal.aborted) setBusy(false) })
    return () => ac.abort()
  }, [f, range.from, range.to, cursors, reload, version])

  const setFilter = (patch: Partial<LifetimeFilters>) => { setF(x => ({ ...x, ...patch })); setCursors([null]) }
  const setRange = (r: DateRange) => {
    const q = new URLSearchParams(params.toString())
    for (const k of ['from', 'to'] as const) { if (r[k]) q.set(k, r[k]); else q.delete(k) }
    router.replace(`${pathname}?${q}`, { scroll: false })
    setCursors([null])
  }
  const prog = page?.program ?? null
  const value = prog?.value ?? 500
  const validDays = prog?.validDays ?? 60
  const sent = page?.alreadySent ?? 0
  // table counts are exact (the SQL leaves sent customers out); the live fallback subtracts every card sent
  const count = page ? (f.fresh && page.source === 'live' ? Math.max(0, page.total - sent) : page.total) : null
  const live = page?.source === 'live'
  // the live fallback (tables not loaded) has no date range: the API ignores it there
  const ranged = !live && !!(range.from || range.to)
  const period = ranged ? rangePhrase(range) : null
  const spendText = f.spend === '10000' ? '₹10,000+' : '₹5,000+'
  const blocked = !page ? 'Loading the program…'
    : !page.dbOn ? 'The Lister database is not configured: sending is off'
    : !prog ? 'The ₹5,000+ customers program is not in the Lister database yet (migration 20261008120000)'
    : prog.status !== 'live' ? `Program is ${prog.status} — set it live in Edit program to send` : null
  const rows = page?.rows ?? []
  const selectable = rows.filter(r => !hasCard(r.grant))
  const allOn = selectable.length > 0 && selectable.every(r => picked.has(r.id))

  function toggle(r: LifetimeRow) {
    const m = new Map(picked)
    if (m.has(r.id)) { m.delete(r.id); setCapNote(false) }
    else if (m.size >= BATCH_CAP) return setCapNote(true)
    else m.set(r.id, r)
    setPicked(m)
  }
  function toggleAll() {
    const m = new Map(picked)
    if (allOn) selectable.forEach(r => m.delete(r.id))
    else for (const r of selectable) { if (m.size >= BATCH_CAP) { setCapNote(true); break } m.set(r.id, r) }
    setPicked(m)
  }
  const openDrawer = (row: LifetimeRow, el: HTMLElement) => { setDrawer({ row, opener: el }); setDrawerOpen(true) }
  const done = useCallback(() => { setPicked(new Map()); setCapNote(false); setReload(x => x + 1); onSent?.() }, [onSent])

  return (
    <div className="gc-lt">
      {/* ── Program header ── */}
      <section className="gc-lt-box gc-lt-head">
        <div className="min-w-0 flex-[1_1_520px]">
          <div className="lbl">Program · one-off batch</div>
          <h1 className="gc-lt-h1">₹5,000+ customers</h1>
          <p className="m-0 max-w-[620px] text-[15px] leading-[1.55] text-[var(--k-ink-3)]">
            Customers whose lifetime orders add up to more than ₹5,000, counted across every order they have ever placed{live
              ? ', as Shopify counts it (cancelled orders and Shopify refunds taken out)'
              : ', leaving out cancelled, returned-to-origin (RTO) and refunded orders'}. Pick who gets a {inr(value)} thank-you gift card; Shopify emails it the moment it is made.
          </p>
          {page && (
            <div className="mt-2 text-[12.5px] text-[var(--k-mute)]">
              {live ? 'Customer table not loaded yet: showing Shopify’s live totals, which still count RTO orders.' : page.syncedAt ? `Synced ${dateTimeText(page.syncedAt)}` : null}
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="gc-lt-tag">{inr(value)} per customer</span>
            <span className="gc-lt-tag">{validDays ? `Valid ${validDays} days` : 'No expiry'}</span>
            <span className="gc-lt-tag">One card per customer, ever</span>
            <span className="gc-lt-tag">Max {BATCH_CAP} cards per send</span>
          </div>
          {(page && blocked) || onEdit ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {page && blocked && <Status tone="warn">{blocked}</Status>}
              {onEdit && <button type="button" className="k-btn" onClick={onEdit}>Edit program</button>}
            </div>
          ) : null}
        </div>
        <div className="flex-none px-[18px] py-2.5">
          <CardFace size={15} value={inr(value)} name={CARD_NAME} code="•••• ••••" validity={validDays ? `${validDays} days` : 'No expiry'}
            label={`${inr(value)} thank-you gift card${validDays ? `, valid ${validDays} days` : ''}`} />
        </div>
      </section>

      {/* ── Filters + live total ── */}
      <section className="gc-lt-box flex flex-col gap-[18px]">
        <div className="flex flex-wrap gap-x-8 gap-y-[18px]">
          {[SPEND, ORDERS].map(g => (
            <div key={g.key} className="flex flex-col gap-2" role="group" aria-label={g.label}>
              <div className="lbl">{g === SPEND && ranged ? 'Spent in period' : g.label}</div>
              <div className="flex flex-wrap gap-1.5">
                {(g.opts as [string, string][]).map(([v, l]) => (
                  <button key={v} type="button" className="gc-lt-pill" aria-pressed={f[g.key] === v} onClick={() => setFilter({ [g.key]: v } as Partial<LifetimeFilters>)}>{l}</button>
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-col gap-2">
            <div className="lbl">Period</div>
            <DateRangePicker value={live ? NO_RANGE : range} onChange={setRange} today={today} label="Period" disabled={live} />
            {live && <div className="max-w-[220px] text-[12.5px] text-[var(--k-mute)]">Date ranges work once the customer table is loaded</div>}
          </div>
          <div className="flex flex-col gap-2">
            <div className="lbl">Gift card</div>
            <label className="inline-flex min-h-10 items-center gap-2.5 text-[14px] font-semibold">
              <input type="checkbox" className="gc-lt-cbx" checked={f.fresh} onChange={e => setFilter({ fresh: e.target.checked })} />Not sent one before
            </label>
          </div>
        </div>
        <div className="gc-lt-sum" role="status" aria-live="polite">
          <div>
            {count === null ? <Skeleton width="120px" height="30px" className="inline-block align-middle" /> : <span className="gc-lt-big">{n(count)}</span>}{' '}
            {period ? `customers spent ${spendText} ${period}` : 'customers match'}{f.fresh ? ', not sent one before' : ''}
            {f.fresh && live && sent > 0 && page && <div className="text-[12.5px] text-[var(--k-mute)]">{n(page.total)} match, less {n(sent)} already sent</div>}
          </div>
          <div>If every one got {inr(value)}: <b>{count === null ? '…' : cardsTotal(count, value)}</b> in gift cards</div>
          <div className="text-[13px] font-semibold text-[#8A6A2A]">Sends go out in batches of up to {BATCH_CAP}</div>
        </div>
      </section>

      {/* ── Customers ── */}
      <section className="gc-lt-box">
        <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 className="gc-h2 !text-[22px]">Customers</h2>
          <div className="text-[13.5px] text-[var(--k-mute)]">Lowest {ranged ? 'spend in the period' : 'lifetime total'} first · click a name to see every order</div>
        </div>
        {error && (
          <div className="mb-3 flex flex-wrap items-center gap-3" role="alert">
            <Status tone="bad">Could not load customers: {error}</Status>
            <button type="button" className="k-btn" onClick={() => setReload(x => x + 1)}>Try again</button>
          </div>
        )}
        <div className="gc-obox" aria-busy={busy}>
          <table className={`gc-otbl gc-lt-tbl${busy && page ? ' opacity-60' : ''}`}>
            <thead>
              <tr>
                <th style={{ width: 44 }}><input type="checkbox" className="gc-lt-cbx" aria-label="Select all on this page" checked={allOn} disabled={!selectable.length} onChange={toggleAll} /></th>
                <th>Customer</th><th>Orders</th><th style={{ width: '22%' }}>{ranged ? 'Spent in period' : 'Lifetime spent'}</th><th>Average order</th><th>Last order</th><th>Gift card</th>
              </tr>
            </thead>
            <tbody>
              {!page && busy ? [0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                <tr key={i}>{[20, 140, 30, 180, 70, 90, 80].map((w, j) => <td key={j}><Skeleton width={`${w}px`} height="14px" /></td>)}</tr>
              )) : rows.map(r => (
                <tr key={r.id} className={picked.has(r.id) ? 'on' : ''}>
                  <td><input type="checkbox" className="gc-lt-cbx" aria-label={`Select ${r.name}`} checked={picked.has(r.id)} disabled={hasCard(r.grant)}
                    title={hasCard(r.grant) ? 'Already has a card from this program' : undefined} onChange={() => toggle(r)} /></td>
                  <td>
                    <button type="button" className="gc-lt-name" aria-haspopup="dialog" onClick={e => openDrawer(r, e.currentTarget)}>{r.name}</button>
                    {r.city && <div className="sub">{r.city}</div>}
                  </td>
                  <td className="font-semibold">{r.orders}</td>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <b className="min-w-[68px]">{inr(Math.round(r.spent))}</b>
                      <span className="gc-lt-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.round(r.spent / 100))}%` }} /></span>
                    </div>
                    {r.lifetimeSpent != null ? <div className="sub">Lifetime {inr(Math.round(r.lifetimeSpent))}</div>
                      : r.shopifySpent != null && Math.abs(r.shopifySpent - r.spent) >= 1 && <div className="sub">Shopify {inr(Math.round(r.shopifySpent))}</div>}
                  </td>
                  <td>{r.orders ? inr(Math.round(r.spent / r.orders)) : '–'}</td>
                  <td>{r.lastOrderAt ? dayText(r.lastOrderAt) : '–'}</td>
                  <td><BadgeChip b={grantBadge(r.grant)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {page && !busy && !rows.length && (
          <div className="py-6 text-center text-[14px] text-[var(--k-mute)]">
            {page.hidden ? `All ${page.hidden} customers on this page already got a card: try the next page.` : 'No customers match these filters.'}
          </div>
        )}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 text-[13.5px] text-[var(--k-mute)]">
          <span>{page ? `Showing ${rows.length} of ${n(count ?? 0)}${page.hidden ? ` · ${page.hidden} on this page already sent` : ''}` : ''}</span>
          <div className="flex gap-2">
            <button type="button" className="k-btn" disabled={busy || cursors.length < 2} onClick={() => setCursors(c => c.slice(0, -1))}>Previous</button>
            <button type="button" className="k-btn" disabled={busy || !page?.next} onClick={() => page?.next && setCursors(c => [...c, page.next])}>Next</button>
          </div>
        </div>
      </section>

      {/* ── Floating bulk bar ── */}
      {picked.size > 0 && !drawerOpen && !ask && (
        <div className="gc-lt-bulk" role="region" aria-label="Selected customers">
          <div><b>{picked.size} selected</b> <span className="text-[#CFC6B4]">· {cardsTotal(picked.size, value)} in gift cards{capNote ? ` · one send is capped at ${BATCH_CAP}` : ''}</span></div>
          <div className="flex gap-2">
            <button type="button" className="k-btn ghost" onClick={() => { setPicked(new Map()); setCapNote(false) }}>Clear</button>
            <button type="button" className="k-btn gc-btn-gold" onClick={() => setAsk([...picked.values()])}>Send {inr(value)} gift cards</button>
          </div>
        </div>
      )}

      {drawer && (
        <CustomerDrawer open={drawerOpen} row={drawer.row} opener={drawer.opener} value={value} blocked={blocked} range={ranged ? range : null} today={today}
          onClose={() => setDrawerOpen(false)} onAsk={r => { setDrawerOpen(false); setAsk([r]) }} />
      )}
      {ask && <SendDialog rows={ask} value={value} validDays={validDays} blocked={blocked} period={period} onClose={() => setAsk(null)} onDone={done} />}
    </div>
  )
}

// ── Customer drawer: 4 tiles + every order ─────────────────────────────────────────────────────

type Load = { id: string; data?: LifetimeCustomer; error?: string }

function CustomerDrawer({ open, row, opener, value, blocked, range, today, onClose, onAsk }: {
  open: boolean; row: LifetimeRow; opener: HTMLElement | null; value: number; blocked: string | null
  /** The tab's date range (null = lifetime): the row's orders / spent are then the period's. */
  range: DateRange | null; today: string; onClose: () => void; onAsk: (r: LifetimeRow) => void
}) {
  const [load, setLoad] = useState<Load>({ id: row.id })
  const cache = useRef(new Map<string, LifetimeCustomer>())
  const fetchDetail = useCallback(async (id: string, signal?: AbortSignal) => {
    const hit = cache.current.get(id)
    setLoad(hit ? { id, data: hit } : { id })
    if (hit) return
    try {
      const r = await fetch(`/api/giftcards/lifetime/customer?id=${encodeURIComponent(num(id) ?? '')}`, { cache: 'no-store', signal })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`)
      cache.current.set(id, j)
      setLoad({ id, data: j })
    } catch (e) {
      if (!signal?.aborted) setLoad({ id, error: e instanceof Error ? e.message : String(e) })
    }
  }, [])
  useEffect(() => {
    if (!open) return
    const ac = new AbortController()
    fetchDetail(row.id, ac.signal)
    return () => ac.abort()
  }, [open, row.id, fetchDetail])

  const d = load.id === row.id ? load.data : undefined
  const err = load.id === row.id ? load.error : undefined
  const grant = d ? d.grant : row.grant
  const got = hasCard(grant)
  const orders = range ? row.orders : d?.orders ?? row.orders
  const spent = range ? row.spent : d?.spent ?? row.spent
  const lifetime = d?.spent ?? row.lifetimeSpent ?? null
  const b = range && rangeBounds(range)
  const inPeriod = (at: string) => !b || ((!b.from || Date.parse(at) >= Date.parse(b.from)) && (!b.to || Date.parse(at) <= Date.parse(b.to)))
  const shopify = d ? d.shopifySpent : row.shopifySpent ?? null
  const lastAt = d?.lastOrderAt ?? row.lastOrderAt
  const counted = d?.list.filter(o => !o.skip) ?? []
  const left = (d?.list.length ?? 0) - counted.length
  const sum = Math.round(counted.reduce((t, o) => t + o.amount, 0) * 100) / 100
  const since = d && (d.source === 'table' ? `first order ${monthText(d.since)}` : `customer since ${monthText(d.since)}`)
  const meta = [row.city, since, got ? 'already has a gift card' : 'no gift card yet'].filter(Boolean).join(' · ')

  return (
    <Dialog.Root open={open} onOpenChange={o => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="gc-od-bd" />
        <Dialog.Content className="gc-od gc-lt-od" aria-describedby={undefined}
          onCloseAutoFocus={e => { if (opener?.isConnected) { e.preventDefault(); opener.focus() } }}>
          <div className="border-b border-[var(--k-line-4)] px-6 pb-[18px] pt-[22px]">
            <div className="flex items-center justify-between gap-3">
              <span className="lbl">Customer</span>
              <Dialog.Close className="gc-od-x" aria-label="Close customer">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
              </Dialog.Close>
            </div>
            <Dialog.Title className="m-0 mt-1.5 text-[26px] font-semibold tracking-[-.4px]">{row.name}</Dialog.Title>
            <div className="mt-1 text-[14px] text-[var(--k-mute)]">{meta}</div>
            <div className="gc-lt-tiles">
              <div><span className="lbl !text-[10px]">{range ? 'Orders in period' : 'Orders'}</span><b>{orders}</b></div>
              <div><span className="lbl !text-[10px]">{range ? 'In period' : shopify != null ? 'Counted' : 'Total spent'}</span><b>{inr(Math.round(spent))}</b></div>
              <div><span className="lbl !text-[10px]">Average</span><b>{orders ? inr(Math.round(spent / orders)) : '–'}</b></div>
              <div><span className="lbl !text-[10px]">Last order</span><b>{lastAt ? dayText(lastAt, false) : '–'}</b></div>
            </div>
            {range ? (
              <div className="mt-2.5 text-[13px] text-[var(--k-mute)]">
                In period <b className="text-[var(--k-ink)]">{inr(Math.round(spent))}</b> ({orders} order{orders === 1 ? '' : 's'})
                {lifetime != null && <> · Lifetime counted {inr(Math.round(lifetime))}</>}{shopify != null && <> · Shopify {inr(Math.round(shopify))}</>}
              </div>
            ) : shopify != null && (
              <div className="mt-2.5 text-[13px] text-[var(--k-mute)]">Counted <b className="text-[var(--k-ink)]">{inr(Math.round(spent))}</b> · Shopify {inr(Math.round(shopify))}</div>
            )}
          </div>

          <div className="px-6 py-5">
            <div className="lbl mb-3">Every order · newest first</div>
            {err ? (
              <div className="flex flex-col items-start gap-3" role="alert">
                <Status tone="bad">Could not load the orders: {err}</Status>
                <button type="button" className="k-btn" onClick={() => fetchDetail(row.id)}>Try again</button>
              </div>
            ) : !d ? (
              <div className="flex flex-col gap-2.5" aria-busy="true" aria-label="Loading orders">{[0, 1, 2, 3].map(i => <Skeleton key={i} height="34px" />)}</div>
            ) : (
              <>
                <div className="gc-obox">
                  <table className="gc-otbl gc-lt-otbl">
                    <thead><tr><th>Order</th><th>Date</th><th>Items</th><th>Payment</th><th>Fulfilment</th><th className="!text-right">Total</th></tr></thead>
                    <tbody>
                      {d.list.map(o => (
                        <tr key={o.id} className={[o.skip && 'x', !inPeriod(o.createdAt) && 'out'].filter(Boolean).join(' ')}>
                          <td className="mono !text-[12.5px]">{o.name}{o.skip && <div className="sub">{SKIP_TEXT[o.skip]} · not counted</div>}</td>
                          <td>{dayText(o.createdAt)}</td>
                          <td><div className="items" title={o.items.join(', ')}>{o.items.join(', ') || '–'}</div></td>
                          <td><BadgeChip b={paymentBadge(o.financial, o.gateways)} /></td>
                          <td><BadgeChip b={o.skip ? { text: SKIP_TEXT[o.skip], tone: 'grey' } : fulfilmentBadge(o.fulfillment)} /></td>
                          <td className="amt !text-right font-semibold">{inr(o.total)}{!o.skip && o.refunded > 0 && <div className="sub">−{inr(o.refunded)} refunded</div>}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><td colSpan={5}>{counted.length} order{counted.length === 1 ? '' : 's'}{left ? ` · ${left} not counted` : ''}</td><td className="!text-right !font-semibold">{inr(sum)}</td></tr></tfoot>
                  </table>
                </div>
                <div className="mt-2.5 flex flex-col gap-1 text-[12.5px] text-[var(--k-mute-2)]">
                  {counted.some(o => o.financial === 'PENDING') && <span>Old COD orders that still show “Pending” payment in Shopify count toward the total, because Shopify counts them.</span>}
                  {d.source === 'live' && Math.abs(sum - d.spent) >= 1 && <span>Shopify’s lifetime total is {inr(d.spent)}: refunds are already taken out of it.</span>}
                  {d.source === 'table' && <span>RTO, cancelled, refunded and test orders are greyed out and left out of the counted total; Shopify’s own total still includes RTO orders.</span>}
                  {range && <span>Orders outside the period ({rangeLabel(range, today)}) are dimmed; the footer total is every counted order.</span>}
                  {d.capped && <span>Showing the newest {d.list.length} orders.</span>}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 px-6 pb-6 pt-1">
            <button type="button" className="k-btn gc-btn-gold min-h-11" disabled={got || !!blocked} title={blocked ?? (got ? 'Already has a card from this program' : undefined)}
              onClick={() => onAsk({ ...row, grant })}>Send {inr(value)} gift card to {firstName(row.name)}</button>
            <a className="k-btn min-h-11" href={`${ADMIN}/customers/${num(row.id)}`} target="_blank" rel="noreferrer">Open in Shopify</a>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ── Send dialog: summary + email preview, then progress ─────────────────────────────────────────

type Tally = { issued: number; skipped: number; failed: number }

function SendDialog({ rows, value, validDays, blocked, period, onClose, onDone }: {
  rows: LifetimeRow[]; value: number; validDays: number | null; blocked: string | null
  /** rangePhrase of the tab's date range ("between 1 Jan and 31 Mar 2026"), null = lifetime. */
  period: string | null; onClose: () => void; onDone: () => void
}) {
  const { send, skip } = grantSplit(rows)
  const [phase, setPhase] = useState<'ask' | 'sending' | 'done'>('ask')
  const [tally, setTally] = useState<Tally>({ issued: 0, skipped: 0, failed: 0 })
  const [err, setErr] = useState<string | null>(null)
  const total = cardsTotal(send.length, value)
  const expiry = validDays ? dayText(todayIST(new Date(Date.now() + validDays * 86_400_000))) : null
  const to = send[0] ?? rows[0]
  const over = send.length > BATCH_CAP

  async function go() {
    const batchId = crypto.randomUUID()
    const acc: Tally = { issued: 0, skipped: 0, failed: 0 }
    let stop: string | null = null
    setPhase('sending')
    for (const part of chunks(send.map(r => r.id))) {
      try {
        const r = await fetch('/api/giftcards/lifetime/send', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerIds: part, batchId, confirm: true }),
        })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) { stop = j.error ?? `HTTP ${r.status}`; break }
        const s = j as SendResult
        acc.issued += s.issued.length; acc.skipped += s.skipped.length; acc.failed += s.failed.length
        setTally({ ...acc })
        if (s.failed.length) stop = s.failed.map(x => x.error).filter(Boolean).slice(0, 2).join('; ') || null
        if (s.stopped) { stop = s.stopped; break }
      } catch (e) {
        stop = `${e instanceof Error ? e.message : e}: the reply was lost, check Shopify before sending again`
        break
      }
    }
    setErr(stop)
    setPhase('done')
    onDone()
  }

  const handled = tally.issued + tally.skipped + tally.failed
  const hold = (e: Event) => { if (phase === 'sending') e.preventDefault() }

  return (
    <Dialog.Root open onOpenChange={o => { if (!o && phase !== 'sending') onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="gc-lt-dlg-bd" />
        <Dialog.Content className="gc-lt-dlg" aria-describedby={undefined} onEscapeKeyDown={hold} onPointerDownOutside={hold} onInteractOutside={hold}>
          <div className="min-w-0 flex-[1_1_520px]">
            <div className="px-7 pb-2 pt-[26px]">
              <div className="lbl">Send gift cards</div>
              <Dialog.Title className="m-0 mt-2 text-[26px] font-semibold tracking-[-.4px]">
                {phase === 'done' ? `${tally.issued} gift card${tally.issued === 1 ? '' : 's'} sent` : `Send ${send.length} gift card${send.length === 1 ? '' : 's'} of ${inr(value)}?`}
              </Dialog.Title>
              <div className="mt-1.5 text-[14.5px] leading-[1.5] text-[var(--k-ink-3)]">
                Each customer gets one {inr(value)} card{validDays ? `, valid ${validDays} days` : ''}, and Shopify emails it right away. This cannot be taken back in one click; cards can be turned off one by one later.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-5 px-7 py-[18px]">
              <CardFace size={10} value={inr(value)} name={CARD_NAME} code="•••• ••••" validity={validDays ? `${validDays} days` : 'No expiry'} />
              <div className="flex min-w-[200px] flex-1 flex-col gap-2 text-[14px]">
                <div className="gc-lt-row"><span>Customers</span><b>{send.length}</b></div>
                <div className="gc-lt-row"><span>Gift card value</span><b>{total}</b></div>
                <div className="gc-lt-row"><span>Already had a card</span><b>{skip.length} skipped</b></div>
                <div className="gc-lt-row"><span>Email</span><b>“{SUBJECT}”</b></div>
              </div>
            </div>
            {period && <div className="gc-lt-note mb-2">Selected by spend {period}; every customer is still over ₹5,000 lifetime, and each total is checked again before its card is made.</div>}
            <div className="gc-lt-note">Each send is capped at {BATCH_CAP} cards. Every card shows up in Lister history and on this page under Sent.</div>

            {phase !== 'ask' && (
              <div className="mx-7 mt-4 flex flex-col gap-2" role="status" aria-live="polite">
                <div className="gc-lt-prog" role="progressbar" aria-valuemin={0} aria-valuemax={send.length} aria-valuenow={handled} aria-label="Cards handled">
                  <span style={{ width: `${send.length ? Math.round((handled / send.length) * 100) : 100}%` }} />
                </div>
                <span className="text-[13px] text-[var(--k-mute)]">
                  {phase === 'sending' ? `Sending… ${handled} of ${send.length}` : `${tally.issued} sent`}
                  {tally.skipped ? ` · ${tally.skipped} skipped` : ''}{tally.failed ? ` · ${tally.failed} failed` : ''}
                </span>
                {phase === 'done' && err && <Status tone="bad">{err}</Status>}
              </div>
            )}
            {phase === 'ask' && blocked && <div className="mx-7 mt-4"><Status tone="warn">{blocked}</Status></div>}
            {phase === 'ask' && over && <div className="mx-7 mt-4"><Status tone="warn">One send makes at most {BATCH_CAP} cards: pick fewer customers.</Status></div>}

            <div className="flex flex-wrap justify-end gap-2.5 px-7 pb-[26px] pt-5">
              {phase === 'done' ? (
                <Dialog.Close className="k-btn k-btn--k min-h-11">Done</Dialog.Close>
              ) : (
                <>
                  <Dialog.Close className="k-btn min-h-11" disabled={phase === 'sending'}>Cancel</Dialog.Close>
                  <button type="button" className="k-btn k-btn--k min-h-11" disabled={phase === 'sending' || !!blocked || over || !send.length} onClick={go}>
                    {phase === 'sending' ? 'Sending…' : `Send ${send.length} card${send.length === 1 ? '' : 's'} · ${total}`}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* email preview: a mock of the email each customer receives */}
          <div className="gc-lt-mailcol">
            <div className="mb-3 flex items-baseline justify-between gap-2.5">
              <div className="lbl">Email preview</div>
              {to && <div className="text-[12px] text-[var(--k-mute)]">to {to.name} · 1 of {send.length}</div>}
            </div>
            <div className="mb-2.5 text-[12.5px] text-[var(--k-ink-3)]">Subject: <b className="text-[var(--k-ink)]">{SUBJECT}</b></div>
            <div className="gc-lt-mail">
              <div className="flex items-center justify-between bg-[var(--k-ink)] px-[18px] py-3.5">
                <span className="text-[12px] font-semibold tracking-[.06em] text-white">सादा | SAADAA</span>
                <span className="text-[9px] font-semibold tracking-[.16em] text-[#E4CB7E]">GIFT CARD</span>
              </div>
              <div className="bg-[var(--k-cream-2)] px-[18px] pb-1.5 pt-5 text-center">
                <div className="text-[12px] text-[var(--k-mute)]">Hi {to ? firstName(to.name) : 'there'},</div>
                <div className="mt-1 text-[18px] font-semibold tracking-[-.3px]">{SUBJECT}</div>
                <div className="mt-1.5 text-[12px] leading-[1.45] text-[var(--k-ink-3)]">A thank-you for shopping with us. Here is {inr(value)} for your next order.</div>
                <div className="flex justify-center px-2.5 pb-3.5 pt-4">
                  <CardFace size={12} value={inr(value)} name={CARD_NAME} code="•••• XXXX" validity={expiry ? `Till ${expiry}` : 'No expiry'} />
                </div>
              </div>
              <div className="px-[18px] pb-[18px] pt-3.5 text-center">
                <div className="text-[9.5px] font-semibold tracking-[.12em] text-[var(--k-brown)]">YOUR GIFT CARD CODE</div>
                <div className="mt-1.5 inline-block rounded-[10px] border border-dashed border-[var(--k-sand)] bg-[var(--k-cream-2)] px-3 py-2 gc-mono text-[13px]">XXXX XXXX XXXX XXXX</div>
                <div className="mt-2 text-[11px] text-[var(--k-mute)]">Enter it in the Gift Card box at checkout{validDays ? ` · valid ${validDays} days` : ''}</div>
                <div className="mt-3 inline-block rounded-[10px] bg-[#E4CB7E] px-5 py-[8px] text-[12.5px] font-semibold text-[#2E281F]">Shop now</div>
              </div>
              <div className="border-t border-[#F3EAD3] px-[18px] pb-3.5 pt-2.5 text-center text-[10.5px] text-[#8A847A]">Questions? Reply to this email or write to us on WhatsApp.</div>
            </div>
            <div className="mt-2.5 text-[12px] leading-[1.45] text-[var(--k-mute)]">Each customer sees their own name, code and expiry date. Same email template as the Saadaa Sagun cards, pale gold card.</div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
