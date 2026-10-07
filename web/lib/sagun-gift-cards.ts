import { logChange } from '@/lib/change-log'
import { claimGiftCard, updateGiftCardIssue } from '@/lib/lister-db'
import { retryShopify5xx, type ShopifyClient } from '@/lib/shopify-client'

/** "Saadaa Sagun": orders that qualify get a free ₹0 line from GoKwik (product SAGUN_PRODUCT_ID,
 *  title "Saadaa Sagun - ₹500.00", property _gokwik_freebie). That line is not a Shopify gift card,
 *  so Lister issues the real ₹500 card — only once the order is delivered — and deactivates it again
 *  if the order is later cancelled or refunded. Run by /api/cron/sagun-gift-cards (nightly).
 *
 *  Ledger: each order is claimed in the Lister DB (gift_card_issues, unique per program + order) before
 *  giftCardCreate, then marked issued / failed / revoked. A taken claim skips the order, so an order
 *  whose tagging failed never gets a second card. DB switched off → issued as before (tag only); DB on
 *  but the claim fails → no card is issued that night. */

export const SAGUN_PRODUCT_ID = 'gid://shopify/Product/10331009024246'
/** Both Sagun products: the plain one above, and "Saadaa Sagun - ₹500.00" — the one GoKwik actually adds
 *  (orders #1568108 / #1568155 carry it). */
export const SAGUN_PRODUCT_IDS = [SAGUN_PRODUCT_ID, 'gid://shopify/Product/10331064959222']
export const SENT_TAG = 'sagun-gc-sent'
export const REVOKED_TAG = 'sagun-gc-revoked'
export const DELIVERED_TAG = 'Delivered'
export const AMOUNT = '500.00'
export const VALID_DAYS = 60
/** The Sagun product was created 2026-10-06; no earlier order can carry it. */
export const SAGUN_START = '2026-10-06'
export const LOOKBACK_DAYS = 7
const MF = { namespace: 'custom', key: 'sagun_gift_card_id' }
const BAD_FINANCIAL = new Set(['REFUNDED', 'PARTIALLY_REFUNDED', 'VOIDED'])
export const PROGRAM = 'saadaa_sagun'

export interface SagunOrder {
  id: string
  name: string
  tags: string[]
  cancelledAt: string | null
  displayFinancialStatus: string | null
  customer: { id: string } | null
  fulfillments: { displayStatus: string | null }[]
  lineItems: { nodes: { title: string; product: { id: string } | null }[] }
  metafield: { value: string } | null
}

export type SkipReason = 'already-sent' | 'cancelled' | 'refunded' | 'no-delivered-tag' | 'not-delivered' | 'no-customer'

export const hasSagunLine = (o: SagunOrder) =>
  o.lineItems.nodes.some(l => SAGUN_PRODUCT_IDS.includes(l.product?.id ?? '') || l.title.startsWith('Saadaa Sagun'))

/** Should this order (already known to carry the Sagun line) get its card now? */
export function issueDecision(o: SagunOrder): { issue: true } | { issue: false; reason: SkipReason } {
  const no = (reason: SkipReason) => ({ issue: false as const, reason })
  if (o.tags.includes(SENT_TAG)) return no('already-sent')
  if (o.cancelledAt) return no('cancelled')
  if (BAD_FINANCIAL.has(o.displayFinancialStatus ?? '')) return no('refunded')
  // some orders carry both Delivered and Undelivered tags, so the fulfillment must confirm it too
  if (!o.tags.includes(DELIVERED_TAG)) return no('no-delivered-tag')
  if (!o.fulfillments.some(f => f.displayStatus === 'DELIVERED')) return no('not-delivered')
  if (!o.customer) return no('no-customer')
  return { issue: true }
}

/** Sent, not yet revoked, and now cancelled or refunded (any refund). */
export const revokeDecision = (o: SagunOrder) =>
  o.tags.includes(SENT_TAG) && !o.tags.includes(REVOKED_TAG) && (!!o.cancelledAt || BAD_FINANCIAL.has(o.displayFinancialStatus ?? ''))

