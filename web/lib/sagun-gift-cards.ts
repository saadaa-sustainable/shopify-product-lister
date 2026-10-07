import { logChange } from '@/lib/change-log'
import {
  claimGiftCard, getProgram, listerDbEnabled, listPrograms, logGiftCardEvent, updateGiftCardOrder, upsertGiftCards,
  type GiftCardEventInsert, type GiftCardProgram,
} from '@/lib/lister-db'
import { CARD_FIELDS, syncGiftCards, toGiftCardInsert, type RawCard, type SyncSummary } from '@/lib/gift-card-sync'
import { todayIST } from '@/lib/giftcards-format'
import { retryShopify5xx, type ShopifyClient } from '@/lib/shopify-client'

/** "Saadaa Sagun": orders that qualify get a free ₹0 line from GoKwik (product SAGUN_PRODUCT_ID,
 *  title "Saadaa Sagun - ₹500.00", property _gokwik_freebie). That line is not a Shopify gift card,
 *  so Lister issues the real ₹500 card — only once the order is delivered — and deactivates it again
 *  if the order is later cancelled or refunded. Run by /api/cron/sagun-gift-cards (nightly).
 *
 *  Ledger: each order is claimed in the Lister DB (gift_card_orders, unique per program + order) before
 *  giftCardCreate, then marked issued / failed / revoked. A taken claim skips the order, so an order
 *  whose tagging failed never gets a second card. DB switched off → issued as before (tag only); DB on
 *  but the claim fails → no card is issued that night.
 *
 *  Program: value, validity, products, note prefix, email and status come from gift_card_programs
 *  (slug saadaa_sagun); SAGUN_FALLBACK is used when the DB is switched off. Cards are only made while
 *  the program is 'live' — otherwise the orders that would get one are listed in `held`. Revoking runs
 *  whatever the status (cards already sent must still be turned off on refund). Every step writes a
 *  gift_card_events row, and each run ends by mirroring every store gift card into gift_cards. */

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
const CONFLICT_TAG = /undeliver|\brto\b/i

/** What the nightly needs from the program row. */
export interface SagunConfig {
  programId: string | null
  status: string
  amount: number
  /** null = the card never expires */
  validDays: number | null
  productIds: string[]
  notePrefix: string
  notify: boolean
  /** the order (before discounts, after removals) must reach this; 0 = no minimum */
  minOrderValue: number
}
/** Used when the Lister DB is switched off: the flow as it ran before the programs table. */
export const SAGUN_FALLBACK: SagunConfig = {
  programId: null, status: 'live', amount: Number(AMOUNT), validDays: VALID_DAYS, productIds: SAGUN_PRODUCT_IDS, notePrefix: 'Saadaa Sagun', notify: true, minOrderValue: 1499,
}

export const sagunConfigFrom = (p: GiftCardProgram): SagunConfig => ({
  programId: p.id, status: p.status, amount: Number(p.card_value), validDays: p.validity_days,
  // an emptied product list would make every order search match nothing: keep the known products
  productIds: p.trigger_product_gids.length ? p.trigger_product_gids : SAGUN_PRODUCT_IDS,
  notePrefix: p.note_prefix, notify: p.notify_customer, minOrderValue: Number(p.min_order_value ?? 0),
})

/** The saadaa_sagun program. DB off → SAGUN_FALLBACK; DB on but the row unreadable → the fallback values
 *  with `readFailed` (the caller then issues nothing: the lock table is likely failing too). */
export async function loadSagunConfig(): Promise<{ cfg: SagunConfig; readFailed: boolean }> {
  if (!listerDbEnabled()) return { cfg: SAGUN_FALLBACK, readFailed: false }
  const p = await getProgram(PROGRAM)
  return p ? { cfg: sagunConfigFrom(p), readFailed: false } : { cfg: SAGUN_FALLBACK, readFailed: true }
}

export interface SagunOrder {
  id: string
  name: string
  tags: string[]
  cancelledAt: string | null
  displayFinancialStatus: string | null
  customer: { id: string } | null
  fulfillments: { displayStatus: string | null }[]
  lineItems: { nodes: { title: string; product: { id: string } | null; originalUnitPriceSet?: { shopMoney: { amount: string } } | null; currentQuantity?: number }[] }
  metafield: { value: string } | null
}

export type SkipReason = 'already-sent' | 'cancelled' | 'refunded' | 'below-min-order' | 'no-delivered-tag' | 'not-delivered' | 'no-customer'

