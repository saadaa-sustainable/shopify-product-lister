'use client'

import { useState } from 'react'
import { Panel, Status } from '@/components/kit'
import OrderDrawer, { BadgeChip, title } from '@/components/giftcards/OrderDrawer'
import { STAGES, dateTimeText, dayText, inr, timeText, type Stage } from '@/lib/giftcards-format'
import { cardBadge, fulfilmentBadge, paymentBadge, reasonWord } from '@/lib/giftcards-order'
import type { SagunRow } from '@/lib/giftcards'

/** "Saadaa Sagun orders" on /giftcards (approved spec order-detail/Main.dc.html): stage pills over a
 *  Journey / Orders table switch (table by default); a row or its order chip opens the order drawer. */

const EMPTY: Record<Stage | 'all', [string, string]> = {
  all: ['No Sagun orders yet', 'Orders with the free Saadaa Sagun line show here, from order to redemption.'],
  wait: ['No orders on the way', 'Orders with the Sagun line wait here until they are delivered.'],
  sent: ['No cards sent yet', 'The first cards go out once the offer opens to all products and the program is live.'],
  used: ['Nothing redeemed yet', 'A card moves here when the customer uses it at checkout.'],
  off: ['Nothing turned off', 'Cards whose order was cancelled or refunded after sending show here.'],
  not: ['Nothing here', 'Cancelled or refunded orders with the Sagun line show here.'],
}
const STEP_NAMES = ['Order', 'Delivered', 'Emailed', 'Redeemed']
/** "10:41 PM" on the order's own day, else "08 Oct, 9:02 AM". */
const at = (iso: string, day: string) => (dayText(iso, false) === dayText(day, false) ? timeText(iso) : dateTimeText(iso))