/** Today in IST + `days`, as YYYY-MM-DD. */
export function expiresOnIST(now: Date, days = VALID_DAYS): string {
  const ist = new Date(now.getTime() + 330 * 60_000)
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + days)).toISOString().slice(0, 10)
}

export function giftCardInput(o: SagunOrder, now: Date) {
  return {
    initialValue: AMOUNT,
    customerId: o.customer!.id,
    expiresOn: expiresOnIST(now),
    note: `Saadaa Sagun ₹500 for order #${o.name.replace(/^#/, '')}`,
  }
}

// ── Shopify ──────────────────────────────────────────────────────────────────────────────────

const ORDER_FIELDS = `id name tags cancelledAt displayFinancialStatus customer { id }
  fulfillments(first: 10) { displayStatus }
  lineItems(first: 25) { nodes { title product { id } } }
  metafield(namespace: "${MF.namespace}", key: "${MF.key}") { value }`

async function ordersMatching(client: ShopifyClient, query: string): Promise<SagunOrder[]> {
  type Page = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: SagunOrder[] } }
  const out: SagunOrder[] = []
  let after: string | null = null
  for (;;) {
    const d: Page = await client.graphql<Page>(
      `query($q: String!, $a: String) { orders(first: 100, after: $a, query: $q, sortKey: UPDATED_AT, reverse: true) {
         pageInfo { hasNextPage endCursor } nodes { ${ORDER_FIELDS} } } }`, { q: query, a: after })
    out.push(...d.orders.nodes)
    if (!d.orders.pageInfo.hasNextPage) return out
    after = d.orders.pageInfo.endCursor
  }
}

type UserErrors = { field?: string[] | null; message: string }[]
const errText = (e: UserErrors) => e.map(x => x.message).join('; ')

async function tagOrder(client: ShopifyClient, orderId: string, tag: string, giftCardId?: string): Promise<void> {
  const d = await retryShopify5xx(() => client.graphql<{ tagsAdd: { userErrors: UserErrors }; metafieldsSet?: { userErrors: UserErrors } }>(
    `mutation($id: ID!, $tags: [String!]!${giftCardId ? ', $m: [MetafieldsSetInput!]!' : ''}) {
       tagsAdd(id: $id, tags: $tags) { userErrors { field message } }
       ${giftCardId ? 'metafieldsSet(metafields: $m) { userErrors { field message } }' : ''} }`,
    { id: orderId, tags: [tag], ...(giftCardId ? { m: [{ ownerId: orderId, ...MF, type: 'single_line_text_field', value: giftCardId }] } : {}) }))
  const errs = [...d.tagsAdd.userErrors, ...(d.metafieldsSet?.userErrors ?? [])]
  if (errs.length) throw new Error(errText(errs))
}

export interface IssueRow { order: string; orderId: string; input: ReturnType<typeof giftCardInput>; giftCardId?: string; notified?: boolean }
export interface RevokeRow { order: string; orderId: string; giftCardId: string | null; balance?: string; usedBeforeRefund?: boolean; alreadyDeactivated?: boolean }
export interface SagunSummary {
  ok: boolean
  dry: boolean
  scanned: { issue: number; revoke: number }
  sagunOrders: number
  issued: IssueRow[]
  /** Orders the ledger says another run already claimed (issued, or in flight / lost reply). */
  alreadyClaimed: string[]
  revoked: RevokeRow[]
  skipped: Partial<Record<SkipReason, string[]>>
  usedBeforeRefund: string[]
  notifyFailed: string[]
  errors: string[]
}

