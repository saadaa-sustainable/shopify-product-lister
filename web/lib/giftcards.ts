import type { ShopifyClient } from '@/lib/shopify-client'
import { listerDbEnabled, listGiftCardEvents, listGiftCardOrders, listPrograms, type GiftCardOrder, type GiftCardProgram } from '@/lib/lister-db'
import {
  AMOUNT, DELIVERED_TAG, PROGRAM, REVOKED_TAG, SAGUN_PRODUCT_IDS, SAGUN_START, SENT_TAG, VALID_DAYS,
  hasSagunLine, issueDecision, loadSagunConfig, orderValue, SAGUN_FALLBACK, type SagunOrder, type SkipReason,
} from '@/lib/sagun-gift-cards'
import { CARD_FIELDS, programForNote, type RawCard } from '@/lib/gift-card-sync'
import { inr, offersText, sendAfterText, todayIST, triggerText, type Stage } from '@/lib/giftcards-format'
import {
  buildTimeline, discountLabel, gatewayLong, itemsSummary, journeyTimes, reasonWord, type OrderDetail, type ShopifyEvent,
} from '@/lib/giftcards-order'

/** Gift cards page (/giftcards, GET /api/giftcards): every Shopify gift card with the program that made
 *  it, plus every order carrying the Saadaa Sagun line and where it is on the way to a card. Programs
 *  come from gift_card_programs (SAGUN_PROGRAM when the Lister DB is off). Writes: POST/PATCH programs. */

/** A program's name, or 'Manual'. */
export type Program = string
export type CardStatus = 'active' | 'off' | 'expired'

export interface GiftCardRow {
  id: string
  last4: string
  initial: number
  balance: number
  expiresOn: string | null
  enabled: boolean
  createdAt: string
  customerId: string | null
  note: string | null
  program: Program
  status: CardStatus
}

export interface CardTotals { count: number; active: number; unspent: number; off: number }

/** The Saadaa Sagun program as the page shows it: built from its gift_card_programs row; this constant
 *  is the fallback when the Lister DB is off or the read failed. */
export const SAGUN_PROGRAM = {
  name: 'Saadaa Sagun',
  status: 'live',
  value: Number(AMOUNT),
  validDays: VALID_DAYS as number | null,
  trigger: 'Order ₹1,499+',
  sendAfter: 'After delivery',
  combineWithOffers: false,
  offersText: 'Not with GET2 or points',
  offersNote: 'Needs a GoKwik setting',
  /** Readiness items Lister cannot check itself; `scope` and `flow` are filled in by readiness(). */
  checks: {
    scope: { t: 'Gift card access', ok: 'added 7 Oct', no: 'needs the write_gift_cards scope' },
    gokwik: { t: 'GoKwik takes gift cards', ok: true, d: 'tested 7 Oct, ₹500 applied' },
    allProducts: { t: 'Offer on all products', ok: false, d: 'still the test shirt only' },
    notShipped: { t: 'Sagun line not shipped', ok: false, d: 'marked to ship today' },
    flow: { t: 'Program live', ok: 'set live in Lister', no: 'set it live in Edit program' },
  },
}
export type SagunProgramView = typeof SAGUN_PROGRAM

export function sagunView(p: GiftCardProgram | null | undefined): SagunProgramView {
  if (!p) return SAGUN_PROGRAM
  return {
    ...SAGUN_PROGRAM, name: p.name, status: p.status, value: Number(p.card_value), validDays: p.validity_days,
    trigger: triggerText(p), sendAfter: sendAfterText(p.send_after), combineWithOffers: p.combine_with_offers, offersText: offersText(p.combine_with_offers),
  }
}

export interface Check { ok: boolean; t: string; d: string }

export function readiness(scopes: string[], status = 'draft'): Check[] {
  const c = SAGUN_PROGRAM.checks
  const scope = scopes.includes('write_gift_cards')
  const live = status === 'live'
  return [
    { ok: scope, t: c.scope.t, d: scope ? c.scope.ok : c.scope.no },
    { ok: c.gokwik.ok, t: c.gokwik.t, d: c.gokwik.d },
    { ok: c.allProducts.ok, t: c.allProducts.t, d: c.allProducts.d },
    { ok: c.notShipped.ok, t: c.notShipped.t, d: c.notShipped.d },
    { ok: live, t: c.flow.t, d: live ? c.flow.ok : `${status} · ${c.flow.no}` },
  ]
}

