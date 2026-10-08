import { dayText, inr } from '@/lib/giftcards-format'
import type { Stage } from '@/lib/giftcards-format'

/** Client-safe helpers for the Saadaa Sagun orders table and the order detail drawer on /giftcards
 *  (approved spec order-detail/Main.dc.html + Phone.dc.html): badge wording, short item names, and the
 *  order timeline that merges Shopify order events with the Lister's gift_card_events. */

export type BadgeTone = 'ok' | 'warn' | 'off' | 'grey' | 'muted'
export interface Badge { text: string; tone: BadgeTone }

const words = (s: string) => { const w = s.toLowerCase().replace(/_/g, ' '); return w ? w[0].toUpperCase() + w.slice(1) : w }

/** "COD" · "Part COD" · "UPI" · "Card" · "Manual" · "Prepaid" ('' when the order has no gateway). */
export function gatewayText(names: string[]): string {
  const g = names.join(' ')
  if (!g.trim()) return ''
  if (/ppcod/i.test(g)) return 'Part COD'
  if (/cash.?on.?delivery|\bcod\b/i.test(g)) return 'COD'
  if (/upi/i.test(g)) return 'UPI'
  if (/card/i.test(g)) return 'Card'
  if (/manual/i.test(g)) return 'Manual'
  return 'Prepaid'
}
/** The meta line's payment method: "Cash on delivery", "UPI", … */
export const gatewayLong = (names: string[]) => ({ COD: 'Cash on delivery', 'Part COD': 'Part cash on delivery' } as Record<string, string>)[gatewayText(names)] ?? gatewayText(names)

const FIN: Record<string, [string, BadgeTone]> = {
  PAID: ['Paid', 'ok'], PENDING: ['Pending', 'warn'], AUTHORIZED: ['Authorized', 'warn'], PARTIALLY_PAID: ['Part paid', 'warn'],
  VOIDED: ['Voided', 'grey'], REFUNDED: ['Refunded', 'grey'], PARTIALLY_REFUNDED: ['Part refunded', 'grey'], EXPIRED: ['Expired', 'grey'],
}
/** "Voided · COD", "Paid · UPI". */
export function paymentBadge(financial: string | null, gateways: string[]): Badge {
  const [w, tone] = FIN[financial ?? ''] ?? [financial ? words(financial) : 'Unknown', 'grey' as const]
  const g = gatewayText(gateways)
  return { text: g ? `${w} · ${g}` : w, tone }
}

/** The drawer's payment chip: "COD · voided on cancel", "UPI · paid". */
export function paymentChip(financial: string | null, gateways: string[], cancelled: boolean): Badge {
  const b = paymentBadge(financial, [])
  const back = cancelled && /VOIDED|REFUNDED/.test(financial ?? '')
  return { text: `${gatewayText(gateways) || 'Payment'} · ${b.text.toLowerCase()}${back ? ' on cancel' : ''}`, tone: b.tone === 'grey' ? 'off' : b.tone }
}

const FUL: Record<string, BadgeTone> = { FULFILLED: 'ok', RESTOCKED: 'grey' }
/** "Unfulfilled", "Fulfilled", "Partially fulfilled". */
export const fulfilmentBadge = (s: string | null): Badge => ({ text: s ? words(s) : 'Unknown', tone: FUL[s ?? ''] ?? 'warn' })

/** The Card status column: Sent / Redeemed ₹x / Off · ₹x used / Not eligible / Waiting. */
export function cardBadge(r: { stage: Stage; used: number | null }): Badge {
  switch (r.stage) {
    case 'sent': return { text: 'Sent', tone: 'ok' }
    case 'used': return { text: `Redeemed ${inr(r.used ?? 0)}`, tone: 'ok' }
    case 'off': return { text: `Off · ${inr(r.used ?? 0)} used`, tone: 'off' }
    case 'not': return { text: 'Not eligible', tone: 'muted' }
    default: return { text: 'Waiting', tone: 'warn' }
  }
}

/** The drawer's status sentence from the row status: ["Card turned off", "order cancelled"]. */
export function headline(r: { stage: Stage; status: string }): [string, string] {
  const [a, ...b] = r.status.split(' · ')
  const rest = b.join(' · ')
  if (r.stage === 'off') return ['Card turned off', rest ? `order ${rest}` : '']
  if (r.stage === 'sent') return ['Card sent', 'not used yet']
  if (r.stage === 'used') return ['Card redeemed', rest]
  return [a, rest]
}

