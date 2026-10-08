import { logChange } from '@/lib/change-log'
import { CARD_FIELDS, toGiftCardInsert, type RawCard } from '@/lib/gift-card-sync'
import {
  CANDIDATE_MIN, CUSTOMER_FIELDS, ORDER_FIELDS, cityTitle, countedSpend, customerRow, fromNode, listArgs, orderRow, pageOffset,
  type CustomerNode, type OrderNode, type RawOrder, type SkipReason,
} from '@/lib/gift-card-customers'
import { NO_RANGE, rangeBounds, type DateRange } from '@/lib/date-range'
import { LIFETIME_SLUG, hasCard, initialName, segmentQuery, todayIST, type LifetimeFilters } from '@/lib/giftcards-format'
import {
  claimGrant, countGrants, getGiftCustomer, getProgram, giftCustomerSpend, giftCustomersSyncedAt, jobState, listGiftCustomers,
  listGrantedCustomers, listerDbEnabled, logGiftCardEvent, saveJobState, storeGiftCustomers, updateGrant, upsertGiftCards,
  type GiftCardProgram,
} from '@/lib/lister-db'
import { expiresOnIST } from '@/lib/sagun-gift-cards'
import type { ShopifyClient } from '@/lib/shopify-client'

/** "₹5,000+ customers" (gift_card_programs slug lifetime_5000, approved spec gc-canvas-move/Loyal.dc.html):
 *  customers whose lifetime total is over ₹5,000, and a hand-picked ₹500 thank-you card for each.
 *  The total comes from the Lister tables gift_card_customers / gift_card_customer_orders (counted_spent: cancelled,
 *  test, RTO and refunded orders left out — rule in lib/gift-card-customers), loaded once by
 *  scripts/load-gift-card-customers.mjs and kept fresh by the nightly (syncGiftCardCustomers). Until the tables are
 *  loaded the tab falls back to Shopify's live amountSpent (customerSegmentMembers), which still counts RTO orders.
 *  Never reads a customer's email or phone. Send: gift_card_grants is the lock (one card per customer, ever). */

export const customerGid = (memberId: string) => `gid://shopify/Customer/${memberId.split('/').pop()}`

export interface LifetimeProgram { id: string; status: string; value: number; validDays: number | null }
const programView = (p: GiftCardProgram): LifetimeProgram => ({ id: p.id, status: p.status, value: Number(p.card_value), validDays: p.validity_days })

export interface LifetimeRow {
  /** gid://shopify/Customer/… */
  id: string
  name: string
  city: string
  /** Counted orders and spend: lifetime, or the period's when a date range is set. */
  orders: number
  spent: number
  /** Lifetime counted_spent (date-range rows only; `spent` is then the period's). */
  lifetimeSpent?: number
  lastOrderAt: string | null
  /** gift_card_grants status for this program: 'issued' | 'issuing' | 'failed' | null */
  grant: string | null
  /** Shopify's amountSpent (table rows only; `spent` is then our counted total). */
  shopifySpent?: number | null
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
  /** 'table' = the Lister tables (exact counts); 'live' = Shopify segment (tables not loaded yet). */
  source: 'table' | 'live'
  /** Latest table sync (null in live mode). */
  syncedAt: string | null
}

type Member = { id: string; firstName: string | null; lastName: string | null; numberOfOrders: string; amountSpent: { amount: string }; defaultAddress: { city: string | null } | null; lastOrderId: string | null }

const MEMBERS_Q = `query($q: String!, $a: String) { customerSegmentMembers(first: 50, after: $a, query: $q, sortKey: "amount_spent") {
  totalCount pageInfo { hasNextPage endCursor }
  edges { node { id firstName lastName numberOfOrders amountSpent { amount } defaultAddress { city } lastOrderId } } } }`

/** How many customers match (for the tab count): one cheap call. The live fallback has no date range. */
export async function lifetimeCount(client: ShopifyClient, f: LifetimeFilters, range: DateRange = NO_RANGE): Promise<number> {
  if (await giftCustomersSyncedAt()) {
    const p = await getProgram(LIFETIME_SLUG)
    const r = await listGiftCustomers(listArgs(f, p?.id ?? null, 0, 0, rangeBounds(range)))
    if (!r) throw new Error('Could not read the customer table')
    return r.total
  }
  const d = await client.graphql<{ customerSegmentMembers: { totalCount: number } }>(
    `query($q: String!) { customerSegmentMembers(first: 1, query: $q) { totalCount } }`, { q: segmentQuery(f) })
  return d.customerSegmentMembers.totalCount
}