type ProgramRef = Pick<GiftCardProgram, 'id' | 'name' | 'note_prefix'>
const SAGUN_REF: ProgramRef = { id: '', name: 'Saadaa Sagun', note_prefix: 'Saadaa Sagun' }

/** A program's cards carry a note starting with its note_prefix ("Saadaa Sagun ₹500 for order #…"). */
export const programOf = (note: string | null | undefined, programs: ProgramRef[] = [SAGUN_REF]): Program =>
  programForNote(note, programs)?.name ?? 'Manual'

export function cardStatus(c: { enabled: boolean; expiresOn: string | null }, today: string): CardStatus {
  if (!c.enabled) return 'off'
  return c.expiresOn && c.expiresOn < today ? 'expired' : 'active'
}

export function totals(cards: GiftCardRow[]): CardTotals {
  const active = cards.filter(c => c.status === 'active')
  return {
    count: cards.length,
    active: active.length,
    unspent: Math.round(active.reduce((s, c) => s + c.balance, 0) * 100) / 100,
    off: cards.filter(c => c.status === 'off').length,
  }
}

// ── Sagun orders ─────────────────────────────────────────────────────────────────────────────

type Money = { shopMoney: { amount: string } }
export interface SagunListOrder extends SagunOrder {
  createdAt: string
  shippingAddress: { city: string | null; province?: string | null } | null
  totalPriceSet: Money
  // the Orders table's columns (optional: older fixtures and the nightly's query leave them out)
  cancelReason?: string | null
  displayFulfillmentStatus?: string | null
  paymentGatewayNames?: string[]
  totalDiscountsSet?: Money
  discountCodes?: string[]
  customer: { id: string; displayName?: string | null } | null
  lineItems: { nodes: (SagunOrder['lineItems']['nodes'][number] & { quantity?: number; variantTitle?: string | null; sku?: string | null })[] }
}

export type Tone = 'ok' | 'warn' | 'muted'
export interface SagunRow {
  order: string
  orderId: string
  createdAt: string
  city: string
  value: number
  stage: Stage
  status: string
  tone: Tone
  /** Order · delivered · emailed · redeemed. */
  steps: [boolean, boolean, boolean, boolean]
  card: string | null
  // ── Orders table
  customer: string | null
  province: string
  financial: string | null
  fulfillment: string | null
  gateways: string[]
  cancelledAt: string | null
  cancelReason: string | null
  discount: number
  discountLabel: string
  items: number
  itemNames: string
  /** When the order was tagged Delivered, as far as the ledger knows (its claim). */
  deliveredAt: string | null
  /** When Shopify emailed the card (the ledger's issue time once notified, else the card's creation). */
  emailedAt: string | null
  cardValue: number | null
  /** ₹ spent from the card (before it was turned off, for 'off'). */
  used: number | null
}

/** A cancelled order whose money went back reads "refunded"; one that never paid (VOIDED, COD) "cancelled". */
const offWhy = (o: SagunOrder) => (/REFUNDED/.test(o.displayFinancialStatus ?? '') ? 'refunded' : 'cancelled')
const NOT_WHY: Partial<Record<SkipReason, (o: SagunOrder) => string>> = { cancelled: offWhy, refunded: offWhy, 'no-customer': () => 'no customer', 'below-min-order': o => `order ${inr(orderValue(o))}, under the minimum` }

/** A ledger row still 'issuing' after this long lost its giftCardCreate reply: the card may exist. */
const ISSUING_STALE_MS = 3_600_000

/** Where an order with the Sagun line stands. `cards` = the store's gift cards by id; `issue` = its
 *  gift_card_orders row when the Lister DB has one (it wins over the order tags, which can lag or fail). */
