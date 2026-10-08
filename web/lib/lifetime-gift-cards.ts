import { logChange } from '@/lib/change-log'
import { CARD_FIELDS, toGiftCardInsert, type RawCard } from '@/lib/gift-card-sync'
import { LIFETIME_SLUG, hasCard, initialName, segmentQuery, todayIST, type LifetimeFilters } from '@/lib/giftcards-format'
import {
  claimGrant, countGrants, getProgram, listGrantedCustomers, listerDbEnabled, logGiftCardEvent, updateGrant, upsertGiftCards,
  type GiftCardProgram,
} from '@/lib/lister-db'
import { expiresOnIST } from '@/lib/sagun-gift-cards'
import type { ShopifyClient } from '@/lib/shopify-client'

/** "₹5,000+ customers" (gift_card_programs slug lifetime_5000, approved spec gc-canvas-move/Loyal.dc.html):
 *  customers whose Shopify lifetime "amount spent" is over ₹5,000 (Shopify already leaves out cancelled
 *  orders and nets out refunds), and a hand-picked ₹500 thank-you card for each.
 *  Reads: customerSegmentMembers + one nodes() call per page for the last order dates; a customer's orders.
 *  Never reads a customer's email or phone. Send: gift_card_grants is the lock (one card per customer, ever). */

export const customerGid = (memberId: string) => `gid://shopify/Customer/${memberId.split('/').pop()}`
const title = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())

export interface LifetimeProgram { id: string; status: string; value: number; validDays: number | null }
const programView = (p: GiftCardProgram): LifetimeProgram => ({ id: p.id, status: p.status, value: Number(p.card_value), validDays: p.validity_days })

export interface LifetimeRow {
  /** gid://shopify/Customer/… */
  id: string
  name: string
  city: string
  orders: number
  spent: number
  lastOrderAt: string | null
  /** gift_card_grants status for this program: 'issued' | 'issuing' | 'failed' | null */
  grant: string | null
}

export interface LifetimePage {
  /** Customers matching the filters (Shopify totalCount). */
  total: number
  /** Cards this program has sent or has in flight (null: DB off / no program row). */
  alreadySent: number | null
  rows: LifetimeRow[]
  /** Rows on this page left out by "Not sent one before". */
  hidden: number
  next: string | null
  /** null = the lifetime_5000 row is not there yet (migration not applied) or the DB is off. */
  program: LifetimeProgram | null
  dbOn: boolean
}

type Member = { id: string; firstName: string | null; lastName: string | null; numberOfOrders: string; amountSpent: { amount: string }; defaultAddress: { city: string | null } | null; lastOrderId: string | null }

const MEMBERS_Q = `query($q: String!, $a: String) { customerSegmentMembers(first: 50, after: $a, query: $q, sortKey: "amount_spent") {
  totalCount pageInfo { hasNextPage endCursor }
  edges { node { id firstName lastName numberOfOrders amountSpent { amount } defaultAddress { city } lastOrderId } } } }`

/** How many customers match (for the tab count): one cheap call. */
export async function lifetimeCount(client: ShopifyClient, f: LifetimeFilters): Promise<number> {
  const d = await client.graphql<{ customerSegmentMembers: { totalCount: number } }>(
    `query($q: String!) { customerSegmentMembers(first: 1, query: $q) { totalCount } }`, { q: segmentQuery(f) })
  return d.customerSegmentMembers.totalCount
}

/** One page of 50, lowest lifetime total first. */
export async function loadLifetimePage(client: ShopifyClient, f: LifetimeFilters, after: string | null): Promise<LifetimePage> {
  type Page = { customerSegmentMembers: { totalCount: number; pageInfo: { hasNextPage: boolean; endCursor: string | null }; edges: { node: Member }[] } }
  const [d, p] = await Promise.all([client.graphql<Page>(MEMBERS_Q, { q: segmentQuery(f), a: after }), getProgram(LIFETIME_SLUG)])
  const m = d.customerSegmentMembers
  const nodes = m.edges.map(e => e.node)
  const lastIds = nodes.flatMap(n => (n.lastOrderId ? [n.lastOrderId] : []))
  const [last, grants, alreadySent] = await Promise.all([
    lastIds.length
      ? client.graphql<{ nodes: ({ id: string; createdAt: string } | null)[] }>(`query($ids: [ID!]!) { nodes(ids: $ids) { ... on Order { id createdAt } } }`, { ids: lastIds })
      : { nodes: [] },
    p ? listGrantedCustomers(p.id, nodes.map(n => customerGid(n.id))) : null,
    p ? countGrants(p.id) : null,
  ])
  const lastAt = new Map(last.nodes.flatMap(o => (o?.id ? [[o.id, o.createdAt] as const] : [])))
  const all: LifetimeRow[] = nodes.map(n => ({
    id: customerGid(n.id), name: initialName(n.firstName, n.lastName), city: n.defaultAddress?.city ? title(n.defaultAddress.city) : '',
    orders: Number(n.numberOfOrders), spent: Number(n.amountSpent.amount), lastOrderAt: (n.lastOrderId && lastAt.get(n.lastOrderId)) || null,
    grant: grants?.get(customerGid(n.id)) ?? null,
  }))
  const rows = f.fresh ? all.filter(r => !hasCard(r.grant)) : all
  return {
    total: m.totalCount, alreadySent, rows, hidden: all.length - rows.length,
    next: m.pageInfo.hasNextPage ? m.pageInfo.endCursor : null,
    program: p ? programView(p) : null, dbOn: listerDbEnabled(),
  }
}