/** One page of 50, lowest total first (lifetime, or the date range's): from the tables once loaded, else live from
 *  Shopify (lifetime only: the range is ignored there and the page says source 'live'). */
export async function loadLifetimePage(client: ShopifyClient, f: LifetimeFilters, range: DateRange, after: string | null): Promise<LifetimePage> {
  const syncedAt = await giftCustomersSyncedAt()
  if (!syncedAt) return loadLivePage(client, f, after)
  const p = await getProgram(LIFETIME_SLUG)
  const offset = pageOffset(after)
  const r = await listGiftCustomers(listArgs(f, p?.id ?? null, offset, undefined, rangeBounds(range)))
  if (!r) throw new Error('Could not read the customer table')
  return {
    total: r.total, alreadySent: null, hidden: 0, next: offset + r.rows.length < r.total ? `o${offset + r.rows.length}` : null,
    rows: r.rows.map(x => ({
      id: x.customer_gid, name: x.display_name, city: x.city ?? '', lastOrderAt: x.last_order_at, grant: x.grant_status,
      shopifySpent: x.shopify_spent === null ? null : Number(x.shopify_spent),
      ...(x.period_spent === undefined
        ? { orders: x.counted_orders, spent: Number(x.counted_spent) }
        : { orders: Number(x.period_orders), spent: Number(x.period_spent), lifetimeSpent: Number(x.counted_spent) }),
    })),
    program: p ? programView(p) : null, dbOn: true, source: 'table', syncedAt,
  }
}

async function loadLivePage(client: ShopifyClient, f: LifetimeFilters, after: string | null): Promise<LifetimePage> {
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
    id: customerGid(n.id), name: initialName(n.firstName, n.lastName), city: cityTitle(n.defaultAddress?.city),
    orders: Number(n.numberOfOrders), spent: Number(n.amountSpent.amount), lastOrderAt: (n.lastOrderId && lastAt.get(n.lastOrderId)) || null,
    grant: grants?.get(customerGid(n.id)) ?? null,
  }))
  const rows = f.fresh ? all.filter(r => !hasCard(r.grant)) : all
  return {
    total: m.totalCount, alreadySent, rows, hidden: all.length - rows.length,
    next: m.pageInfo.hasNextPage ? m.pageInfo.endCursor : null,
    program: p ? programView(p) : null, dbOn: listerDbEnabled(), source: 'live', syncedAt: null,
  }
}

// ── One customer: every order (the drawer) ────────────────────────────────────────────────────

export interface CustomerOrder {
  id: string; name: string; createdAt: string; cancelled: boolean; financial: string | null; fulfillment: string | null
  gateways: string[]; total: number; items: string[]
  /** Why it does not count (null = it counts); `amount` = what it adds to the total; `refunded` = Shopify refunds. */
  skip: SkipReason | null; amount: number; refunded: number
}
export interface LifetimeCustomer {
  /** `since` = customer since (live) or first order (table); `spent` = counted total (table) or Shopify's (live). */
  id: string; name: string; city: string; since: string; orders: number; spent: number
  /** Shopify's amountSpent next to our counted total (table only). */
  shopifySpent: number | null
  lastOrderAt: string | null
  source: 'table' | 'live'
  list: CustomerOrder[]
  /** More orders than the drawer reads (MAX_ORDER_PAGES × 50). */
  capped: boolean
  grant: string | null
}

const MAX_ORDER_PAGES = 10