export function sagunStage(o: SagunListOrder, cards: Map<string, GiftCardRow>, issue?: GiftCardOrder | null, now = new Date(), minOrderValue = 0): SagunRow {
  const cardId = o.metafield?.value ?? issue?.gift_card_gid ?? null
  const card = cardId ? cards.get(cardId) ?? null : null
  const delivered = o.tags.includes(DELIVERED_TAG) && o.fulfillments.some(f => f.displayStatus === 'DELIVERED')
  const used = !!card && card.balance < card.initial
  const items = itemsSummary(o.lineItems.nodes)
  const base = {
    order: o.name, orderId: o.id, createdAt: o.createdAt, city: o.shippingAddress?.city ?? '',
    value: Number(o.totalPriceSet.shopMoney.amount), card: card ? card.last4 : null,
    customer: o.customer?.displayName ?? null, province: o.shippingAddress?.province ?? '',
    financial: o.displayFinancialStatus, fulfillment: o.displayFulfillmentStatus ?? null, gateways: o.paymentGatewayNames ?? [],
    cancelledAt: o.cancelledAt, cancelReason: o.cancelReason ?? null,
    discount: Number(o.totalDiscountsSet?.shopMoney.amount ?? 0), discountLabel: discountLabel(o.discountCodes ?? []),
    items: items.count, itemNames: items.names,
    deliveredAt: issue?.claimed_at ?? null,
    emailedAt: issue?.notified ? issue.issued_at : card?.createdAt ?? null,
    cardValue: card?.initial ?? (issue ? Number(issue.amount) : null),
    used: card ? Math.max(0, card.initial - card.balance) : issue?.used_before_revoke != null ? Number(issue.used_before_revoke) : null,
  }
  const usedText = card ? ` · ${inr(card.initial - card.balance)} used` : ''
  if (o.tags.includes(REVOKED_TAG) || issue?.status === 'revoked')
    return { ...base, stage: 'off', status: `Turned off · ${offWhy(o)}`, tone: 'muted', steps: [true, true, true, used] }
  if (o.tags.includes(SENT_TAG) || issue?.status === 'issued')
    return used
      ? { ...base, stage: 'used', status: `Redeemed${usedText}`, tone: 'ok', steps: [true, true, true, true] }
      : { ...base, stage: 'sent', status: 'Sent', tone: 'ok', steps: [true, true, true, false] }
  if (issue?.status === 'issuing') {
    const stale = now.getTime() - new Date(issue.claimed_at).getTime() > ISSUING_STALE_MS
    return { ...base, stage: 'wait', status: stale ? 'Card may exist · check in Shopify' : 'Card being made', tone: 'warn', steps: [true, true, false, false] }
  }
  if (issue?.status === 'failed')
    return { ...base, stage: 'wait', status: 'Card failed · retried tonight', tone: 'warn', steps: [true, true, false, false] }
  const d = issueDecision(o, minOrderValue)
  if (d.issue) return { ...base, stage: 'wait', status: 'Delivered · card not made yet', tone: 'warn', steps: [true, true, false, false] }
  const why = NOT_WHY[d.reason]
  if (why) return { ...base, stage: 'not', status: `Not eligible · ${why(o)}`, tone: 'muted', steps: [true, false, false, false] }
  return { ...base, stage: 'wait', status: 'Waiting for delivery', tone: 'warn', steps: [true, delivered, false, false] }
}

export function stageCounts(rows: SagunRow[]): Record<Stage | 'all', number> {
  const n = { all: rows.length, wait: 0, sent: 0, used: 0, off: 0, not: 0 }
  for (const r of rows) n[r.stage]++
  return n
}

// ── Shopify ──────────────────────────────────────────────────────────────────────────────────

export function toRow(c: RawCard, today: string, programs?: ProgramRef[]): GiftCardRow {
  return {
    id: c.id, last4: c.lastCharacters, initial: Number(c.initialValue.amount), balance: Number(c.balance.amount),
    expiresOn: c.expiresOn, enabled: c.enabled, createdAt: c.createdAt, customerId: c.customer?.id ?? null, note: c.note,
    program: programOf(c.note, programs), status: cardStatus(c, today),
  }
}

async function pages<N>(client: ShopifyClient, query: string, key: string, vars: object = {}): Promise<N[]> {
  type Page = Record<string, { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: N[] }>
  const out: N[] = []
  for (let after: string | null = null; ;) {
    const d: Page = await client.graphql<Page>(query, { ...vars, a: after })
    out.push(...d[key].nodes)
    if (!d[key].pageInfo.hasNextPage) return out
    after = d[key].pageInfo.endCursor
  }
}

const CARDS_Q = `query($a: String) { giftCards(first: 100, after: $a, sortKey: CREATED_AT, reverse: true) {
  pageInfo { hasNextPage endCursor }
  nodes { ${CARD_FIELDS} } } }`

const ORDERS_Q = `query($q: String!, $a: String) { orders(first: 50, after: $a, query: $q, sortKey: CREATED_AT, reverse: true) {
  pageInfo { hasNextPage endCursor }
  nodes { id name createdAt tags cancelledAt cancelReason displayFinancialStatus displayFulfillmentStatus paymentGatewayNames discountCodes
    customer { id displayName } shippingAddress { city province }
    totalPriceSet { shopMoney { amount } } totalDiscountsSet { shopMoney { amount } }
    fulfillments(first: 10) { displayStatus }
    lineItems(first: 25) { nodes { title variantTitle sku quantity product { id } originalUnitPriceSet { shopMoney { amount } } currentQuantity } }
    metafield(namespace: "custom", key: "sagun_gift_card_id") { value } } } }`

