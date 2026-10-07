import { listGiftCards, logGiftCardEvent, upsertGiftCards, type GiftCardEventInsert, type GiftCardInsert, type GiftCardProgram } from '@/lib/lister-db'
import { todayIST } from '@/lib/giftcards-format'
import type { ShopifyClient } from '@/lib/shopify-client'

/** The gift_cards mirror: every Shopify gift card (program-made and manual) copied into the Lister DB by
 *  the nightly Sagun task. Shopify stays the source of truth; only the last characters are kept — the
 *  full code is never requested, logged or stored. */

type Money = { amount: string }
export interface RawCard {
  id: string; lastCharacters: string; initialValue: Money; balance: Money; expiresOn: string | null
  enabled: boolean; deactivatedAt?: string | null; createdAt: string; customer: { id: string } | null; note: string | null
}
/** Admin GraphQL selection for a RawCard (no `code`: Shopify only returns it once, on create). */
export const CARD_FIELDS = 'id lastCharacters initialValue { amount } balance { amount } expiresOn enabled deactivatedAt createdAt customer { id } note'

export type GiftCardStatus = 'active' | 'used' | 'expired' | 'disabled'

/** disabled when turned off · used when nothing is left · expired after its expiry day (IST) · else active. */
export function giftCardStatus(c: { enabled: boolean; balance: number; expiresOn: string | null }, today: string): GiftCardStatus {
  if (!c.enabled) return 'disabled'
  if (c.balance <= 0) return 'used'
  return c.expiresOn && c.expiresOn < today ? 'expired' : 'active'
}

/** The program whose note_prefix starts the card note (longest prefix wins), else null = manual. */
export function programForNote<P extends Pick<GiftCardProgram, 'id' | 'note_prefix'>>(note: string | null | undefined, programs: P[]): P | null {
  const n = (note ?? '').trimStart()
  return programs.filter(p => p.note_prefix && n.startsWith(p.note_prefix)).sort((a, b) => b.note_prefix.length - a.note_prefix.length)[0] ?? null
}

export function toGiftCardInsert(c: RawCard, programs: Pick<GiftCardProgram, 'id' | 'note_prefix'>[], today: string, now: Date): GiftCardInsert {
  const program = programForNote(c.note, programs)
  const balance = Number(c.balance.amount)
  return {
    shopify_gift_card_gid: c.id, last_characters: c.lastCharacters, program_id: program?.id ?? null, source: program ? 'program' : 'manual',
    customer_gid: c.customer?.id ?? null, initial_value: Number(c.initialValue.amount), balance, expires_on: c.expiresOn,
    status: giftCardStatus({ enabled: c.enabled, balance, expiresOn: c.expiresOn }, today),
    issued_at: c.createdAt, disabled_at: c.enabled ? null : c.deactivatedAt ?? null, note: c.note, last_synced_at: now.toISOString(),
  }
}

export interface SyncSummary { cards: number; upserted: number; events: number; error?: string }

/** Pulls every gift card (100 a page) and upserts it into gift_cards; a balance that dropped since the
 *  stored row writes a 'redeemed' event (a rise 'balance_changed'), a card that just expired 'expired'.
 *  Shopify errors throw (the task reports them); DB failures are soft and land in `error`. */
export async function syncGiftCards(client: ShopifyClient, programs: GiftCardProgram[], opts: { now: Date; runId?: string | null }): Promise<SyncSummary> {
  type Page = { giftCards: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: RawCard[] } }
  const raw: RawCard[] = []
  for (let after: string | null = null; ;) {
    const d: Page = await client.graphql<Page>(
      `query($a: String) { giftCards(first: 100, after: $a) { pageInfo { hasNextPage endCursor } nodes { ${CARD_FIELDS} } } }`, { a: after })
    raw.push(...d.giftCards.nodes)
    if (!d.giftCards.pageInfo.hasNextPage) break
    after = d.giftCards.pageInfo.endCursor
  }
  const stored = new Map((await listGiftCards() ?? []).map(r => [r.shopify_gift_card_gid, r]))
  const today = todayIST(opts.now)
  const rows = raw.map(c => toGiftCardInsert(c, programs, today, opts.now))
  const ids = await upsertGiftCards(rows)
  if (!ids) return { cards: raw.length, upserted: 0, events: 0, error: 'gift_cards upsert failed (see logs)' }

  const events: GiftCardEventInsert[] = []
  for (const r of rows) {
    const before = stored.get(r.shopify_gift_card_gid)
    const id = ids.get(r.shopify_gift_card_gid)
    if (!before || !id) continue
    const base = { gift_card_id: id, program_id: r.program_id ?? null, run_id: opts.runId ?? null }
    const delta = Math.round((r.balance - Number(before.balance)) * 100) / 100
    if (delta) events.push({ ...base, event: delta < 0 ? 'redeemed' : 'balance_changed', amount: Math.abs(delta), meta: { from: Number(before.balance), to: r.balance } })
    if (r.status === 'expired' && before.status !== 'expired') events.push({ ...base, event: 'expired', amount: r.balance })
  }
  await logGiftCardEvent(...events)
  return { cards: raw.length, upserted: ids.size, events: events.length }
}