/** null when Shopify has no such customer. From the tables when the customer is there, else live. */
export async function loadLifetimeCustomer(client: ShopifyClient, numericId: string): Promise<LifetimeCustomer | null> {
  const id = `gid://shopify/Customer/${numericId}`
  const [t, p] = await Promise.all([getGiftCustomer(id), getProgram(LIFETIME_SLUG)])
  if (t) {
    const c = t.customer
    const grants = p ? await listGrantedCustomers(p.id, [id]) : null
    return {
      id, name: c.display_name, city: c.city ?? '', since: c.first_order_at ?? c.created_at, orders: c.counted_orders, spent: Number(c.counted_spent),
      shopifySpent: c.shopify_spent === null ? null : Number(c.shopify_spent), lastOrderAt: c.last_order_at, source: 'table',
      list: t.orders.map(o => ({
        id: o.order_gid, name: o.order_name ?? '', createdAt: o.created_at_shop ?? '', cancelled: !!o.cancelled_at, financial: o.financial_status,
        fulfillment: o.fulfillment_status, gateways: [], total: Number(o.total ?? 0), items: o.line_summary ? o.line_summary.split(', ') : [],
        skip: (o.skip_reason as SkipReason | null) ?? null, amount: Number(o.counted_amount), refunded: Number(o.refunded ?? 0),
      })),
      capped: t.orders.length >= 1000, grant: grants?.get(id) ?? null,
    }
  }
  type C = { id: string; firstName: string | null; lastName: string | null; createdAt: string; numberOfOrders: string; amountSpent: { amount: string }; defaultAddress: { city: string | null } | null }
  const { customer: c } = await client.graphql<{ customer: C | null }>(
    `query($id: ID!) { customer(id: $id) { id firstName lastName createdAt numberOfOrders amountSpent { amount } defaultAddress { city } } }`, { id })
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
      skip: o.cancelledAt ? 'cancelled' as const : null, amount: o.cancelledAt ? 0 : Number(o.currentTotalPriceSet.shopMoney.amount), refunded: 0,
    })))
    if (!d.orders.pageInfo.hasNextPage) break
    if (i + 1 >= MAX_ORDER_PAGES) { capped = true; break }
    after = d.orders.pageInfo.endCursor
  }
  const grants = p ? await listGrantedCustomers(p.id, [id]) : null
  return {
    id, name: initialName(c.firstName, c.lastName), city: cityTitle(c.defaultAddress?.city), since: c.createdAt,
    orders: Number(c.numberOfOrders), spent: Number(c.amountSpent.amount), shopifySpent: null, lastOrderAt: null, source: 'live',
    list, capped, grant: grants?.get(id) ?? null,
  }
}

// ── The tables: one customer's orders live, and the nightly sync ─────────────────────────────────

/** Every order of one customer, straight from Shopify (250 a page). */
export async function pullCustomerOrders(client: ShopifyClient, customerGid: string): Promise<RawOrder[]> {
  type Page = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: OrderNode[] } }
  const out: RawOrder[] = []
  for (let after: string | null = null; ;) {
    const d: Page = await client.graphql<Page>(`query($q: String!, $a: String) { orders(first: 250, after: $a, query: $q) {
      pageInfo { hasNextPage endCursor } nodes { ${ORDER_FIELDS} } } }`, { q: `customer_id:${customerGid.split('/').pop()}`, a: after })
    out.push(...d.orders.nodes.map(fromNode))
    if (!d.orders.pageInfo.hasNextPage) return out
    after = d.orders.pageInfo.endCursor
  }
}

/** Before a card goes out: each customer's total re-checked now. Tables loaded: the table's counted_spent AND a
 *  fresh count of the customer's orders pulled live from Shopify (cancelled / refunded / RTO since the last sync);
 *  the lower one wins, and the fresh orders are stored. A customer missing from the table gets 0. Tables not
 *  loaded: Shopify's amountSpent, as before. */