export interface GiftCardsData {
  cards: GiftCardRow[]
  totals: CardTotals
  sagun: { rows: SagunRow[]; counts: Record<Stage | 'all', number>; cardsMade: number; redeemed: number }
  checks: Check[]
  program: SagunProgramView
  /** Every gift_card_programs row ([] when the Lister DB is off or the read failed). */
  programs: GiftCardProgram[]
  /** Programs can be created / edited (the Lister DB is configured). */
  dbOn: boolean
  fetchedAt: string
}

export async function loadGiftCards(client: ShopifyClient, now = new Date()): Promise<GiftCardsData> {
  const today = todayIST(now)
  const programs = await listPrograms()   // null when the Lister DB is off or failed: SAGUN_PROGRAM then
  const sagunRow = programs?.find(p => p.slug === PROGRAM)
  const program = sagunView(sagunRow)
  const ids = sagunRow?.trigger_product_gids.length ? sagunRow.trigger_product_gids : SAGUN_PRODUCT_IDS
  const productQ = ids.map(id => `product_id:${id.split('/').pop()}`).join(' OR ')
  const refs = programs?.length ? programs : [SAGUN_REF]
  const [raw, orders, scopes, issues] = await Promise.all([
    pages<RawCard>(client, CARDS_Q, 'giftCards'),
    pages<SagunListOrder>(client, ORDERS_Q, 'orders', { q: `(${productQ}) created_at:>=${SAGUN_START}` }),
    client.graphql<{ currentAppInstallation: { accessScopes: { handle: string }[] } }>(
      `{ currentAppInstallation { accessScopes { handle } } }`).then(d => d.currentAppInstallation.accessScopes.map(s => s.handle)),
    listGiftCardOrders(PROGRAM),   // null when the Lister DB is off: stages then come from the order tags alone
  ])
  const ledger = new Map((issues ?? []).map(i => [i.order_gid, i]))
  const cards = raw.map(c => toRow(c, today, refs))
  const byId = new Map(cards.map(c => [c.id, c]))
  // the search narrows by product; hasSagunLine re-checks (it also matches by title)
  const rows = orders.filter(o => hasSagunLine(o, ids)).map(o => sagunStage(o, byId, ledger.get(o.id), now, sagunRow ? Number(sagunRow.min_order_value ?? 0) : SAGUN_FALLBACK.minOrderValue))
  const sagunCards = cards.filter(c => c.program === program.name)
  return {
    cards,
    totals: totals(cards),
    sagun: {
      rows,
      counts: stageCounts(rows),
      cardsMade: sagunCards.length,
      redeemed: Math.round(sagunCards.reduce((s, c) => s + Math.max(0, c.initial - c.balance), 0) * 100) / 100,
    },
    checks: readiness(scopes, program.status),
    program,
    programs: programs ?? [],
    dbOn: listerDbEnabled(),
    fetchedAt: now.toISOString(),
  }
}

// ── One order, end to end (GET /api/giftcards/order → the /giftcards drawer). Read-only. ─────

type DetailOrder = Omit<SagunListOrder, 'customer' | 'lineItems'> & {
  sourceName: string | null
  app: { name: string } | null
  customer: { id: string; displayName: string | null; numberOfOrders: string } | null
  totalShippingPriceSet: Money
  discountApplications: { nodes: { value: { amount?: string; percentage?: number }; code?: string; title?: string }[] }
  lineItems: { nodes: (SagunListOrder['lineItems']['nodes'][number] & { image: { url: string } | null })[] }
  events: { nodes: ShopifyEvent[] }
}

const ORDER_Q = `query($id: ID!) { order(id: $id) {
  id name createdAt tags cancelledAt cancelReason displayFinancialStatus displayFulfillmentStatus paymentGatewayNames discountCodes sourceName app { name }
  customer { id displayName numberOfOrders } shippingAddress { city province }
  totalPriceSet { shopMoney { amount } } totalDiscountsSet { shopMoney { amount } } totalShippingPriceSet { shopMoney { amount } }
  discountApplications(first: 10) { nodes { value { ... on MoneyV2 { amount } ... on PricingPercentageValue { percentage } }
    ... on DiscountCodeApplication { code } ... on ManualDiscountApplication { title } ... on AutomaticDiscountApplication { title } ... on ScriptDiscountApplication { title } } }
  fulfillments(first: 10) { displayStatus }
  lineItems(first: 25) { nodes { title variantTitle sku quantity currentQuantity product { id } originalUnitPriceSet { shopMoney { amount } } image { url } } }
  metafield(namespace: "custom", key: "sagun_gift_card_id") { value }
  events(first: 100, sortKey: CREATED_AT) { nodes { createdAt message appTitle attributeToApp ... on BasicEvent { action } } } } }`

