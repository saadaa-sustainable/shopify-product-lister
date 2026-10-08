/** "₹5,000+ customers" stored tables (gift_card_customers + gift_card_customer_orders): the pure rules shared by the
 *  app (lib/lifetime-gift-cards), the nightly sync and the one-off load (scripts/load-gift-card-customers.mjs).
 *  The load script imports this file through Node's type stripping: no runtime imports, erasable TypeScript only. */
import type { LifetimeFilters } from './giftcards-format'
import type { Database } from './lister-db.types'

export type OrderInsert = Database['public']['Tables']['gift_card_customer_orders']['Insert']
export type CustomerInsert = Database['public']['Tables']['gift_card_customers']['Insert']

/** Candidates: Shopify amountSpent above this (a superset of who can qualify: our total is never above Shopify's). */
export const CANDIDATE_MIN = 5000
export const CANDIDATE_SEGMENT = `amount_spent > ${CANDIDATE_MIN}`

/** Returned to origin (RTO). Read off this store's orders on 2026-10-08 (1,569,609 orders):
 *  - the courier sync tags them "RTO" (80,477 orders; 78,842 never cancelled, so Shopify's amountSpent still counts
 *    them; most stay financial PENDING with no refund);
 *  - "Undelivered" (179,266) is NOT RTO: it marks a failed delivery attempt and about half are later "Delivered";
 *  - no status signal is usable: fulfilment displayStatus of RTO orders reads IN_TRANSIT / OUT_FOR_DELIVERY, and
 *    returnStatus is NO_RETURN on every order sampled.
 *  Rule: a tag that is "rto", alone or followed by a space, _ or - ("RTO", "RTO Delivered", "rto-initiated"), any case. */
export const isRto = (tags: string[]) => tags.some(t => /^rto(?:[\s_-].*)?$/i.test(t.trim()))

/** Refunded outside Shopify: returns go through Return Prime and the money goes back off-Shopify, so the order is
 *  tagged Refund_initiated / Refund_credited (≈31,700 orders) while totalRefunded stays 0. */
export const isRefundTagged = (tags: string[]) => tags.some(t => /^refund_(?:initiated|credited)$/i.test(t.trim()))

export type SkipReason = 'test' | 'cancelled' | 'rto' | 'refunded'
export const SKIP_TEXT: Record<SkipReason, string> = { test: 'Test', cancelled: 'Cancelled', rto: 'RTO', refunded: 'Refunded' }

/** One order as read from Shopify (paginated query or bulk JSONL), item titles flattened. */
export interface RawOrder {
  id: string; name: string; createdAt: string; updatedAt: string | null; cancelledAt: string | null
  displayFinancialStatus: string | null; displayFulfillmentStatus: string | null; test: boolean; tags: string[]
  totalPriceSet: { shopMoney: { amount: string } }; totalRefundedSet: { shopMoney: { amount: string } }
  customer: { id: string } | null; items: string[]
}

/** The fields of a paginated orders query (fromNode() reads them). */
export const ORDER_FIELDS = `id name createdAt updatedAt cancelledAt displayFinancialStatus displayFulfillmentStatus test tags
  totalPriceSet { shopMoney { amount } } totalRefundedSet { shopMoney { amount } } customer { id } lineItems(first: 5) { nodes { title } }`

/** The bulk export: every order on the store, the same fields; line items come back as their own JSONL lines. */
export const BULK_ORDERS_QUERY = `{ orders { edges { node { id name createdAt updatedAt cancelledAt displayFinancialStatus displayFulfillmentStatus test tags
  totalPriceSet { shopMoney { amount } } totalRefundedSet { shopMoney { amount } } customer { id } lineItems { edges { node { title } } } } } } }`

export type OrderNode = Omit<RawOrder, 'items'> & { lineItems: { nodes: { title: string }[] } }
export const fromNode = ({ lineItems, ...o }: OrderNode): RawOrder => ({ ...o, items: lineItems.nodes.map(l => l.title) })

const money = (s: string | undefined) => Math.round(Number(s ?? 0) * 100) / 100

/** Why an order does not count toward counted_spent (null = it counts). Shopify refunds are netted out of an order
 *  that still counts; one refunded in full counts as refunded. */
export function skipReason(o: RawOrder): SkipReason | null {
  const total = money(o.totalPriceSet.shopMoney.amount), refunded = money(o.totalRefundedSet.shopMoney.amount)
  if (o.test) return 'test'
  if (o.cancelledAt) return 'cancelled'
  if (isRto(o.tags)) return 'rto'
  if (isRefundTagged(o.tags) || (refunded > 0 && refunded >= total)) return 'refunded'
  return null
}