async function recheckSpend(client: ShopifyClient, ids: string[]): Promise<Map<string, number>> {
  if (!(await giftCustomersSyncedAt())) {
    const d = await client.graphql<{ nodes: ({ id: string; amountSpent: { amount: string } } | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Customer { id amountSpent { amount } } } }`, { ids })
    return new Map(d.nodes.flatMap(n => (n?.id ? [[n.id, Number(n.amountSpent.amount)] as const] : [])))
  }
  const table = (await giftCustomerSpend(ids)) ?? new Map<string, number>()
  const out = new Map<string, number>()
  const at = new Date().toISOString()
  for (const id of ids) {
    if (!table.has(id)) continue
    const rows = (await pullCustomerOrders(client, id)).filter(o => o.customer?.id === id).map(o => orderRow(o, at))
    out.set(id, Math.min(table.get(id)!, countedSpend(rows)))
    await storeGiftCustomers([], rows, [id])
  }
  return out
}

const SYNC_KEY = 'nightly.gift_card_customers'
/** How far back each sweep re-reads before the last one began (orders updated while it ran). */
const OVERLAP_MS = 3_600_000

export interface CustomerSyncResult {
  ok: boolean; error?: string; skipped?: string
  /** true = caught up; false = stopped on the time budget, the next night carries on from the saved cursor. */
  done?: boolean; from?: string; pages?: number; orders?: number; customers?: number; added?: number
}

/** Nightly: orders updated since the last sweep began (− 1 h), 250 a page by updated_at. A page's customers that are
 *  in the table, or whose Shopify amountSpent is now over ₹5,000, are upserted with their changed orders (a new
 *  customer: every order) and their totals recomputed. Stops cleanly on the time budget and resumes the next night
 *  from jobs.state { from, sweepAt, cursor }. Writes the Lister DB only, never Shopify. */
export async function syncGiftCardCustomers(client: ShopifyClient, opts: { budgetMs?: number; now?: Date } = {}): Promise<CustomerSyncResult> {
  const t0 = Date.now()
  const budget = opts.budgetMs ?? 200_000
  const synced = await giftCustomersSyncedAt()
  if (!synced) return { ok: true, skipped: 'Customer table not loaded yet (scripts/load-gift-card-customers.mjs)' }
  const st = (await jobState(SYNC_KEY)) ?? {}
  const from = typeof st.from === 'string' ? st.from : synced
  const sweepAt = typeof st.sweepAt === 'string' ? st.sweepAt : (opts.now ?? new Date()).toISOString()
  let cursor = typeof st.cursor === 'string' ? st.cursor : null
  const q = `updated_at:>='${new Date(Date.parse(from) - OVERLAP_MS).toISOString()}'`
  const r: CustomerSyncResult = { ok: true, done: false, from, pages: 0, orders: 0, customers: 0, added: 0 }
  const save = (s: Record<string, unknown>) => saveJobState(SYNC_KEY, s)

  type Page = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: OrderNode[] } }
  try {
    for (;;) {
      if (Date.now() - t0 > budget) { await save({ from, sweepAt, cursor }); return r }
      const d: Page = await client.graphql<Page>(`query($q: String!, $a: String) { orders(first: 250, after: $a, query: $q, sortKey: UPDATED_AT) {
        pageInfo { hasNextPage endCursor } nodes { ${ORDER_FIELDS} } } }`, { q, a: cursor })
      const orders = d.orders.nodes.map(fromNode).filter(o => o.customer)
      const ids = [...new Set(orders.map(o => o.customer!.id))]
      if (ids.length) {
        const [known, n] = await Promise.all([
          giftCustomerSpend(ids),
          client.graphql<{ nodes: (CustomerNode | null)[] }>(`query($ids: [ID!]!) { nodes(ids: $ids) { ... on Customer { ${CUSTOMER_FIELDS} } } }`, { ids }),
        ])
        if (!known) throw new Error('Could not read the customer table')
        const nodes = n.nodes.filter((c): c is CustomerNode => !!c?.id)
        const fresh = nodes.filter(c => !known.has(c.id) && Number(c.amountSpent.amount) > CANDIDATE_MIN)
        const keep = nodes.filter(c => known.has(c.id) || fresh.includes(c))
        const at = new Date().toISOString()
        const rows = orders.filter(o => known.has(o.customer!.id)).map(o => orderRow(o, at))
        for (const c of fresh) rows.push(...(await pullCustomerOrders(client, c.id)).filter(o => o.customer?.id === c.id).map(o => orderRow(o, at)))
        const gids = keep.map(c => c.id)
        if (!(await storeGiftCustomers(keep.map(c => customerRow(c, initialName(c.firstName, c.lastName))), rows, gids))) {
          throw new Error('Could not write the customer tables')
        }
        r.orders! += rows.length; r.customers! += gids.length; r.added! += fresh.length
      }
      r.pages!++
      if (!d.orders.pageInfo.hasNextPage) break
      cursor = d.orders.pageInfo.endCursor
    }
    await save({ from: sweepAt, sweepAt: null, cursor: null })
    return { ...r, done: true }
  } catch (e) {
    await save({ from, sweepAt, cursor })
    return { ...r, ok: false, error: e instanceof Error ? e.message : String(e) }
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
  const spent = await recheckSpend(client, opts.customerIds)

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