// ── One customer: every order (the drawer) ────────────────────────────────────────────────────

export interface CustomerOrder {
  id: string; name: string; createdAt: string; cancelled: boolean; financial: string | null; fulfillment: string | null
  gateways: string[]; total: number; items: string[]
}
export interface LifetimeCustomer {
  id: string; name: string; city: string; since: string; orders: number; spent: number
  list: CustomerOrder[]
  /** More orders than the drawer reads (MAX_ORDER_PAGES × 50). */
  capped: boolean
  grant: string | null
}

const MAX_ORDER_PAGES = 10

/** null when Shopify has no such customer. */
export async function loadLifetimeCustomer(client: ShopifyClient, numericId: string): Promise<LifetimeCustomer | null> {
  const id = `gid://shopify/Customer/${numericId}`
  type C = { id: string; firstName: string | null; lastName: string | null; createdAt: string; numberOfOrders: string; amountSpent: { amount: string }; defaultAddress: { city: string | null } | null }
  const [{ customer: c }, p] = await Promise.all([
    client.graphql<{ customer: C | null }>(`query($id: ID!) { customer(id: $id) { id firstName lastName createdAt numberOfOrders amountSpent { amount } defaultAddress { city } } }`, { id }),
    getProgram(LIFETIME_SLUG),
  ])
  if (!c) return null
  type O = { id: string; name: string; createdAt: string; cancelledAt: string | null; displayFinancialStatus: string | null; displayFulfillmentStatus: string | null; paymentGatewayNames: string[]; currentTotalPriceSet: { shopMoney: { amount: string } }; lineItems: { nodes: { title: string }[] } }
  type Page = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: O[] } }
  const list: CustomerOrder[] = []
  let after: string | null = null, capped = false
  for (let i = 0; ; i++) {
    const d: Page = await client.graphql<Page>(`query($q: String!, $a: String) { orders(first: 50, after: $a, query: $q, sortKey: CREATED_AT, reverse: true) {
      pageInfo { hasNextPage endCursor }
      nodes { id name createdAt cancelledAt displayFinancialStatus displayFulfillmentStatus paymentGatewayNames
        currentTotalPriceSet { shopMoney { amount } } lineItems(first: 5) { nodes { title } } } } }`, { q: `customer_id:${numericId}`, a: after })
    list.push(...d.orders.nodes.map(o => ({
      id: o.id, name: o.name, createdAt: o.createdAt, cancelled: !!o.cancelledAt, financial: o.displayFinancialStatus, fulfillment: o.displayFulfillmentStatus,
      gateways: o.paymentGatewayNames, total: Number(o.currentTotalPriceSet.shopMoney.amount), items: o.lineItems.nodes.map(l => l.title),
    })))
    if (!d.orders.pageInfo.hasNextPage) break
    if (i + 1 >= MAX_ORDER_PAGES) { capped = true; break }
    after = d.orders.pageInfo.endCursor
  }
  const grants = p ? await listGrantedCustomers(p.id, [id]) : null
  return {
    id, name: initialName(c.firstName, c.lastName), city: c.defaultAddress?.city ? title(c.defaultAddress.city) : '', since: c.createdAt,
    orders: Number(c.numberOfOrders), spent: Number(c.amountSpent.amount), list, capped, grant: grants?.get(id) ?? null,
  }
}

// ── Send ──────────────────────────────────────────────────────────────────────────────────────

type UserErrors = { field?: string[] | null; message: string }[]
const errText = (e: UserErrors) => e.map(x => x.message).join('; ')

export interface SendResult {
  issued: { customerId: string; giftCardId: string; last4: string }[]
  skipped: { customerId: string; reason: 'already-sent' | 'not-eligible' }[]
  failed: { customerId: string; error: string }[]
  /** Why the request stopped early (lock failed, or Shopify gave no reply); the UI stops the batch. */
  stopped: string | null
}