/** Only the free ₹0 line GoKwik adds counts: a customer who BUYS the ₹500 Saadaa Sagun gift card product
 *  already gets that card from Shopify, so a paid line must never earn a second, free one. */
const isFree = (l: SagunOrder['lineItems']['nodes'][number]) => Number(l.originalUnitPriceSet?.shopMoney.amount ?? 0) === 0

export const hasSagunLine = (o: SagunOrder, productIds: string[] = SAGUN_PRODUCT_IDS) =>
  o.lineItems.nodes.some(l => (productIds.includes(l.product?.id ?? '') || l.title.startsWith('Saadaa Sagun')) && isFree(l))

/** Order value for the minimum: every line at its price before discounts × the quantity still on the order.
 *  GoKwik checks ₹1,499+ in the cart, but the free ₹0 Sagun product is also on the Online Store, so anyone
 *  could add it to a small order — the nightly checks the value itself. */
export const orderValue = (o: SagunOrder) =>
  o.lineItems.nodes.reduce((t, l) => t + Number(l.originalUnitPriceSet?.shopMoney.amount ?? 0) * (l.currentQuantity ?? 1), 0)

/** Should this order (already known to carry the Sagun line) get its card now? */
export function issueDecision(o: SagunOrder, minOrderValue = 0): { issue: true } | { issue: false; reason: SkipReason } {
  const no = (reason: SkipReason) => ({ issue: false as const, reason })
  if (o.tags.includes(SENT_TAG)) return no('already-sent')
  if (o.cancelledAt) return no('cancelled')
  if (BAD_FINANCIAL.has(o.displayFinancialStatus ?? '')) return no('refunded')
  if (orderValue(o) < minOrderValue) return no('below-min-order')
  // the Delivered tag is the signal (owner: tagging an order Delivered sends its card). Some orders carry
  // both Delivered and Undelivered / RTO tags: those also need the fulfillment to say DELIVERED.
  if (!o.tags.includes(DELIVERED_TAG)) return no('no-delivered-tag')
  if (o.tags.some(t => CONFLICT_TAG.test(t)) && !o.fulfillments.some(f => f.displayStatus === 'DELIVERED')) return no('not-delivered')
  if (!o.customer) return no('no-customer')
  return { issue: true }
}

/** Sent, not yet revoked, and now cancelled or refunded (any refund). */
export const revokeDecision = (o: SagunOrder) =>
  o.tags.includes(SENT_TAG) && !o.tags.includes(REVOKED_TAG) && (!!o.cancelledAt || BAD_FINANCIAL.has(o.displayFinancialStatus ?? ''))

const REASON_TEXT: Record<string, string> = { cancelled: 'order cancelled', refunded: 'order refunded', partially_refunded: 'order partly refunded', voided: 'payment voided' }

/** The card's note once it is turned off: the old note + "Turned off 07 Oct 2026 — order cancelled".
 *  null when the note already says so (a re-run must not stack reasons). */
export function revokeNote(old: string | null, reason: string, now: Date, used = 0): string | null {
  if ((old ?? '').includes('Turned off')) return null
  const day = new Date(now.getTime() + 330 * 60_000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const why = REASON_TEXT[reason] ?? `order ${reason.replace(/_/g, ' ')}`
  return `${old ? `${old.trim()} · ` : ''}Turned off ${day} — ${why}${used > 0 ? ` (₹${used} used before)` : ''}`
}

/** Today in IST + `days`, as YYYY-MM-DD. */
export function expiresOnIST(now: Date, days = VALID_DAYS): string {
  const ist = new Date(now.getTime() + 330 * 60_000)
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + days)).toISOString().slice(0, 10)
}

export function giftCardInput(o: SagunOrder, now: Date, cfg: SagunConfig = SAGUN_FALLBACK): { initialValue: string; customerId: string; expiresOn?: string; note: string } {
  return {
    initialValue: cfg.amount.toFixed(2),
    customerId: o.customer!.id,
    ...(cfg.validDays ? { expiresOn: expiresOnIST(now, cfg.validDays) } : {}),
    note: `${cfg.notePrefix} ₹${cfg.amount} for order #${o.name.replace(/^#/, '')}`,
  }
}

// ── Shopify ──────────────────────────────────────────────────────────────────────────────────

