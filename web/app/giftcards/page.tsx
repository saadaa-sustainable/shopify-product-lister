'use client'

import { useCallback, useEffect, useState } from 'react'
import { Glyph, IdChip, PageHero, Panel, Status, type GlyphKind } from '@/components/kit'
import CardFace from '@/components/giftcards/CardFace'
import ProgramForm from '@/components/giftcards/ProgramForm'
import Skeleton from '@/components/ui/Skeleton'
import { STAGES, dayText, inr, monthText, offersText, sendAfterText, todayIST, triggerText, type Stage } from '@/lib/giftcards-format'
import type { GiftCardRow, GiftCardsData, SagunRow } from '@/lib/giftcards'
import type { GiftCardProgram } from '@/lib/lister-db'

/** Gift cards (approved spec gc-canvas/Main.dc.html): programs that send Shopify gift cards on
 *  their own, the Saadaa Sagun orders on their way to a card, and every card on the store.
 *  Data: GET /api/giftcards; "New program" / "Edit program" save through POST / PATCH /api/giftcards
 *  (gift_card_programs). Only Saadaa Sagun has a nightly flow so far; other programs are config only. */

const SAGUN = 'saadaa_sagun'
const PROG_TONE = { live: 'ok', draft: 'warn', paused: 'warn', archived: 'muted' } as const
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const days = (d: number | null) => (d ? `${d} days` : 'No expiry')

const EMPTY: Record<Stage | 'all', [string, string]> = {
  all: ['No Sagun orders yet', 'Orders with the free Saadaa Sagun line show here, from order to redemption.'],
  wait: ['No orders on the way', 'Orders with the Sagun line wait here until they are delivered.'],
  sent: ['No cards sent yet', 'The first cards go out once the offer opens to all products and the program is live.'],
  used: ['Nothing redeemed yet', 'A card moves here when the customer uses it at checkout.'],
  off: ['Nothing turned off', 'Cards whose order was cancelled or refunded after sending show here.'],
  not: ['Nothing here', 'Cancelled or refunded orders with the Sagun line show here.'],
}
const STEP_NAMES = ['Order', 'Delivered', 'Emailed', 'Redeemed']
const CARD_TONE = { active: 'ok', off: 'muted', expired: 'muted' } as const
const CARD_WORD = { active: 'Active', off: 'Off', expired: 'Expired' } as const

const title = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
const validity = (c: GiftCardRow) => (c.expiresOn ? `Till ${dayText(c.expiresOn, false)}` : 'No expiry')

interface DryRun { issued: unknown[]; revoked: unknown[]; sagunOrders: number; program?: { status: string }; errors?: string[]; error?: string }