/** One request of a batch (≤ 50 customers; the route checks the input, the program and the batch cap).
 *  Per customer: re-check the lifetime total → claim the grant (taken = skip, error = stop: never issue
 *  without the lock) → giftCardCreate (never retried; no reply = stop, the grant stays 'issuing' for a
 *  human to check) → mirror the card, mark the grant, log events. Shopify emails the card itself because
 *  customerId is set, so giftCardSendNotificationToCustomer is NOT called (it sent duplicate emails). */
export async function sendLifetimeCards(client: ShopifyClient, opts: {
  program: GiftCardProgram; customerIds: string[]; batchId: string; actor: { name: string; role: string }; now?: Date
}): Promise<SendResult> {
  const { program: p, batchId } = opts
  const now = opts.now ?? new Date()
  const value = Number(p.card_value)
  const min = Number(p.min_order_value ?? 0)
  const r: SendResult = { issued: [], skipped: [], failed: [], stopped: null }
  const ev = (e: Parameters<typeof logGiftCardEvent>[0]) => logGiftCardEvent({ program_id: p.id, actor: opts.actor.name, ...e })

  // the list was read a while ago: re-check every lifetime total before money goes out
  const d = await client.graphql<{ nodes: ({ id: string; amountSpent: { amount: string } } | null)[] }>(
    `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Customer { id amountSpent { amount } } } }`, { ids: opts.customerIds })
  const spent = new Map(d.nodes.flatMap(n => (n?.id ? [[n.id, Number(n.amountSpent.amount)] as const] : [])))

  for (const customerId of opts.customerIds) {
    if (!((spent.get(customerId) ?? 0) > min)) { r.skipped.push({ customerId, reason: 'not-eligible' }); continue }
    const claim = await claimGrant({ program_id: p.id, customer_gid: customerId, batch_id: batchId, actor: opts.actor.name })
    if (claim === 'taken') { r.skipped.push({ customerId, reason: 'already-sent' }); continue }
    if (claim === 'error') { r.stopped = 'Could not lock the customer in the gift card ledger: sending stopped, nothing more was made'; break }

    const input = {
      initialValue: value.toFixed(2), customerId,
      ...(p.validity_days ? { expiresOn: expiresOnIST(now, p.validity_days) } : {}),
      note: `${p.note_prefix} ₹${value} for lifetime spend`,
    }
    // The reply's giftCardCode (the full code) is never requested.
    let lost: string | null = null
    const c = await client.graphql<{ giftCardCreate: { giftCard: RawCard | null; userErrors: UserErrors } }>(
      `mutation($input: GiftCardCreateInput!) { giftCardCreate(input: $input) { giftCard { ${CARD_FIELDS} } userErrors { field message } } }`,
      { input }).catch(e => {
        lost = e instanceof Error ? e.message : String(e)
        return { giftCardCreate: { giftCard: null, userErrors: [{ message: lost }] } }
      })
    const gc = c.giftCardCreate.giftCard
    if (!gc) {
      const error = errText(c.giftCardCreate.userErrors)
      r.failed.push({ customerId, error })
      await ev({ event: 'failed', meta: { customer: customerId, batch: batchId, reason: lost ? 'no-reply' : 'refused', error: error.slice(0, 300) } })
      if (lost) { r.stopped = `No reply from Shopify for ${customerId}: the card may exist, check it in Shopify before sending again. Sending stopped.`; break }
      await updateGrant(p.id, customerId, { status: 'failed' })
      continue
    }
    const at = now.toISOString()
    const ids = await upsertGiftCards([{ ...toGiftCardInsert(gc, [p], todayIST(now), now), program_id: p.id, source: 'program', notified_at: at }])
    const giftCardId = ids?.get(gc.id) ?? null
    await updateGrant(p.id, customerId, { status: 'issued', gift_card_gid: gc.id, gift_card_id: giftCardId })
    await ev({ event: 'issued', gift_card_id: giftCardId, amount: value, meta: { customer: customerId, batch: batchId, last: gc.lastCharacters } })
    await ev({ event: 'emailed', gift_card_id: giftCardId, meta: { customer: customerId, batch: batchId, by: 'shopify' } })
    r.issued.push({ customerId, giftCardId: gc.id, last4: gc.lastCharacters })
  }

  if (r.issued.length) {
    await logChange(opts.actor.name, opts.actor.role, 'Gift card program batch issued',
      `${p.name}: ${r.issued.length} × ₹${value} gift cards (batch ${batchId})${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}${r.failed.length ? `, ${r.failed.length} failed` : ''}`,
      { entryType: 'New Addition', db: { after: { program: p.slug, batchId, value, cards: r.issued.map(i => ({ customer: i.customerId, giftCard: i.giftCardId })) } } })
  }
  return r
}
