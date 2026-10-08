'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Status } from '@/components/kit'
import CardFace from '@/components/giftcards/CardFace'
import Skeleton from '@/components/ui/Skeleton'
import { cdnImg } from '@/lib/cdn'
import { dateTimeText, dayText, inr, timeText } from '@/lib/giftcards-format'
import { gatewayLong, headline, paymentChip, type Badge, type OrderDetail, type TlKind } from '@/lib/giftcards-order'
import type { SagunRow } from '@/lib/giftcards'

/** One Saadaa Sagun order end to end (approved spec order-detail/Main.dc.html; phones: Phone.dc.html).
 *  Slides in from the right over a dimmed backdrop; a full-screen sheet under 640px. Radix Dialog gives the
 *  focus trap, Escape, backdrop click and body scroll lock. The row's own data shows at once; the heavy
 *  part (photos, events, the card) comes from GET /api/giftcards/order when it opens. */

const ADMIN = 'https://admin.shopify.com/store/saadaa-design'
export const title = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
export const BadgeChip = ({ b, dot = true }: { b: Badge; dot?: boolean }) => <span className={`gc-badge ${b.tone}${dot ? '' : ' bare'}`}><i />{b.text}</span>
const num = (gid: string) => gid.split('/').pop()

type Load = { id: string; data?: OrderDetail; error?: string }