/** null when Shopify has no such order. Never reads the customer's email or phone. */
export async function loadSagunOrder(client: ShopifyClient, orderGid: string): Promise<OrderDetail | null> {
  const [{ order: o }, { cfg }] = await Promise.all([
    client.graphql<{ order: DetailOrder | null }>(ORDER_Q, { id: orderGid }),
    loadSagunConfig(),
  ])
  if (!o) return null
  const history = await listGiftCardEvents(o.id, o.name)   // null: DB off or failing
  const issue = history?.ledger.find(r => r.program === PROGRAM) ?? history?.ledger[0]
  const cardId = o.metafield?.value ?? issue?.gift_card_gid ?? null
  const card = cardId ? (await client.graphql<{ giftCard: RawCard | null }>(`query($id: ID!) { giftCard(id: $id) { ${CARD_FIELDS} } }`, { id: cardId })).giftCard : null
  const lines = o.lineItems.nodes
  const money = (m: Money | undefined) => Number(m?.shopMoney.amount ?? 0)
  const total = money(o.totalPriceSet)
  const totalDiscount = money(o.totalDiscountsSet)
  const apps = o.discountApplications.nodes
  // a cancelled order has every quantity removed: the minimum is then checked on what was ordered
  const asOrdered = o.cancelledAt ? { ...o, lineItems: { nodes: lines.map(l => ({ ...l, currentQuantity: l.quantity })) } } : o
  const gw = gatewayLong(o.paymentGatewayNames ?? [])
  const n = Number(o.customer?.numberOfOrders ?? 0)
  const events = history?.events ?? []
  return {
    id: o.id, name: o.name, createdAt: o.createdAt, cancelledAt: o.cancelledAt, cancelReason: o.cancelReason ?? null,
    financial: o.displayFinancialStatus, gateways: o.paymentGatewayNames ?? [],
    source: o.app?.name ?? o.sourceName, city: o.shippingAddress?.city ?? null, province: o.shippingAddress?.province ?? null,
    items: lines.map(l => ({
      title: l.title, variant: l.variantTitle ?? null, sku: l.sku ?? null, quantity: l.quantity ?? 1,
      price: Number(l.originalUnitPriceSet?.shopMoney.amount ?? 0) * (l.quantity ?? 1), image: l.image?.url ?? null,
      sagun: hasSagunLine({ ...o, lineItems: { nodes: [l] } }, cfg.productIds),
    })),
    subtotal: lines.reduce((t, l) => t + Number(l.originalUnitPriceSet?.shopMoney.amount ?? 0) * (l.quantity ?? 1), 0),
    discounts: apps.map(a => {
      const label = a.code ?? a.title ?? 'Discount'
      const amount = a.value.amount != null ? Number(a.value.amount) : apps.length === 1 ? totalDiscount : null
      return { label: /^nector_/i.test(label) ? 'Nector coins' : label, amount, pct: a.value.percentage ?? null }
    }),
    shipping: money(o.totalShippingPriceSet), total,
    orderValue: orderValue(asOrdered), minOrderValue: cfg.minOrderValue, cardValue: card ? Number(card.initialValue.amount) : cfg.amount,
    card: card && {
      id: card.id, last4: card.lastCharacters, initial: Number(card.initialValue.amount), balance: Number(card.balance.amount),
      expiresOn: card.expiresOn, enabled: card.enabled, note: card.note,
    },
    journey: journeyTimes(events),
    timeline: buildTimeline(o.events.nodes, events, {
      placedDetail: [o.customer?.displayName, `${inr(total)}${gw ? ` ${gw.toLowerCase()}` : ''}`, n ? `${n} order${n === 1 ? '' : 's'} so far` : ''].filter(Boolean).join(' · '),
      cancelDetail: o.cancelReason ? `Reason: ${reasonWord(o.cancelReason)}` : undefined,
      cardExpires: card?.expiresOn ?? null,
    }),
    listerOff: history === null,
  }
}