export async function runSagunGiftCards(
  client: ShopifyClient,
  opts: { dry: boolean; actor: { name: string; role: string }; now?: Date; runId?: string | null },
): Promise<SagunSummary> {
  const now = opts.now ?? new Date()
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString()
  const s: SagunSummary = { ok: true, dry: opts.dry, scanned: { issue: 0, revoke: 0 }, sagunOrders: 0, issued: [], alreadyClaimed: [], revoked: [], skipped: {}, usedBeforeRefund: [], notifyFailed: [], errors: [] }

  // ── Issue. The search only narrows (tags can lag); issueDecision re-checks every rule.
  const candidates = await ordersMatching(client, `tag:${DELIVERED_TAG} -tag:${SENT_TAG} updated_at:>='${since}' created_at:>=${SAGUN_START}`)
  s.scanned.issue = candidates.length
  for (const o of candidates.filter(hasSagunLine)) {
    s.sagunOrders++
    const d = issueDecision(o)
    if (!d.issue) { (s.skipped[d.reason] ??= []).push(o.name); continue }
    const row: IssueRow = { order: o.name, orderId: o.id, input: giftCardInput(o, now) }
    s.issued.push(row)
    if (opts.dry) continue

    const claim = await claimGiftCard({
      program: PROGRAM, order_gid: o.id, order_name: o.name, customer_gid: row.input.customerId,
      amount: Number(AMOUNT), expires_on: row.input.expiresOn, run_id: opts.runId ?? null,
    })
    if (claim === 'taken') { s.issued.pop(); s.alreadyClaimed.push(o.name); continue }
    if (claim === 'error') {
      // a missing lock must not turn into a double card: no cards tonight, the next run retries
      s.issued.pop(); s.errors.push(`${o.name}: could not claim the order in the gift card ledger — issuing stopped for tonight`)
      break
    }
    const ledger = claim === 'claimed'

    // giftCardCreate is never retried (a retry after a lost reply would issue a second card)
    let lost = null as string | null
    const c = await client.graphql<{ giftCardCreate: { giftCard: { id: string } | null; userErrors: UserErrors } }>(
      `mutation($input: GiftCardCreateInput!) { giftCardCreate(input: $input) { giftCard { id } userErrors { field message } } }`,
      { input: row.input }).catch(e => {
        lost = e instanceof Error ? e.message : String(e)
        return { giftCardCreate: { giftCard: null, userErrors: [{ message: lost }] } }
      })
    const gc = c.giftCardCreate.giftCard
    if (!gc) {
      s.issued.pop()
      // Shopify refused it → 'failed' (re-claimed next night). No reply → the row stays 'issuing': the card
      // may exist, so it is never re-issued automatically; /giftcards asks a human to check in Shopify.
      if (ledger && !lost) await updateGiftCardIssue(PROGRAM, o.id, { status: 'failed' })
      s.errors.push(`${o.name}: giftCardCreate failed — ${errText(c.giftCardCreate.userErrors)}${ledger && lost ? ' (no reply: check Shopify before re-issuing)' : ''}`)
      continue
    }
    row.giftCardId = gc.id
    if (ledger) await updateGiftCardIssue(PROGRAM, o.id, { status: 'issued', gift_card_gid: gc.id, issued_at: new Date().toISOString() })
    try {
      await tagOrder(client, o.id, SENT_TAG, gc.id)
    } catch (e) {
      // ponytail: an untagged order would get a second card next run, so stop issuing; a human tags it.
      s.errors.push(`${o.name}: card ${gc.id} CREATED but tagging failed (${e instanceof Error ? e.message : e}) — tag "${SENT_TAG}" by hand; issuing stopped`)
      break
    }
    // giftCardCreate has no notify flag in this API version; this sends Shopify's gift card email
    const n = await client.graphql<{ giftCardSendNotificationToCustomer: { userErrors: UserErrors } }>(
      `mutation($id: ID!) { giftCardSendNotificationToCustomer(id: $id) { userErrors { field message } } }`, { id: gc.id })
      .catch(e => ({ giftCardSendNotificationToCustomer: { userErrors: [{ message: String(e) }] } }))
    row.notified = !n.giftCardSendNotificationToCustomer.userErrors.length
    if (!row.notified) s.notifyFailed.push(`${o.name}: ${errText(n.giftCardSendNotificationToCustomer.userErrors)}`)
    else if (ledger) await updateGiftCardIssue(PROGRAM, o.id, { notified: true })
    await logChange(opts.actor.name, opts.actor.role, 'Sagun gift card issued',
      `₹${AMOUNT} gift card ${gc.id} for order ${o.name} (customer ${row.input.customerId}, expires ${row.input.expiresOn})${row.notified ? '' : ' — email NOT sent'}`,
      { entryType: 'New Addition', db: { after: { order: o.name, orderId: o.id, giftCardId: gc.id, ...row.input, notified: row.notified } }, runId: opts.runId })
  }

  // ── Revoke
  const sent = await ordersMatching(client, `tag:${SENT_TAG} -tag:${REVOKED_TAG} updated_at:>='${since}'`)
  s.scanned.revoke = sent.length
  for (const o of sent.filter(revokeDecision)) {
    const id = o.metafield?.value ?? null
    const row: RevokeRow = { order: o.name, orderId: o.id, giftCardId: id }
    if (!id) { s.errors.push(`${o.name}: tagged ${SENT_TAG} but has no ${MF.namespace}.${MF.key} — revoke by hand`); continue }
    try {
      const g = await client.graphql<{ giftCard: { balance: { amount: string }; initialValue: { amount: string }; deactivatedAt: string | null } | null }>(
        `query($id: ID!) { giftCard(id: $id) { balance { amount } initialValue { amount } deactivatedAt } }`, { id })
      if (!g.giftCard) throw new Error(`gift card ${id} not found`)
      row.balance = g.giftCard.balance.amount
      row.usedBeforeRefund = Number(g.giftCard.balance.amount) < Number(g.giftCard.initialValue.amount)
      row.alreadyDeactivated = !!g.giftCard.deactivatedAt
      s.revoked.push(row)
      if (row.usedBeforeRefund) s.usedBeforeRefund.push(`${o.name} (balance ₹${row.balance})`)
      if (opts.dry) continue
      if (!row.alreadyDeactivated) {
        const d = await client.graphql<{ giftCardDeactivate: { userErrors: UserErrors } }>(
          `mutation($id: ID!) { giftCardDeactivate(id: $id) { userErrors { field message } } }`, { id })
        if (d.giftCardDeactivate.userErrors.length) throw new Error(`giftCardDeactivate: ${errText(d.giftCardDeactivate.userErrors)}`)
      }
      await tagOrder(client, o.id, REVOKED_TAG)
      // no row for cards issued before the ledger existed: the update then matches nothing
      await updateGiftCardIssue(PROGRAM, o.id, {
        status: 'revoked', revoked_at: new Date().toISOString(),
        revoke_reason: o.cancelledAt ? 'cancelled' : (o.displayFinancialStatus ?? 'refunded').toLowerCase(),
        used_before_revoke: Math.max(0, Number(g.giftCard.initialValue.amount) - Number(g.giftCard.balance.amount)),
      })
      await logChange(opts.actor.name, opts.actor.role, 'Sagun gift card revoked',
        `gift card ${id} deactivated for order ${o.name} (${o.cancelledAt ? 'cancelled' : o.displayFinancialStatus?.toLowerCase()})${row.usedBeforeRefund ? ` — used before refund, balance ₹${row.balance}` : ''}`,
        { db: { before: { giftCardId: id, balance: row.balance }, after: { deactivated: true, order: o.name } }, runId: opts.runId })
    } catch (e) {
      if (s.revoked.at(-1) === row) s.revoked.pop()
      s.errors.push(`${o.name}: revoke failed — ${e instanceof Error ? e.message : e}`)
    }
  }

  s.ok = s.errors.length === 0
  return s
}
