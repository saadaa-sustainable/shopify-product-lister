import type { ShopifyClient } from '@/lib/shopify-client'
import { retryShopify5xx } from '@/lib/shopify-client'

/** Sets / co-ords / looks (products with custom.set_items) can only be bought whole.
 *  Hourly rule (owner, 1 Dec 2026): if any part is out of stock (total 0) or not ACTIVE, the set goes DRAFT and gets
 *  tag `auto-oos-draft`; when every part is back ACTIVE with stock, sets carrying that tag go ACTIVE again and lose it.
 *  Sets drafted by hand (no tag) are never re-activated. A run that would draft more than MAX_DRAFTS sets stops and
 *  reports instead (a stock-sync glitch must not hide the whole range). */
const TAG = 'auto-oos-draft'
const MAX_DRAFTS = 25

type SetNode = { id: string; title: string; status: string; tags: string[]; m: { value: string } | null }
type Part = { id: string; title: string; status: string; totalInventory: number }

async function setsByQuery(client: ShopifyClient, query: string): Promise<SetNode[]> {
  const out: SetNode[] = []
  let cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: SetNode[] } } = await retryShopify5xx(() => client.graphql(
      'query($q:String!,$c:String){products(first:100,after:$c,query:$q){pageInfo{hasNextPage endCursor} nodes{id title status tags m:metafield(namespace:"custom",key:"set_items"){value}}}}',
      { q: query, c: cursor }))
    out.push(...d.products.nodes.filter(n => n.m?.value))
    if (!d.products.pageInfo.hasNextPage) break
    cursor = d.products.pageInfo.endCursor
  }
  return out
}

export async function syncSetsOos(client: ShopifyClient, opts: { dry?: boolean } = {}) {
  const active = await setsByQuery(client, 'status:active')
  const parked = await setsByQuery(client, `status:draft AND tag:${TAG}`)
  const partsOf = (s: SetNode): string[] => { try { return JSON.parse(s.m!.value) as string[] } catch { return [] } }
  const ids = [...new Set([...active, ...parked].flatMap(partsOf))]
  const parts = new Map<string, Part>()
  for (let i = 0; i < ids.length; i += 100) {
    const d = await retryShopify5xx(() => client.graphql<{ nodes: (Part | null)[] }>(
      'query($ids:[ID!]!){nodes(ids:$ids){... on Product{id title status totalInventory}}}', { ids: ids.slice(i, i + 100) }))
    for (const n of d.nodes) if (n) parts.set(n.id, n)
  }
  const broken = (s: SetNode) => partsOf(s).map(id => parts.get(id))
    .filter(p => !p || p.status !== 'ACTIVE' || p.totalInventory <= 0)
    .map(p => p ? `${p.title}${p.totalInventory <= 0 ? ' (0 stock)' : ''}${p.status !== 'ACTIVE' ? ` (${p.status})` : ''}` : 'missing part')
  const toDraft = active.map(s => ({ s, why: broken(s) })).filter(x => partsOf(x.s).length && x.why.length)
  const toActivate = parked.filter(s => partsOf(s).length && !broken(s).length)
  const result = {
    activeSets: active.length, parkedSets: parked.length,
    drafted: toDraft.map(x => ({ title: x.s.title, why: x.why.join('; ') })),
    activated: toActivate.map(s => s.title),
    stopped: '' as string, errors: [] as string[],
  }
  if (toDraft.length > MAX_DRAFTS) { result.stopped = `${toDraft.length} sets would be drafted (limit ${MAX_DRAFTS}); nothing changed, check stock sync`; return result }
  if (opts.dry) return result
  const run = async (q: string, v: Record<string, unknown>, key: string) => {
    const d = await retryShopify5xx(() => client.graphql<Record<string, { userErrors: { message: string }[] }>>(q, v))
    result.errors.push(...(d[key]?.userErrors ?? []).map(e => e.message))
  }
  for (const { s } of toDraft) {
    await run('mutation($id:ID!,$t:[String!]!){tagsAdd(id:$id,tags:$t){userErrors{message}}}', { id: s.id, t: [TAG] }, 'tagsAdd')
    await run('mutation($p:ProductUpdateInput!){productUpdate(product:$p){userErrors{message}}}', { p: { id: s.id, status: 'DRAFT' } }, 'productUpdate')
  }
  for (const s of toActivate) {
    await run('mutation($p:ProductUpdateInput!){productUpdate(product:$p){userErrors{message}}}', { p: { id: s.id, status: 'ACTIVE' } }, 'productUpdate')
    await run('mutation($id:ID!,$t:[String!]!){tagsRemove(id:$id,tags:$t){userErrors{message}}}', { id: s.id, t: [TAG] }, 'tagsRemove')
  }
  result.errors = result.errors.slice(0, 5)
  return result
}