export default function SagunOrders({ rows, counts, programName }: { rows: SagunRow[]; counts: Record<Stage | 'all', number>; programName: string }) {
  const [lane, setLane] = useState<Stage | 'all'>('all')
  const [view, setView] = useState<'table' | 'journey'>('table')
  const [sel, setSel] = useState<{ row: SagunRow; opener: HTMLElement | null } | null>(null)
  const [open, setOpen] = useState(false)
  const shown = rows.filter(r => lane === 'all' || r.stage === lane)
  // the opener is the row's order chip: focus goes back there when the drawer closes
  const show = (row: SagunRow, el: HTMLElement | null) => { setSel({ row, opener: el }); setOpen(true) }
  const onRow = (row: SagunRow) => (e: React.MouseEvent<HTMLElement>) => show(row, e.currentTarget.querySelector('button'))
  const chip = (row: SagunRow) => (
    <button type="button" className="gc-ochip" aria-haspopup="dialog" aria-label={`Open order ${row.order}`}
      onClick={e => { e.stopPropagation(); show(row, e.currentTarget) }}>{row.order}</button>
  )
  const isSel = (r: SagunRow) => open && sel?.row.orderId === r.orderId

  return (
    <Panel className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="gc-h2">Saadaa Sagun orders</h2>
          <span className="k-ps">Every order with the free Saadaa Sagun line. Click an order to see it end to end.</span>
        </div>
        <div className="k-seg gc-vseg" role="tablist" aria-label="Order view">
          {(['journey', 'table'] as const).map(v => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {v === 'table' ? 'Orders table' : 'Journey'}
            </button>
          ))}
        </div>
      </div>
      <div className="gc-lanes" role="tablist" aria-label="Stage">
        {STAGES.map(s => (
          <button key={s.id} type="button" role="tab" aria-selected={lane === s.id} className={lane === s.id ? 'on' : ''} onClick={() => setLane(s.id)}>
            {s.label} <b>{counts[s.id]}</b>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="gc-box flex flex-col items-center gap-2.5 px-[18px] py-8 text-center">
          <span className="gc-empty-card" aria-hidden="true" />
          <b className="text-[14px]">{EMPTY[lane][0]}</b>
          <span className="k-ps max-w-[46ch]">{EMPTY[lane][1]}</span>
        </div>
      ) : view === 'journey' ? (
        <div className="gc-box">
          <div className="gc-row gc-row--head"><span>Order</span><span>Value</span><span>Order · delivered · emailed · redeemed</span><span>Status</span><span>Card</span></div>
          {shown.map(r => <JourneyRow key={r.orderId} r={r} chip={chip(r)} sel={isSel(r)} onClick={onRow(r)} />)}
        </div>
      ) : (
        <>
          <div className="gc-obox">
            <table className="gc-otbl">
              <thead><tr>{['Order', 'Date', 'Customer', 'Total', 'Payment', 'Fulfilment', 'Items', 'Delivered', 'Gift card', 'Card status', 'Cancelled'].map(h => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.orderId} className={isSel(r) ? 'gc-click sel' : 'gc-click'} onClick={onRow(r)}>
                    <td>{chip(r)}</td>
                    <td>{dateTimeText(r.createdAt)}</td>
                    <td>{r.customer ?? '–'}{r.city && <div className="sub">{title(r.city)}</div>}</td>
                    <td className="font-semibold">{inr(r.value)}{r.discount > 0 && <div className="sub">−{inr(r.discount)} {r.discountLabel}</div>}</td>
                    <td><BadgeChip b={paymentBadge(r.financial, r.gateways)} /></td>
                    <td><BadgeChip b={fulfilmentBadge(r.fulfillment)} /></td>
                    <td>{r.items} item{r.items === 1 ? '' : 's'}<div className="sub">{r.itemNames}</div></td>
                    <td className={r.deliveredAt ? '' : 'none'}>{r.deliveredAt ? `Tag · ${at(r.deliveredAt, r.createdAt)}` : '–'}</td>
                    <td className={r.card ? '' : 'none'}>
                      {r.card ? <><span className="mono">••{r.card}</span>{r.cardValue != null && ` · ${inr(r.cardValue)}`}
                        {r.emailedAt && <div className="sub">emailed {at(r.emailedAt, r.createdAt)}</div>}</> : 'No card'}
                    </td>
                    <td><BadgeChip b={cardBadge(r)} /></td>
                    <td className={r.cancelledAt ? '' : 'none'}>{r.cancelledAt ? <>{dateTimeText(r.cancelledAt)}{r.cancelReason && <div className="sub">{reasonWord(r.cancelReason)}</div>}</> : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <span className="k-ps">{shown.length} order{shown.length === 1 ? '' : 's'}</span>
        </>
      )}
      {sel && <OrderDrawer open={open} row={sel.row} opener={sel.opener} programName={programName} onClose={() => setOpen(false)} />}
    </Panel>
  )
}

function JourneyRow({ r, chip, sel, onClick }: { r: SagunRow; chip: React.ReactNode; sel: boolean; onClick: React.MouseEventHandler<HTMLElement> }) {
  const dot = (i: number) => 'gc-dot' + (r.steps[i] ? ' on' : r.stage === 'not' && i === 1 ? ' x' : '')
  const line = (i: number) => 'gc-line' + (r.steps[i] ? ' on' : '')
  return (
    <div className={sel ? 'gc-row gc-click sel' : 'gc-row gc-click'} onClick={onClick}>
      <span className="flex min-w-0 flex-col gap-[4px]"><span className="self-start">{chip}</span><span className="text-[12px] text-[var(--k-mute)]">{dayText(r.createdAt, false)}{r.city && ` · ${title(r.city)}`}</span></span>
      <span className="gc-hide font-semibold tabular-nums">{inr(r.value)}</span>
      <span className="gc-track gc-hide" role="img" aria-label={STEP_NAMES.filter((_, i) => r.steps[i]).join(', ') || 'No step reached'}>
        <span className={dot(0)} /><span className={line(1)} /><span className={dot(1)} /><span className={line(2)} /><span className={dot(2)} /><span className={line(3)} /><span className={dot(3)} />
      </span>
      <Status tone={r.tone}>{r.status}</Status>
      <span className="gc-hide gc-mono text-[12px]">{r.card ? `••${r.card}` : '—'}</span>
    </div>
  )
}