/** "Kurta, Pants, Shirt" from the first item titles, at most 200 characters. */
export const lineSummary = (items: string[]) => { const s = items.slice(0, 5).join(', '); return s.length > 200 ? `${s.slice(0, 199)}…` : s }

/** gift_card_customer_orders row (the order must have a customer). */
export function orderRow(o: RawOrder, syncedAt: string): OrderInsert {
  const total = money(o.totalPriceSet.shopMoney.amount), refunded = money(o.totalRefundedSet.shopMoney.amount)
  const skip = skipReason(o)
  return {
    order_gid: o.id, customer_gid: o.customer!.id, order_name: o.name, created_at_shop: o.createdAt, updated_at_shop: o.updatedAt,
    financial_status: o.displayFinancialStatus, fulfillment_status: o.displayFulfillmentStatus, cancelled_at: o.cancelledAt,
    total, refunded, is_rto: isRto(o.tags), counts: !skip, skip_reason: skip,
    counted_amount: skip ? 0 : Math.max(0, Math.round((total - refunded) * 100) / 100), line_summary: lineSummary(o.items) || null, synced_at: syncedAt,
  }
}

/** What recompute_gift_card_customers sums: counted_amount of the orders that count. */
export const countedSpend = (rows: Pick<OrderInsert, 'counts' | 'counted_amount'>[]) =>
  Math.round(rows.reduce((t, r) => t + (r.counts ? Number(r.counted_amount ?? 0) : 0), 0) * 100) / 100

export interface CustomerNode { id: string; firstName: string | null; lastName: string | null; amountSpent: { amount: string }; defaultAddress: { city: string | null } | null }
export const CUSTOMER_FIELDS = 'id firstName lastName amountSpent { amount } defaultAddress { city }'
export const cityTitle = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase())

/** gift_card_customers row; `name` = initialName(firstName, lastName) from lib/giftcards-format. The totals are
 *  left to recompute_gift_card_customers. */
export const customerRow = (c: CustomerNode, name: string): CustomerInsert => ({
  customer_gid: c.id, display_name: name, city: cityTitle(c.defaultAddress?.city) || null, shopify_spent: money(c.amountSpent.amount),
})

/** Shopify bulk JSONL → orders, one line at a time. An order line is followed by its line items, each a line with
 *  __parentId (Shopify writes a parent before its children). Keeps the orders whose customer passes `keep`; an
 *  order is handed back once the next order line starts (or at end()), so its items are in. */
export function bulkOrders(keep: (customerGid: string) => boolean) {
  let cur: RawOrder | null = null, curId = ''
  return {
    line(text: string): RawOrder | null {
      if (!text.trim()) return null
      const j = JSON.parse(text)
      if (j.__parentId) {
        if (cur && j.__parentId === curId && cur.items.length < 5 && j.title) cur.items.push(j.title)
        return null
      }
      const done = cur
      curId = j.id
      cur = j.customer?.id && keep(j.customer.id) ? { ...j, items: [] } : null
      return done
    },
    end(): RawOrder | null { const done = cur; cur = null; return done },
  }
}

// ── The ₹5,000+ tab's list query (rpc gift_card_customer_list, or gift_card_customer_list_range with a period) ──

export const PAGE_SIZE = 50
/** Table pages use "o<offset>" as the page cursor (the tab keeps its cursor stack either way). */
export const pageOffset = (after: string | null) => { const m = /^o(\d{1,7})$/.exec(after ?? ''); return m ? Number(m[1]) : 0 }

/** Filters → rpc args: spend 5000 = spent > 5000, 10000 = >= 10000; orders 3 = 3 or more counted orders; fresh = no
 *  issued / issuing grant for the program. `bounds` (lib/date-range rangeBounds): with either end set the spend and
 *  orders are the period's (p_from / p_to → gift_card_customer_list_range), else lifetime counted_spent / counted_orders. */
export function listArgs(f: LifetimeFilters, programId: string | null, offset: number, limit = PAGE_SIZE,
  bounds: { from: string | null; to: string | null } = { from: null, to: null }) {
  return {
    p_min: f.spend === '10000' ? 10000 : 5000, p_min_inclusive: f.spend === '10000', p_min_orders: f.orders === '3' ? 3 : 0,
    p_fresh: f.fresh, p_offset: offset, p_limit: limit,
    ...(programId ? { p_program: programId } : {}),
    ...(bounds.from ? { p_from: bounds.from } : {}),
    ...(bounds.to ? { p_to: bounds.to } : {}),
  }
}