/** "nector_38d7…" → "Nector"; other codes as they are. */
export const discountLabel = (codes: string[]) => [...new Set(codes.map(c => (/^nector_/i.test(c) ? 'Nector' : c)))].join(' + ') || 'discount'

/** "Men Black 100% Full Sleeve Linen Shirt" → "Linen shirt"; the free line → "Sagun". */
export function shortName(title: string): string {
  if (/^saadaa sagun/i.test(title)) return 'Sagun'
  const w = title.replace(/\s+[-–|]\s.*$/, '').trim().split(/\s+/)
  return words(w.slice(-2).join(' '))
}
/** { count: 2, names: "Linen shirt + Sagun" } — three or more names: "Linen shirt + 2 more". */
export function itemsSummary(lines: { title: string; quantity?: number }[]): { count: number; names: string } {
  const names = [...new Set(lines.map(l => shortName(l.title)))].sort((a, b) => Number(a === 'Sagun') - Number(b === 'Sagun'))   // the free line last
  return {
    count: lines.reduce((n, l) => n + (l.quantity ?? 1), 0),
    names: names.length > 2 ? `${names[0]} + ${names.length - 1} more` : names.join(' + '),
  }
}

/** Cancel reason enum → "customer", "staff error". */
export const reasonWord = (r: string | null) => (r ? ({ STAFF: 'staff error', DECLINED: 'payment declined' } as Record<string, string>)[r] ?? r.toLowerCase().replace(/_/g, ' ') : '')

// ── Timeline ─────────────────────────────────────────────────────────────────────────────────

export interface ShopifyEvent { createdAt: string; message: string; appTitle: string | null; attributeToApp: boolean; action?: string | null }
export interface ListerEvent { created_at: string; event: string; actor: string; amount: number | string | null; meta: unknown }
export type TlKind = 'order' | 'pay' | 'truck' | 'card' | 'mail' | 'cancel' | 'off' | 'warn'
export interface TlItem { at: string; title: string; detail?: string; who: string; kind: TlKind }
export interface TlContext { placedDetail?: string; cancelDetail?: string; cardExpires?: string | null }

/** Noise in Shopify's order timeline. mail_sent lines also carry the customer's email: never shown. */
const SKIP = new Set(['confirmation_number_generated', 'mail_sent', 'sms_sent', 'confirmed', 'closed', 'note_attributes_changed'])

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }
/** Tags out, entities decoded, and any email address or phone number removed. */
export const cleanMessage = (m: string) => m
  .replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, k: string) => ENTITIES[k])
  .replace(/\S+@\S+\.\S+/g, '').replace(/\+?\d[\d\s-]{8,}\d/g, '').replace(/\(\s*\)/g, '')
  .replace(/\s+([.,])/g, '$1').replace(/\s+/g, ' ').trim()

const appName = (a: string) => (/^gokwik$/i.test(a) ? 'GoKwik' : a.replace(/ - /g, ' · '))

export function shopifyLine(e: ShopifyEvent, ctx: TlContext = {}): TlItem | null {
  const action = e.action ?? ''
  if (SKIP.has(action)) return null
  let text = cleanMessage(e.message)
  // "Codify - Order Cancel refunded 2 items." → "Refunded 2 items." (the app is in the who chip)
  if (e.appTitle && text.toLowerCase().startsWith(`${e.appTitle.toLowerCase()} `)) text = text.slice(e.appTitle.length + 1).replace(/^\w/, c => c.toUpperCase())
  if (!text) return null
  const who = e.appTitle ? appName(e.appTitle) : 'Shopify'
  if (action === 'placed') return { at: e.createdAt, title: 'Order placed', detail: ctx.placedDetail, who, kind: 'order' }
  if (action === 'cancelled') return { at: e.createdAt, title: 'Order cancelled', detail: ctx.cancelDetail, who, kind: 'cancel' }
  const kind: TlKind = /refund|restock|cancel|void/.test(action) ? 'cancel' : /fulfil|deliver|ship/.test(action) ? 'truck' : /sale|payment|capture|authori/.test(action) ? 'pay' : 'order'
  return { at: e.createdAt, title: text, who, kind }
}