export default function OrderDrawer({ open, row, opener, programName, onClose }: {
  open: boolean; row: SagunRow; opener: HTMLElement | null; programName: string; onClose: () => void
}) {
  const [load, setLoad] = useState<Load>({ id: row.orderId })
  const cache = useRef(new Map<string, OrderDetail>())

  const fetchDetail = useCallback(async (id: string, signal?: AbortSignal) => {
    const hit = cache.current.get(id)
    setLoad(hit ? { id, data: hit } : { id })
    if (hit) return
    try {
      const r = await fetch(`/api/giftcards/order?id=${encodeURIComponent(num(id) ?? '')}`, { cache: 'no-store', signal })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`)
      cache.current.set(id, j)
      setLoad({ id, data: j })
    } catch (e) {
      if (signal?.aborted) return
      setLoad({ id, error: e instanceof Error ? e.message : String(e) })
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const ac = new AbortController()
    fetchDetail(row.orderId, ac.signal)
    return () => ac.abort()
  }, [open, row.orderId, fetchDetail])

  const d = load.id === row.orderId ? load.data : undefined
  const err = load.id === row.orderId ? load.error : undefined
  const [main, sub] = headline(row)
  const j = d?.journey
  const off = row.stage === 'off'
  const steps: { label: string; at: string | null; on: boolean; bad: boolean }[] = [
    { label: 'Ordered', at: row.createdAt, on: true, bad: false },
    { label: 'Delivered', at: j?.delivered ?? row.deliveredAt, on: row.steps[1], bad: row.stage === 'not' },
    { label: 'Emailed', at: row.steps[2] ? j?.emailed ?? row.emailedAt : null, on: row.steps[2], bad: false },
    { label: off ? 'Turned off' : 'Redeemed', at: off ? j?.off ?? null : j?.redeemed ?? null, on: row.steps[3] && !off, bad: off },
  ]
  const place = [row.city && title(row.city), row.province].filter(Boolean).join(', ')
  const meta = [dateTimeText(row.createdAt, true), place, d?.source && (/^gokwik$/i.test(d.source) ? 'GoKwik' : /^\d+$/.test(d.source) ? '' : title(d.source)), gatewayLong(row.gateways)].filter(Boolean).join(' · ')

  return (
    <Dialog.Root open={open} onOpenChange={o => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="gc-od-bd" />
        <Dialog.Content className="gc-od" aria-describedby={undefined}
          onCloseAutoFocus={e => { if (opener?.isConnected) { e.preventDefault(); opener.focus() } }}>
          <div className="gc-od-top">
            <span className="gc-od-grab" aria-hidden="true" />
            <div className="gc-od-bar">
              <Dialog.Title className="gc-od-title"><span className="lbl">Order</span><span className="gc-od-no">{row.order}</span></Dialog.Title>
              <Dialog.Close className="gc-od-x" aria-label="Close order detail">
                <svg className="x" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
                <svg className="back" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>
              </Dialog.Close>
            </div>
          </div>

          <section className="gc-od-sec gc-od-status">
            <div className="gc-od-h">{main}{sub && <span><i> · </i>{sub}</span>}</div>
            <div className="gc-od-meta">{meta}</div>
            <div className="gc-od-jr">
              {[0, 1, 2].map(i => <i key={i} aria-hidden="true" style={{ left: `${12.5 + i * 25}%` }} className={steps[i + 1].bad ? 'bad' : steps[i + 1].on ? 'done' : ''} />)}
              {steps.map(s => (
                <div key={s.label} className={`gc-od-st${s.bad ? ' bad' : s.on ? ' on' : ''}`}>
                  <span className="gc-od-dot" aria-hidden="true" /><b>{s.label}</b><small>{s.at ? timeText(s.at) : '–'}</small>
                </div>
              ))}
            </div>
          </section>

          {err ? (
            <section className="gc-od-sec o-items flex flex-col items-start gap-3" role="alert">
              <Status tone="bad">Could not load the order: {err}</Status>
              <button type="button" className="k-btn" onClick={() => fetchDetail(row.orderId)}>Try again</button>
            </section>
          ) : !d ? (
            <>
              <section className="gc-od-sec o-items flex flex-col gap-3.5" aria-busy="true" aria-label="Loading order">
                <Skeleton width="60px" height="12px" />
                {[0, 1].map(i => <div key={i} className="flex items-center gap-3.5"><Skeleton width="60px" height="80px" borderRadius="10px" /><div className="flex flex-1 flex-col gap-2"><Skeleton width="70%" /><Skeleton width="40%" height="12px" /></div></div>)}
              </section>
              <section className="gc-od-sec o-card"><Skeleton height="140px" borderRadius="16px" /></section>
              <section className="gc-od-sec o-tl flex flex-col gap-3">{[0, 1, 2, 3].map(i => <Skeleton key={i} height="34px" />)}</section>
            </>
          ) : <Detail d={d} row={row} programName={programName} />}

          <div className="gc-od-acts">
            <a className="gc-od-btn" href={`${ADMIN}/orders/${num(row.orderId)}`} target="_blank" rel="noreferrer">
              <span className="gc-od-dsk">Open order in Shopify</span><span className="gc-od-ph">Order in Shopify</span><Ext />
            </a>
            {d?.card && (
              <a className="gc-od-btn" href={`${ADMIN}/gift_cards/${num(d.card.id)}`} target="_blank" rel="noreferrer">
                <span className="gc-od-dsk">Open card in Shopify</span><span className="gc-od-ph">Card in Shopify</span><Ext />
              </a>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const Ext = () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 2h6v6M10 2L3 9" /></svg>

function Detail({ d, row, programName }: { d: OrderDetail; row: SagunRow; programName: string }) {
  const c = d.card
  const used = c ? Math.max(0, c.initial - c.balance) : 0
  const pay = paymentChip(d.financial, d.gateways, !!d.cancelledAt)
  const over = d.orderValue >= d.minOrderValue
  const first = d.timeline[0]?.at
  const cardWord = !c ? '' : row.stage === 'off' || !c.enabled ? `Off · ${headline(row)[1] || 'turned off'}` : used > 0 ? 'Redeemed' : 'Active'
  return (
    <>
      <section className="gc-od-sec o-items">
        <div className="lbl mb-3">Items</div>
        {d.items.length === 0 && <span className="k-ps">No items</span>}
        {[...d.items].sort((a, b) => Number(a.sagun) - Number(b.sagun)).map((it, i) => (
          <div key={i} className="gc-od-item">
            {it.sagun
              ? <span className="gc-od-mini" aria-hidden="true"><b>{inr(d.cardValue)}</b><span>SAGUN</span></span>
              : it.image ? <img className="gc-od-img" src={cdnImg(it.image, 60)} alt={it.title} loading="lazy" decoding="async" width={60} height={80} />
                : <span className="gc-od-img" aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              <div className="gc-od-iname">{it.sagun ? `${programName} – ${inr(d.cardValue)}` : it.title}</div>
              <div className="gc-od-isub">
                {it.sagun ? `Free line${d.source && !/^\d+$/.test(d.source) ? ` added by ${/^gokwik$/i.test(d.source) ? 'GoKwik' : d.source}` : ''} · earns the gift card`
                  : <>{[it.variant && `Size ${it.variant}`].filter(Boolean).join('')}{it.variant && it.sku && ' · '}{it.sku && <span className="gc-mono text-[12px]">{it.sku}</span>}{(it.variant || it.sku) && ' · '}{it.quantity} ×</>}
              </div>
            </div>
            <div className={it.sagun || it.price === 0 ? 'gc-od-price gc-od-free' : 'gc-od-price'}>{it.price === 0 ? 'Free' : inr(it.price)}</div>
          </div>
        ))}
      </section>

      <section className="gc-od-sec o-pay">
        <div className="gc-od-pay">
          <div className="gc-od-row"><span>Subtotal</span><span>{inr(d.subtotal)}</span></div>
          {d.discounts.map((x, i) => <div key={i} className="gc-od-row"><span className="break-all">{x.label}</span><span>−{x.amount != null ? inr(x.amount) : `${x.pct}%`}</span></div>)}
          <div className="gc-od-row"><span>Shipping</span><span>{d.shipping ? inr(d.shipping) : 'Free'}</span></div>
          <div className="gc-od-row gc-od-tot"><b>Total</b><b>{inr(d.total)}</b></div>
        </div>
        <div className="gc-od-chips">
          {d.minOrderValue > 0 && <BadgeChip b={{ text: `${inr(d.orderValue)} items · ${over ? 'over' : 'under'} the ${inr(d.minOrderValue)} minimum`, tone: over ? 'ok' : 'off' }} dot={false} />}
          <BadgeChip b={pay} dot={false} />
        </div>
      </section>

      <section className="gc-od-sec o-card">
        <div className="mb-3.5 flex items-center justify-between gap-3">
          <div className="lbl">Gift card</div>
          {cardWord && <span className="gc-badge muted plain">{cardWord}</span>}
        </div>
        {c ? (
          <div className="gc-od-card">
            <span className={c.enabled ? 'gc-od-face' : 'gc-od-face faded'}>
              <CardFace size={11.8} value={inr(c.initial)} name={programName} code={`•••• ${c.last4}`} validity={c.expiresOn ? `Till ${dayText(c.expiresOn)}` : 'No expiry'}
                label={`${inr(c.initial)} ${programName} gift card ending ${c.last4}${c.enabled ? '' : ', turned off'}`} />
            </span>
            <div className="gc-od-cardrows">
              <div className="gc-od-row"><span>Balance</span><b>{inr(c.balance)} of {inr(c.initial)}</b></div>
              <div className="gc-od-row"><span>{c.enabled ? 'Used' : 'Used before off'}</span><span>{inr(used)}</span></div>
              <div className="gc-od-row"><span>Valid till</span><span>{c.expiresOn ? dayText(c.expiresOn) : 'No expiry'}</span></div>
              {c.note && <div className="gc-od-note">Note: {c.note}</div>}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3.5">
            <span className="gc-empty-card !h-[60px] !w-[96px]" aria-hidden="true" />
            <span className="flex flex-col gap-0.5"><b className="text-[14px]">No card for this order</b><span className="k-ps">{row.status}</span></span>
          </div>
        )}
      </section>

      <section className="gc-od-sec o-tl">
        <div className="lbl mb-3.5">Timeline{first ? ` · ${dayText(first)}` : ''}</div>
        {d.listerOff && <div className="mb-3"><Status tone="muted">Lister history unavailable: Shopify events only</Status></div>}
        {d.timeline.length === 0 && <span className="k-ps">No events yet</span>}
        <ol className="m-0 list-none p-0">
          {d.timeline.map((e, i) => {
            const day = first && dayText(e.at) !== dayText(first) ? dayText(e.at, false) : null
            return (
              <li key={i} className="gc-od-ev">
                <div className="gc-od-evt">{day && <>{day}<br /></>}{timeText(e.at, true)}</div>
                <div className="gc-od-rail"><span className={`gc-od-evdot ${e.kind}`} aria-hidden="true"><TlIcon k={e.kind} /></span><span className="gc-od-evline" /></div>
                <div className="gc-od-evb">
                  <b>{e.title}</b><span className="gc-od-who">{e.who}</span>
                  <div className="t">{day && `${day}, `}{timeText(e.at, true)}</div>
                  {e.detail && <p>{e.detail}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      </section>
    </>
  )
}

/** Timeline glyphs from the approved spec. */
function TlIcon({ k }: { k: TlKind }) {
  const p = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  switch (k) {
    case 'truck': return <svg {...p}><path d="M1.5 4h8v7h-8zM9.5 7h3l2 2v2h-5" /><circle cx="4.5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /></svg>
    case 'card': case 'pay': return <svg {...p}><rect x="1.5" y="3.5" width="13" height="9" rx="2" /><path d="M1.5 7h13" /></svg>
    case 'mail': return <svg {...p}><rect x="1.5" y="3.5" width="13" height="9" rx="1.5" /><path d="M2 4.5l6 4.5 6-4.5" /></svg>
    case 'cancel': return <svg {...p}><circle cx="8" cy="8" r="6.2" /><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" /></svg>
    case 'off': return <svg {...p}><path d="M8 1.8v5.4" /><path d="M4.4 4.3a5.2 5.2 0 1 0 7.2 0" /></svg>
    case 'warn': return <svg {...p}><circle cx="8" cy="8" r="6.2" /><path d="M8 4.8v3.8M8 11.2v.01" /></svg>
    default: return <svg {...p}><path d="M3 5h10l-1 9H4z" /><path d="M6 5V4a2 2 0 0 1 4 0v1" /></svg>
  }
}