export default function GiftCardsPage() {
  const [data, setData] = useState<GiftCardsData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [prog, setProg] = useState<string>('sagun')   // 'sagun' | 'manual' | another program's slug
  const [form, setForm] = useState<{ program: GiftCardProgram | null } | null>(null)
  const [lane, setLane] = useState<Stage | 'all'>('all')
  const [dry, setDry] = useState<{ busy: boolean; text?: string; bad?: boolean }>({ busy: false })

  const load = useCallback(async () => {
    setError(null)
    try {
      const r = await fetch('/api/giftcards', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`)
      setData(j)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => { load() }, [load])

  // GET is always a dry run: what tonight's job WOULD send / turn off. Writes nothing.
  async function dryRun() {
    setProg('sagun')
    setDry({ busy: true })
    try {
      const r = await fetch('/api/cron/sagun-gift-cards', { cache: 'no-store' })
      const j: DryRun = await r.json()
      if (!r.ok && !j.issued) throw new Error(j.error ?? `HTTP ${r.status}`)
      const n = (x: number, w: string) => `${x} ${w}${x === 1 ? '' : 's'}`
      setDry({
        busy: false, bad: !!j.errors?.length,
        text: `Dry run: would send ${n(j.issued.length, 'card')} and turn off ${j.revoked.length} · ${n(j.sagunOrders, 'delivered Sagun order')} in the last 7 days${j.program && j.program.status !== 'live' ? ` · program is ${j.program.status}: tonight's run holds them` : ''}${j.errors?.length ? ` · ${j.errors.join('; ')}` : ''}`,
      })
    } catch (e) {
      setDry({ busy: false, bad: true, text: `Dry run failed: ${e instanceof Error ? e.message : e}` })
    }
  }

  if (error) {
    return (
      <Panel title="Gift cards could not load" glyph="alert" actions={<button type="button" className="k-btn" onClick={load}>Try again</button>}>
        <Status tone="bad">{error}</Status>
      </Panel>
    )
  }
  if (!data) {
    return (
      <div className="grid gap-5" aria-busy="true" aria-label="Loading gift cards">
        <Skeleton height="300px" borderRadius="26px" />
        <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map(i => <Skeleton key={i} height="300px" borderRadius="22px" />)}</div>
        <Skeleton height="420px" borderRadius="22px" />
      </div>
    )
  }

  const { cards, totals, sagun, checks, program, programs, dbOn } = data
  const sagunRow = programs.find(p => p.slug === SAGUN) ?? null
  const others = programs.filter(p => p.slug !== SAGUN)
  const other = others.find(p => p.slug === prog) ?? null
  const formOff = dbOn ? {} : { disabled: true, title: 'The Lister database is not configured' }
  const manual = cards.filter(c => c.program === 'Manual')
  const manualActive = manual.filter(c => c.status === 'active')
  const newestManual = manual[0] ?? null                                  // API sorts newest first
  const heroManual = manualActive[0] ?? newestManual
  const lastSagun = cards.find(c => c.program === program.name)
  const sagunCode = `•••• •••• ${lastSagun?.last4 ?? '••••'}`
  const ready = checks.filter(c => c.ok).length
  const live = program.status === 'live'
  const values = manual.map(c => c.initial)
  const oldest = manual.at(-1)
  const shown = sagun.rows.filter(r => lane === 'all' || r.stage === lane)
  const expiry = program.validDays ? dayText(todayIST(new Date(Date.now() + program.validDays * 86_400_000))) : null
  const value = inr(program.value)

  const journey: [GlyphKind, string, string, string][] = [
    ['box', program.trigger, 'GoKwik adds the free Saadaa Sagun line to the cart', String(sagun.counts.all)],
    ['moon', 'Waits for delivery', 'Order tagged Delivered and Shopify shows it delivered', String(sagun.counts.wait)],
    ['spark', 'Card is made', `${value} Shopify gift card for that customer, ${program.validDays ? `valid ${program.validDays} days` : 'no expiry'}`, String(sagun.cardsMade)],
    ['people', 'Customer gets the email', 'Shopify sends its gift card email with the code', String(sagun.cardsMade)],
    ['check', 'Redeemed at checkout', 'Code goes in the Gift Card box at GoKwik checkout', inr(sagun.redeemed)],
    ['key', 'Turned off on refund', 'Cancel or refund after sending turns the card off', String(sagun.counts.off)],
  ]

  return (
    <div className="gc-page">
      <PageHero
        glyph="box"
        kicker="Customers · Gift cards"
        title="Gift cards"
        text="Programs that send Shopify gift cards on their own, and every card already on the store in one place."
        actions={<>
          <div className="gc-sum">
            <span><b>{Math.max(programs.length, 1)}</b> program{programs.length === 1 ? '' : 's'}{live ? '' : ` (Sagun ${program.status})`}</span>
            <span><b>{totals.count}</b> cards on the store</span>
            <span><b>{totals.active}</b> active</span>
            <span><b>{inr(Math.round(totals.unspent))}</b> unspent</span>
          </div>
          <button type="button" className="k-btn k-btn--y" onClick={() => setForm({ program: null })} {...formOff}>+ New program</button>
          <button type="button" className="k-btn" onClick={dryRun} disabled={dry.busy}>{dry.busy ? 'Running…' : 'Dry run all'}</button>
        </>}
        art={
          <div className="gc-wallet" role="img" aria-label={`Gift card faces: a manual Saadaa card, an empty slot for the next program, and the ${value} Saadaa Sagun card in front`}>
            <span className="gc-desk gc-rise" style={{ position: 'absolute', left: 0, top: 8 }}>
              <CardFace variant="manual" size={14} value={heroManual ? inr(heroManual.initial) : 'Any ₹'} name="Manual card"
                code={`•••• ${heroManual?.last4 ?? '••••'}`} validity={heroManual ? validity(heroManual) : 'No expiry'} />
            </span>
            <span className="gc-desk gc-slot gc-rise" style={{ left: 104, top: 34, width: 280, height: 175, animationDelay: '90ms' }}>
              <span className="flex flex-col items-center gap-1.5 text-[var(--k-brown)]">
                <span className="text-[24px] font-light">+</span>
                <span className="text-[11.5px] font-extrabold tracking-[.1em]">NEXT PROGRAM</span>
              </span>
            </span>
            <span className="gc-front gc-rise" style={{ position: 'absolute', left: 206, top: 58, animationDelay: '180ms' }}>
              <CardFace size={15} value={value} name={program.name} code={sagunCode} validity={days(program.validDays)} />
            </span>
          </div>
        }
      />

      {/* ── Programs ── */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-3"><h2 className="gc-h2">Programs</h2><span className="k-ps">Each program decides who gets a card, how much, and when</span></div>
        <div className="gc-shelf">
          <button type="button" className={prog === 'sagun' ? 'gc-prog on' : 'gc-prog'} aria-pressed={prog === 'sagun'} onClick={() => setProg('sagun')}>
            <span className="gc-stage"><CardFace size={10} value={value} name={program.name} code={sagunCode} validity={days(program.validDays)} /></span>
            <span className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between gap-2"><b className="text-[16px]">{program.name}</b>
                <Status tone={PROG_TONE[program.status as keyof typeof PROG_TONE] ?? 'warn'}>{live ? 'Live' : `${cap(program.status)} · ${ready} of ${checks.length} ready`}</Status></span>
              <span className="k-ps">{value} · {program.trigger.toLowerCase()}, {program.sendAfter.toLowerCase()}</span>
              <span className="gc-chips"><span className="gc-chip y">{value}</span><span className="gc-chip">{program.trigger}</span><span className="gc-chip">{program.sendAfter}</span><span className="gc-chip">{days(program.validDays)}</span></span>
              <span className="mt-1 flex gap-[18px] text-[12.5px] text-[var(--k-mute)]"><span><b className="text-[var(--k-ink)]">{sagun.cardsMade}</b> sent</span><span><b className="text-[var(--k-ink)]">{inr(sagun.redeemed)}</b> redeemed</span></span>
            </span>
          </button>
          {others.map(p => (
            <button key={p.slug} type="button" className={prog === p.slug ? 'gc-prog on' : 'gc-prog'} aria-pressed={prog === p.slug} onClick={() => setProg(p.slug)}>
              <span className="gc-stage"><CardFace size={10} variant={faceOf(p)} value={inr(Number(p.card_value))} name={p.name} code="•••• •••• ••••" validity={days(p.validity_days)} /></span>
              <span className="flex flex-col gap-1.5">
                <span className="flex items-center justify-between gap-2"><b className="text-[16px]">{p.name}</b><Status tone={PROG_TONE[p.status as keyof typeof PROG_TONE] ?? 'warn'}>{cap(p.status)}</Status></span>
                <span className="gc-chips"><span className="gc-chip y">{inr(Number(p.card_value))}</span><span className="gc-chip">{triggerText(p)}</span><span className="gc-chip">{sendAfterText(p.send_after)}</span></span>
              </span>
            </button>
          ))}
          <button type="button" className={prog === 'manual' ? 'gc-prog on' : 'gc-prog'} aria-pressed={prog === 'manual'} onClick={() => setProg('manual')}>
            <span className="gc-stage"><CardFace variant="manual" size={10} value="Any ₹" name="Manual card" code={`•••• ${newestManual?.last4 ?? '••••'}`} validity="No expiry" /></span>
            <span className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between gap-2"><b className="text-[16px]">Manual cards</b><Status tone="ok">{manualActive.length} active</Status></span>
              <span className="k-ps">Made by hand in Shopify admin, any value</span>
              <span className="gc-chips">
                <span className="gc-chip">{manual.length} cards</span>
                {values.length > 0 && <span className="gc-chip">{inr(Math.min(...values))} – {inr(Math.max(...values))}</span>}
                {oldest && <span className="gc-chip">Since {monthText(oldest.createdAt)}</span>}
              </span>
              <span className="mt-1 flex gap-[18px] text-[12.5px] text-[var(--k-mute)]">
                <span><b className="text-[var(--k-ink)]">{inr(Math.round(manualActive.reduce((s, c) => s + c.balance, 0)))}</b> unspent</span>
                <span><b className="text-[var(--k-ink)]">{manual.filter(c => c.status === 'off').length}</b> turned off</span>
              </span>
            </span>
          </button>
          <button type="button" className="gc-prog gc-prog--new text-left" onClick={() => setForm({ program: null })} {...formOff}>
            <span className="gc-stage !bg-transparent border border-dashed border-[var(--k-line)]">
              <span className="flex flex-col items-center gap-1.5 text-[var(--k-brown)]">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-[14px] border border-[color-mix(in_srgb,var(--k-y-line)_60%,var(--k-line))] bg-[var(--k-cream-3)] text-[24px] font-light">+</span>
                <b className="text-[13px]">New gift card program</b>
              </span>
            </span>
            <span className="flex flex-col gap-2">
              <span className="k-cap">Send a card when</span>
              <span className="gc-chips"><span className="gc-chip">Order over a value</span><span className="gc-chip">Order delivered</span><span className="gc-chip">Product in order</span><span className="gc-chip">One-off batch</span></span>
              <span className="k-cap mt-1">Value</span>
              <span className="gc-chips"><span className="gc-chip">₹250</span><span className="gc-chip">₹500</span><span className="gc-chip">₹1,000</span><span className="gc-chip">Custom</span></span>
            </span>
          </button>
        </div>
      </section>

      {prog === 'sagun' ? <>
        {/* ── Saadaa Sagun program ── */}
        <Panel className="flex flex-col gap-[18px]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="k-cap">Program</span><h2 className="gc-h2 flex-[1_1_200px]">{program.name}</h2>
            <button type="button" className="k-btn" onClick={() => setForm({ program: sagunRow })} disabled={!sagunRow} title={sagunRow ? undefined : 'The program row could not be read from the Lister database'}>Edit program</button>
            <button type="button" className="k-btn" onClick={dryRun} disabled={dry.busy}>{dry.busy ? 'Running…' : 'Dry run'}</button>
          </div>
          {dry.text && <div role="status"><Status tone={dry.bad ? 'bad' : 'info'}>{dry.text}</Status></div>}
          <div className="gc-detail">
            <div className="flex flex-col gap-3.5">
              <div className="gc-big"><CardFace size={17} value={value} name={program.name} code={sagunCode} validity={days(program.validDays)} label={`${value} ${program.name} gift card, valid ${program.validDays} days`} /></div>
              <div className="flex flex-col gap-2"><span className="k-cap">Value</span><span className="gc-seg"><span className="on">{value}</span><span title="Coming soon">+ add a value</span></span></div>
              <div className="flex flex-wrap gap-6">
                <span className="flex flex-col gap-1"><span className="k-cap">Valid for</span><b className="text-[15px]">{days(program.validDays)}</b></span>
                <span className="flex flex-col gap-1"><span className="k-cap">Other offers</span><b className="text-[15px]">{program.offersText}</b><Status tone="warn">{program.offersNote}</Status></span>
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <ol className="gc-journey m-0 list-none" aria-label="How a Sagun card travels">
                {journey.map(([g, t, d, n], i) => (
                  <li key={t} className="gc-step" style={{ '--i': i } as React.CSSProperties}>
                    <span className="gc-node"><Glyph kind={g} size={20} /></span>
                    <span className="flex flex-col gap-0.5 pt-0.5"><b className="text-[14px]">{t}</b><span className="k-ps">{d}</span></span>
                    <span className="mt-1"><IdChip>{n}</IdChip></span>
                  </li>
                ))}
              </ol>
              <div className="gc-ready">
                <span className="flex flex-col items-center gap-1">
                  <svg width="72" height="72" viewBox="0 0 40 40" aria-hidden="true">
                    <circle cx="20" cy="20" r="15.9" fill="none" stroke="var(--k-ring-track)" strokeWidth="3.4" />
                    {ready > 0 && <circle className="gc-ring" cx="20" cy="20" r="15.9" fill="none" stroke="#F0C61E" strokeWidth="3.4" strokeLinecap="round" pathLength={100} strokeDasharray={`${(ready / checks.length) * 100} 100`} transform="rotate(-90 20 20)" />}
                  </svg>
                  <b className="text-[13px]">{ready} of {checks.length}</b>
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="k-cap mb-1">Before it goes live</span>
                  {checks.map(c => (
                    <span key={c.t} className="gc-check">
                      <span className={c.ok ? 'gc-tick ok' : 'gc-tick'} aria-label={c.ok ? 'Done' : 'Not yet'} role="img">
                        {c.ok && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--k-green)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                      </span>
                      <span><b>{c.t}</b> <span className="k-ps">· {c.d}</span></span>
                    </span>
                  ))}
                </span>
              </div>
            </div>
          </div>
        </Panel>

        {/* ── Sagun orders ── */}
        <Panel className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-3"><h2 className="gc-h2 flex-[1_1_240px]">Saadaa Sagun orders</h2><span className="k-ps">Every order with the Sagun line, from order to redemption</span></div>
          <div className="gc-lanes" role="tablist" aria-label="Stage">
            {STAGES.map(s => (
              <button key={s.id} type="button" role="tab" aria-selected={lane === s.id} className={lane === s.id ? 'on' : ''} onClick={() => setLane(s.id)}>
                {s.label} <b>{sagun.counts[s.id]}</b>
              </button>
            ))}
          </div>
          <div className="gc-box">
            <div className="gc-row gc-row--head"><span>Order</span><span>Value</span><span>Order · delivered · emailed · redeemed</span><span>Status</span><span>Card</span></div>
            {shown.map(r => <OrderRow key={r.orderId} r={r} />)}
            {shown.length === 0 && (
              <div className="flex flex-col items-center gap-2.5 px-[18px] py-8 text-center">
                <span className="gc-empty-card" aria-hidden="true" />
                <b className="text-[14px]">{EMPTY[lane][0]}</b>
                <span className="k-ps max-w-[46ch]">{EMPTY[lane][1]}</span>
              </div>
            )}
          </div>
        </Panel>
      </> : other ? (
        <Panel className="flex flex-col gap-[18px]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="k-cap">Program</span><h2 className="gc-h2 flex-[1_1_200px]">{other.name}</h2>
            <Status tone={PROG_TONE[other.status as keyof typeof PROG_TONE] ?? 'warn'}>{cap(other.status)}</Status>
            <button type="button" className="k-btn" onClick={() => setForm({ program: other })}>Edit program</button>
          </div>
          <div className="gc-detail">
            <div className="gc-big"><CardFace size={17} variant={faceOf(other)} value={inr(Number(other.card_value))} name={other.name} code="•••• •••• ••••" validity={days(other.validity_days)} label={`${inr(Number(other.card_value))} ${other.name} gift card`} /></div>
            <div className="gc-tiles !grid-cols-2 content-start">
              <span className="gc-tile"><span className="k-cap">Send a card when</span><b>{triggerText(other)}</b></span>
              <span className="gc-tile"><span className="k-cap">Goes out</span><b>{sendAfterText(other.send_after)}</b></span>
              <span className="gc-tile"><span className="k-cap">Valid for</span><b>{days(other.validity_days)}</b></span>
              <span className="gc-tile"><span className="k-cap">Other offers</span><b>{offersText(other.combine_with_offers)}</b></span>
              <span className="gc-tile"><span className="k-cap">Email</span><b>{other.notify_customer ? 'Shopify gift card email' : 'Not sent'}</b></span>
              <span className="gc-tile"><span className="k-cap">Card note</span><b className="break-words">{other.note_prefix}…</b></span>
            </div>
          </div>
          <Status tone="info">Saved as a program. Only Saadaa Sagun sends cards on its own so far; this one needs its nightly flow before it can.</Status>
        </Panel>
      ) : (
        <Panel className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-3"><span className="k-cap">Program</span><h2 className="gc-h2 flex-[1_1_200px]">Manual cards</h2><span className="k-ps">No automation: made by hand in Shopify admin → Gift cards</span></div>
          <div className="gc-tiles">
            <span className="gc-tile"><span className="k-cap">Active</span><span className="gc-num">{manualActive.length}</span><span className="k-ps">of {manual.length} cards</span></span>
            <span className="gc-tile"><span className="k-cap">Unspent</span><span className="gc-num">{inr(Math.round(manualActive.reduce((s, c) => s + c.balance, 0)))}</span><span className="k-ps">on active cards</span></span>
            <span className="gc-tile"><span className="k-cap">Newest</span><span className="gc-num">{newestManual ? dayText(newestManual.createdAt, false) : '—'}</span>
              <span className="k-ps">{newestManual ? `${newestManual.note ? newestManual.note.slice(0, 40) : 'No note'}${newestManual.status === 'off' ? ', now off' : ''}` : 'No manual cards'}</span></span>
          </div>
        </Panel>
      )}

      <div className="flex flex-wrap items-stretch gap-5">
        {/* ── Email preview ── */}
        <Panel className="flex flex-[1_1_340px] flex-col gap-3.5">
          <div className="flex flex-col gap-0.5"><h2 className="gc-h2">What the customer gets</h2><span className="k-ps">Shopify’s gift card email, sent the moment the card is made</span></div>
          <div className="gc-mail">
            <div className="flex items-center justify-between border-b border-[var(--k-line-4)] px-[18px] py-3.5"><span className="text-[12.5px] font-extrabold tracking-[.18em]">सादा | SAADAA</span><span className="k-ps">to the customer’s email</span></div>
            <div className="gc-mail-body">
              <span className="text-[17px] font-extrabold tracking-[-.01em]">Your {value} gift card is here</span>
              <CardFace size={12} value={value} name={program.name} code="•••• •••• ••••" validity={days(program.validDays)} />
              <span className="gc-code">•••• •••• •••• ••••</span>
              <span className="k-ps">Use it in the Gift Card box at checkout{expiry ? ` · valid till ${expiry}` : ''}</span>
            </div>
          </div>
        </Panel>

        {/* ── Every card ── */}
        <Panel className="flex min-w-0 flex-[2_1_520px] flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-3"><h2 className="gc-h2 flex-[1_1_200px]">Every card on the store</h2><span className="k-ps">{totals.count} cards · {totals.active} active · {inr(Math.round(totals.unspent))} unspent</span></div>
          <div className="gc-list">
            {cards.map(c => (
              <div key={c.id} title={c.note ?? undefined}>
                <span><span className="gc-mono">••{c.last4}</span> · {c.program}</span>
                <b className="tabular-nums">{inr(c.balance)}</b>
                <span className="k-ps">{dayText(c.createdAt)} · expires {c.expiresOn ? dayText(c.expiresOn) : 'never'}</span>
                <Status tone={CARD_TONE[c.status]}>{CARD_WORD[c.status]}</Status>
              </div>
            ))}
          </div>
          <div className="gc-tbl-wrap overflow-x-auto rounded-2xl border border-[var(--k-line-2)]">
            <table className="gc-tbl">
              <thead><tr><th>Card</th><th>Program</th><th>Created</th><th>Value</th><th>Balance</th><th>Expires</th><th>Status</th></tr></thead>
              <tbody>
                {cards.map(c => (
                  <tr key={c.id} title={c.note ?? undefined}>
                    <td className="gc-mono">••{c.last4}</td><td>{c.program}</td><td>{dayText(c.createdAt)}</td><td>{inr(c.initial)}</td>
                    <td className="font-bold">{inr(c.balance)}</td><td>{c.expiresOn ? dayText(c.expiresOn) : 'Never'}</td>
                    <td><Status tone={CARD_TONE[c.status]}>{CARD_WORD[c.status]}</Status></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {cards.length === 0 && <Status tone="muted">No gift cards on the store yet</Status>}
        </Panel>
      </div>
      {form && (
        <ProgramForm open program={form.program} onClose={() => setForm(null)}
          onSaved={() => { const slug = form.program?.slug; setForm(null); if (slug && slug !== SAGUN) setProg(slug); load() }} />
      )}
    </div>
  )
}

const faceOf = (p: GiftCardProgram) => ((p.design as { face?: string } | null)?.face === 'cream' ? 'manual' : 'sagun')

function OrderRow({ r }: { r: SagunRow }) {
  const dot = (i: number) => 'gc-dot' + (r.steps[i] ? ' on' : r.stage === 'not' && i === 1 ? ' x' : '')
  const line = (i: number) => 'gc-line' + (r.steps[i] ? ' on' : '')
  return (
    <div className="gc-row">
      <span className="flex min-w-0 flex-col gap-[3px]"><span className="self-start"><IdChip>{r.order}</IdChip></span><span className="text-[12px] text-[var(--k-mute)]">{dayText(r.createdAt, false)}{r.city && ` · ${title(r.city)}`}</span></span>
      <span className="gc-hide font-bold tabular-nums">{inr(r.value)}</span>
      <span className="gc-track gc-hide" role="img" aria-label={STEP_NAMES.filter((_, i) => r.steps[i]).join(', ') || 'No step reached'}>
        <span className={dot(0)} /><span className={line(1)} /><span className={dot(1)} /><span className={line(2)} /><span className={dot(2)} /><span className={line(3)} /><span className={dot(3)} />
      </span>
      <Status tone={r.tone}>{r.status}</Status>
      <span className="gc-hide gc-mono text-[12px]">{r.card ? `••${r.card}` : '—'}</span>
    </div>
  )
}