const ORDER_FIELDS = `id name tags cancelledAt displayFinancialStatus customer { id }
  fulfillments(first: 10) { displayStatus }
  lineItems(first: 25) { nodes { title product { id } originalUnitPriceSet { shopMoney { amount } } currentQuantity } }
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

async function orderById(client: ShopifyClient, id: string): Promise<SagunOrder | null> {
  const d = await client.graphql<{ order: SagunOrder | null }>(`query($id: ID!) { order(id: $id) { ${ORDER_FIELDS} } }`, { id })
  return d.order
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
  /** The program's status tonight; `fromDb` false = SAGUN_FALLBACK. */
  program: { status: string; fromDb: boolean }
  /** Orders that would get a card, held because the program is not live. */
  held: string[]
  /** The gift_cards mirror (not on dry runs or with the DB off). */
  sync?: SyncSummary
  usedBeforeRefund: string[]
  notifyFailed: string[]
  /** Cards turned off whose note (the reason) could not be written. */
  noteFailed: string[]
  errors: string[]
}

export async function runSagunGiftCards(
  client: ShopifyClient,
  opts: { dry: boolean; actor: { name: string; role: string }; now?: Date; runId?: string | null; /** this one order only (instant run), no card sync */ orderId?: string },
): Promise<SagunSummary> {
  const now = opts.now ?? new Date()
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString()
  const { cfg, readFailed } = await loadSagunConfig()
  const s: SagunSummary = { ok: true, dry: opts.dry, scanned: { issue: 0, revoke: 0 }, sagunOrders: 0, issued: [], alreadyClaimed: [], revoked: [], skipped: {}, program: { status: cfg.status, fromDb: !!cfg.programId }, held: [], usedBeforeRefund: [], notifyFailed: [], noteFailed: [], errors: [] }
  const hold = readFailed || cfg.status !== 'live'
  if (readFailed && !opts.dry) s.errors.push(`could not read the ${PROGRAM} program from the Lister DB — no cards issued tonight`)
  // events are history: none on dry runs (logGiftCardEvent is itself a no-op with the DB off)
  const actor = opts.actor.role === 'system' ? (opts.orderId ? 'instant' : 'nightly') : opts.actor.name
  const ev = (e: Omit<GiftCardEventInsert, 'program_id' | 'run_id' | 'actor'>) =>
    opts.dry ? Promise.resolve() : logGiftCardEvent({ program_id: cfg.programId, run_id: opts.runId ?? null, actor, ...e })
  const cardRow = (c: RawCard) => ({ ...toGiftCardInsert(c, [], todayIST(now), new Date()), program_id: cfg.programId, source: 'program' })

  // ── Issue. The search only narrows (tags can lag); issueDecision re-checks every rule.
  const one = opts.orderId ? await orderById(client, opts.orderId) : null
  const candidates = opts.orderId
    ? (one && one.tags.includes(DELIVERED_TAG) && !one.tags.includes(SENT_TAG) ? [one] : [])
    : await ordersMatching(client, `tag:${DELIVERED_TAG} -tag:${SENT_TAG} updated_at:>='${since}' created_at:>=${SAGUN_START}`)
  s.scanned.issue = candidates.length
  for (const o of candidates.filter(c => hasSagunLine(c, cfg.productIds))) {
    s.sagunOrders++
    const d = issueDecision(o, cfg.minOrderValue)
    if (!d.issue) {
      (s.skipped[d.reason] ??= []).push(o.name)
      await ev({ event: 'skipped', meta: { order: o.name, orderGid: o.id, reason: d.reason } })
      continue
    }
    const row: IssueRow = { order: o.name, orderId: o.id, input: giftCardInput(o, now, cfg) }
    if (hold && !opts.dry) {
      s.held.push(o.name)
      await ev({ event: 'skipped', meta: { order: o.name, orderGid: o.id, reason: readFailed ? 'program-unreadable' : `program-${cfg.status}` } })
      continue
    }
    s.issued.push(row)
    if (opts.dry) continue

    const claim = await claimGiftCard({
      program: PROGRAM, program_id: cfg.programId, order_gid: o.id, order_name: o.name, customer_gid: row.input.customerId,
      amount: cfg.amount, expires_on: row.input.expiresOn ?? null, run_id: opts.runId ?? null,
    }, actor)
    if (claim === 'taken') {
      s.issued.pop(); s.alreadyClaimed.push(o.name)
      await ev({ event: 'skipped', meta: { order: o.name, orderGid: o.id, reason: 'already-claimed' } })
      continue
    }
    if (claim === 'error') {
      // a missing lock must not turn into a double card: no cards tonight, the next run retries
      s.issued.pop(); s.errors.push(`${o.name}: could not claim the order in the gift card ledger — issuing stopped for tonight`)
      await ev({ event: 'failed', meta: { order: o.name, orderGid: o.id, reason: 'claim-failed' } })
      break
    }
    const ledger = claim === 'claimed'

    // giftCardCreate is never retried (a retry after a lost reply would issue a second card).
    // The reply's giftCardCode (full code) is never requested.
    let lost = null as string | null
    const c = await client.graphql<{ giftCardCreate: { giftCard: RawCard | null; userErrors: UserErrors } }>(
      `mutation($input: GiftCardCreateInput!) { giftCardCreate(input: $input) { giftCard { ${CARD_FIELDS} } userErrors { field message } } }`,
      { input: row.input }).catch(e => {
        lost = e instanceof Error ? e.message : String(e)
        return { giftCardCreate: { giftCard: null, userErrors: [{ message: lost }] } }
      })
    const gc = c.giftCardCreate.giftCard
    if (!gc) {
      s.issued.pop()
      // Shopify refused it → 'failed' (re-claimed next night). No reply → the row stays 'issuing': the card
      // may exist, so it is never re-issued automatically; /giftcards asks a human to check in Shopify.
      const orderRow = ledger && !lost ? await updateGiftCardOrder(PROGRAM, o.id, { status: 'failed' }) : null
      s.errors.push(`${o.name}: giftCardCreate failed — ${errText(c.giftCardCreate.userErrors)}${ledger && lost ? ' (no reply: check Shopify before re-issuing)' : ''}`)
      await ev({ event: 'failed', gift_card_order_id: orderRow, meta: { order: o.name, orderGid: o.id, reason: lost ? 'no-reply' : 'refused', error: errText(c.giftCardCreate.userErrors).slice(0, 300) } })
      continue
    }
    row.giftCardId = gc.id
    const card = cardRow(gc)
    const giftCardId = ledger ? (await upsertGiftCards([card]))?.get(gc.id) ?? null : null
    const orderRow = ledger ? await updateGiftCardOrder(PROGRAM, o.id, { status: 'issued', gift_card_gid: gc.id, gift_card_id: giftCardId, issued_at: new Date().toISOString() }) : null
    await ev({ event: 'issued', gift_card_id: giftCardId, gift_card_order_id: orderRow, amount: cfg.amount, meta: { order: o.name, last: gc.lastCharacters } })
    try {
      await tagOrder(client, o.id, SENT_TAG, gc.id)
    } catch (e) {
      // ponytail: an untagged order would get a second card next run, so stop issuing; a human tags it.
      s.errors.push(`${o.name}: card ${gc.id} CREATED but tagging failed (${e instanceof Error ? e.message : e}) — tag "${SENT_TAG}" by hand; issuing stopped`)
      await ev({ event: 'failed', gift_card_id: giftCardId, gift_card_order_id: orderRow, meta: { order: o.name, reason: 'tagging-failed' } })
      break
    }
    if (cfg.notify) {
      // giftCardCreate has no notify flag in this API version; this sends Shopify's gift card email
      const n = await client.graphql<{ giftCardSendNotificationToCustomer: { userErrors: UserErrors } }>(
        `mutation($id: ID!) { giftCardSendNotificationToCustomer(id: $id) { userErrors { field message } } }`, { id: gc.id })
        .catch(e => ({ giftCardSendNotificationToCustomer: { userErrors: [{ message: String(e) }] } }))
      row.notified = !n.giftCardSendNotificationToCustomer.userErrors.length
      if (!row.notified) {
        s.notifyFailed.push(`${o.name}: ${errText(n.giftCardSendNotificationToCustomer.userErrors)}`)
        await ev({ event: 'failed', gift_card_id: giftCardId, gift_card_order_id: orderRow, meta: { order: o.name, reason: 'email-failed' } })
      } else if (ledger) {
        await updateGiftCardOrder(PROGRAM, o.id, { notified: true })
        await upsertGiftCards([{ ...card, notified_at: new Date().toISOString() }])
        await ev({ event: 'emailed', gift_card_id: giftCardId, gift_card_order_id: orderRow, meta: { order: o.name } })
      }
    } else row.notified = false
    await logChange(opts.actor.name, opts.actor.role, 'Sagun gift card issued',
      `₹${cfg.amount} gift card ${gc.id} for order ${o.name} (customer ${row.input.customerId}, expires ${row.input.expiresOn ?? 'never'})${row.notified ? '' : ' — email NOT sent'}`,
      { entryType: 'New Addition', db: { after: { order: o.name, orderId: o.id, giftCardId: gc.id, ...row.input, notified: row.notified } }, runId: opts.runId })
  }

  // ── Revoke (whatever the program status: a card already out must go off on refund)
  const sent = opts.orderId
    ? (one && one.tags.includes(SENT_TAG) && !one.tags.includes(REVOKED_TAG) ? [one] : [])
    : await ordersMatching(client, `tag:${SENT_TAG} -tag:${REVOKED_TAG} updated_at:>='${since}'`)
  s.scanned.revoke = sent.length
  for (const o of sent.filter(revokeDecision)) {
    const id = o.metafield?.value ?? null
    const row: RevokeRow = { order: o.name, orderId: o.id, giftCardId: id }
    if (!id) { s.errors.push(`${o.name}: tagged ${SENT_TAG} but has no ${MF.namespace}.${MF.key} — revoke by hand`); continue }
    try {
      const g = await client.graphql<{ giftCard: RawCard | null }>(`query($id: ID!) { giftCard(id: $id) { ${CARD_FIELDS} } }`, { id })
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
      const reason = o.cancelledAt ? 'cancelled' : (o.displayFinancialStatus ?? 'refunded').toLowerCase()
      // Shopify's gift card timeline takes no app comments, so the reason goes on the card's note (Notes panel)
      const note = revokeNote(g.giftCard.note, reason, now, Number(g.giftCard.initialValue.amount) - Number(g.giftCard.balance.amount))
      if (note) {
        const u = await client.graphql<{ giftCardUpdate: { userErrors: UserErrors } }>(
          `mutation($id: ID!, $input: GiftCardUpdateInput!) { giftCardUpdate(id: $id, input: $input) { userErrors { field message } } }`, { id, input: { note } })
          .catch(e => ({ giftCardUpdate: { userErrors: [{ message: String(e) }] } }))
        if (u.giftCardUpdate.userErrors.length) s.noteFailed.push(`${o.name}: ${errText(u.giftCardUpdate.userErrors)}`)
      }
      const at = new Date().toISOString()
      const giftCardId = (await upsertGiftCards([{ ...cardRow(g.giftCard), status: 'disabled', disabled_at: g.giftCard.deactivatedAt ?? at, disabled_reason: reason }]))?.get(id) ?? null
      // no row for cards issued before the ledger existed: the update then matches nothing
      const used = Math.max(0, Number(g.giftCard.initialValue.amount) - Number(g.giftCard.balance.amount))
      const orderRow = await updateGiftCardOrder(PROGRAM, o.id, {
        status: 'revoked', revoked_at: at, revoke_reason: reason, used_before_revoke: used, ...(giftCardId ? { gift_card_id: giftCardId } : {}),
      })
      await ev({ event: 'revoked', gift_card_id: giftCardId, gift_card_order_id: orderRow, amount: Number(g.giftCard.balance.amount), meta: { order: o.name, reason, used } })
      await logChange(opts.actor.name, opts.actor.role, 'Sagun gift card revoked',
        `gift card ${id} deactivated for order ${o.name} (${o.cancelledAt ? 'cancelled' : o.displayFinancialStatus?.toLowerCase()})${row.usedBeforeRefund ? ` — used before refund, balance ₹${row.balance}` : ''}`,
        { db: { before: { giftCardId: id, balance: row.balance }, after: { deactivated: true, order: o.name } }, runId: opts.runId })
    } catch (e) {
      if (s.revoked.at(-1) === row) s.revoked.pop()
      s.errors.push(`${o.name}: revoke failed — ${e instanceof Error ? e.message : e}`)
      await ev({ event: 'failed', meta: { order: o.name, orderGid: o.id, reason: 'revoke-failed' } })
    }
  }

  // ── Mirror every store gift card into gift_cards (Lister DB only; nothing is written to Shopify)
  if (!opts.dry && !opts.orderId && listerDbEnabled()) {
    const programs = await listPrograms()
    try {
      s.sync = programs ? await syncGiftCards(client, programs, { now, runId: opts.runId }) : { cards: 0, upserted: 0, events: 0, error: 'programs unreadable' }
    } catch (e) {
      s.errors.push(`gift card sync failed — ${e instanceof Error ? e.message : e}`)
    }
  }

  s.ok = s.errors.length === 0
  return s
}