const why = (r: unknown) => String(r ?? 'unknown').replace(/-/g, ' ')

export function listerLine(e: ListerEvent, ctx: TlContext = {}): TlItem | null {
  const m = (e.meta && typeof e.meta === 'object' ? e.meta : {}) as Record<string, unknown>
  const at = e.created_at, who = `Lister · ${e.actor}`, amount = Number(e.amount ?? 0)
  switch (e.event) {
    case 'issued': return { at, who, kind: 'card', title: `Gift card ••${m.last ?? ''} created`, detail: `${inr(amount)}${ctx.cardExpires ? ` · valid till ${dayText(ctx.cardExpires)}` : ''}` }
    case 'emailed': return { at, who: 'Shopify', kind: 'mail', title: 'Email sent', detail: 'Gift card email to the customer' }
    case 'revoked': return { at, who, kind: 'off', title: 'Card turned off', detail: `Order ${why(m.reason)} · ${inr(Number(m.used ?? 0))} used · reason written on the card` }
    case 'failed': return { at, who, kind: 'warn', title: 'Card not made', detail: `${why(m.reason)}${m.error ? ` · ${String(m.error)}` : ''}` }
    case 'skipped': return { at, who, kind: 'warn', title: 'Card skipped', detail: why(m.reason) }
    case 'redeemed': return { at, who: 'Customer', kind: 'card', title: `Card used · ${inr(amount)}`, detail: m.to != null ? `Balance now ${inr(Number(m.to))}` : undefined }
    case 'balance_changed': return { at, who, kind: 'card', title: `Card balance up ${inr(amount)}` }
    case 'expired': return { at, who, kind: 'off', title: 'Card expired' }
    default: return null   // 'claimed' is the ledger lock, not a step anyone sees
  }
}

/** Shopify order events + Lister events, oldest first (Shopify first on a tie). */
export function buildTimeline(shop: ShopifyEvent[], lister: ListerEvent[], ctx: TlContext = {}): TlItem[] {
  return [...shop.map(e => shopifyLine(e, ctx)), ...lister.map(e => listerLine(e, ctx))]
    .filter((x): x is TlItem => !!x)
    .map((x, i) => [x, i] as const)
    .sort((a, b) => Date.parse(a[0].at) - Date.parse(b[0].at) || a[1] - b[1])
    .map(([x]) => x)
}

/** Times for the drawer's 4-step journey, from the Lister events: delivered = the ledger claim (made when
 *  the order is tagged Delivered), emailed, and the last step = redeemed or turned off. */
export function journeyTimes(lister: ListerEvent[]): { delivered: string | null; emailed: string | null; redeemed: string | null; off: string | null } {
  const first = (k: string) => lister.find(e => e.event === k)?.created_at ?? null
  return { delivered: first('claimed'), emailed: first('emailed') ?? first('issued'), redeemed: first('redeemed'), off: first('revoked') }
}

// ── The drawer's data (GET /api/giftcards/order) ─────────────────────────────────────────────

export interface OrderItem { title: string; variant: string | null; sku: string | null; quantity: number; price: number; image: string | null; sagun: boolean }
export interface OrderCard { id: string; last4: string; initial: number; balance: number; expiresOn: string | null; enabled: boolean; note: string | null }
export interface OrderDetail {
  id: string
  name: string
  createdAt: string
  cancelledAt: string | null
  cancelReason: string | null
  financial: string | null
  gateways: string[]
  source: string | null
  city: string | null
  province: string | null
  items: OrderItem[]
  /** Lines at their price before discounts × quantity ordered. */
  subtotal: number
  discounts: { label: string; amount: number | null; pct: number | null }[]
  shipping: number
  total: number
  /** The value the program checks (orderValue; original quantities once the order is cancelled). */
  orderValue: number
  minOrderValue: number
  cardValue: number
  card: OrderCard | null
  journey: ReturnType<typeof journeyTimes>
  timeline: TlItem[]
  /** Lister events could not be read (DB off or failing): the timeline shows Shopify's side only. */
  listerOff: boolean
}
