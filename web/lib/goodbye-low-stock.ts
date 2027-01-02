import { AB_TAG } from '@/lib/ab-copy'
import { retag } from '@/lib/broken-inventory'
import { loadCredentials } from '@/lib/change-log'
import { PRODUCTION_SHEET_ID } from '@/lib/discontinue'
import { retryShopify5xx, type ShopifyClient } from '@/lib/shopify-client'

/** Low-stock colours live only on the Goodbye Edition page (owner, 22 Dec 2026).
 *  A colour product whose sizes add up to under 15 units goes UNLISTED + `PAUSE` (out of every collection,
 *  Shopify's search and feeds; its link still sells), leaves its siblings' swatch lists and joins the Goodbye page through
 *  custom.goodbye_low_stock on the two Goodbye collections. At 15 or more it comes back everywhere.
 *  Shopify's search skips UNLISTED products, so the theme's search page and dropdown add them back from
 *  custom.goodbye_low_stock_search (owner, 22 Dec 2026: "it should show in search").
 *  That list is also the job's memory: UNLISTED and on the list = hidden by this job. Anything a person
 *  unlisted, drafted or paused by hand is never touched. */
export const LOW_STOCK = 15
const PAUSE = 'PAUSE'
/** Safety stops: a stock-sync glitch must not empty the shop. */
export const MAX_HIDE = 25
export const MAX_SHOW = 60
const MIN_ACTIVE = 300
/** 16 weeks: new launches sell before all their stock is inwarded. */
const NEW_DAYS = 112
const NEW_TAG = 'new_color_launch_products'
const SHEET_TAB = 'OOS as per Production Plan'
const LIST = { namespace: 'custom', key: 'goodbye_low_stock' }
const SEARCH = { namespace: 'custom', key: 'goodbye_low_stock_search' }
export const TABS = { women: 'gid://shopify/Collection/493772538102', men: 'gid://shopify/Collection/493772734710' } as const
type Tab = keyof typeof TABS
export type Lists = Record<Tab, string[]>

export interface Colour {
  id: string; handle: string; title: string; type: string; status: string; tags: string[]; createdAt: string
  options: string[]; sku: string; stock: number
  /** custom.product_variants: the colours its swatches show. Null = no list. */
  swatches: string[] | null
  /** custom.set_items: filled on sets / co-ords / looks. */
  parts: string[]
}
export interface Move { id: string; sku: string; title: string; stock: number }
export interface LowStockPlan { hide: Move[]; show: Move[]; kept: (Move & { why: string })[]; hidden: Set<string>; lists: Lists; stop: string | null }

const gids = (v?: string | null): string[] => { try { const a = JSON.parse(v ?? '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : [] } catch { return [] } }
const has = (p: Colour, tag: string) => p.tags.some(t => t.trim().toLowerCase() === tag.toLowerCase())
const move = (p: Colour): Move => ({ id: p.id, sku: p.sku, title: p.title, stock: p.stock })
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** Which Goodbye tab(s) show it: the title decides, then the style code (SU = both). */
export function tabsOf(p: Pick<Colour, 'title' | 'sku'>): Tab[] {
  if (/^women/i.test(p.title)) return ['women']
  if (/^men/i.test(p.title)) return ['men']
  return p.sku.startsWith('SU') ? ['women', 'men'] : p.sku.startsWith('SM') ? ['men'] : ['women']
}

/** Low, but it stays on the normal pages. */
function keepReason(p: Colour, liveParts: Set<string>, making: Map<string, number>, now: number): string | null {
  if ((making.get(p.sku) ?? 0) > 0) return 'new stock being made'
  if (liveParts.has(p.id)) return 'part of a live set'
  if (/sweat|hoodie/i.test(`${p.type} ${p.title}`)) return 'winter wear (not shown on the Goodbye page)'
  if (has(p, NEW_TAG) || now - Date.parse(p.createdAt) < NEW_DAYS * 864e5) return 'new launch'
  return null
}

export function planLowStock(active: Colour[], hiddenNow: Colour[], lists: Lists, making: Map<string, number>, now = Date.now()): LowStockPlan {
  const liveParts = new Set(active.flatMap(p => p.parts))
  const why = (p: Colour) => keepReason(p, liveParts, making, now)
  // PAUSE on an ACTIVE product = pre-launch or held by hand; other options than Size = a pack, not a colour.
  const colours = active.filter(p => p.options.join() === 'Size' && p.sku && !p.parts.length && !has(p, AB_TAG) && !has(p, PAUSE))
  const low = colours.filter(p => p.stock < LOW_STOCK)
  const hide = low.filter(p => !why(p))
  const show = hiddenNow.filter(p => p.stock >= LOW_STOCK || why(p))
  const showing = new Set(show.map(p => p.id))
  const after = [...hiddenNow.filter(p => !showing.has(p.id)), ...hide]
  const tab = (t: Tab) => {
    const want = after.filter(p => tabsOf(p).includes(t)).map(p => p.id)
    return [...lists[t].filter(id => want.includes(id)), ...want.filter(id => !lists[t].includes(id))]
  }
  const stop = active.length < MIN_ACTIVE ? `only ${active.length} active products were read (expected at least ${MIN_ACTIVE})`
    : hide.length > MAX_HIDE ? `${hide.length} colours would move to Goodbye in one run (limit ${MAX_HIDE}); check the stock sync`
    : show.length > MAX_SHOW ? `${show.length} colours would come back in one run (limit ${MAX_SHOW}); check the stock sync` : null
  return {
    hide: hide.map(move), show: show.map(move), kept: low.filter(p => why(p)).map(p => ({ ...move(p), why: why(p)! })),
    hidden: new Set(after.map(p => p.id)), lists: { women: tab('women'), men: tab('men') }, stop,
  }
}

/** Swatch lists to rewrite: hidden colours leave every visible product's list; a colour coming back rejoins the
 *  family its own list names (a hidden product keeps that list) plus anything launched into it meanwhile. */
export function swatchUpdates(products: Colour[], hidden: Set<string>, back: string[]): { id: string; next: string[] }[] {
  const visible = new Map(products.filter(p => !hidden.has(p.id)).map(p => [p.id, p]))
  const next = new Map<string, string[]>()
  for (const p of visible.values()) if (p.swatches) next.set(p.id, p.swatches.filter(id => !hidden.has(id)))
  for (const id of back) {
    const siblings = (next.get(id) ?? []).filter(s => s !== id && next.has(s))
    const family = [...new Set([...(next.get(id) ?? []), ...siblings.flatMap(s => next.get(s)!), id])]
    if (siblings.length) next.set(id, family)
    for (const s of family) if (s !== id && next.has(s) && !next.get(s)!.includes(id)) next.set(s, [...next.get(s)!, id])
  }
  return [...next].filter(([id, ids]) => !same(ids, visible.get(id)!.swatches!)).map(([id, ids]) => ({ id, next: ids }))
}

/** What the theme's search matches a hidden colour on: name, type, colour code, style code. Lower case, single spaces. */
export function searchText(p: Pick<Colour, 'title' | 'type' | 'sku' | 'tags'>): string {
  const style = p.tags.find(t => /^s[dmu][a-z0-9]{2,4}$/i.test(t.trim())) ?? ''
  return `${p.title} ${p.type} ${p.sku} ${style}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// ── Reads ────────────────────────────────────────────────────────────────────

const FIELDS = `id handle title productType status tags createdAt options { name } variants(first: 30) { nodes { sku inventoryQuantity } }
  pv: metafield(namespace: "custom", key: "product_variants") { value } si: metafield(namespace: "custom", key: "set_items") { value }`
interface Node { id: string; handle: string; title: string; productType: string; status: string; tags: string[]; createdAt: string; options: { name: string }[]
  variants: { nodes: { sku: string | null; inventoryQuantity: number | null }[] }; pv: { value: string } | null; si: { value: string } | null }

/** The colour code most sizes share: one mistyped SKU must not rename the product. */
export function colourCode(skus: (string | null)[]): string {
  const n = new Map<string, number>()
  for (const s of skus) if (s) { const c = s.replace(/_[^_]*$/, '').trim().toUpperCase(); n.set(c, (n.get(c) ?? 0) + 1) }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}
const toColour = (n: Node): Colour => ({
  id: n.id, handle: n.handle, title: n.title, type: n.productType, status: n.status, tags: n.tags, createdAt: n.createdAt, options: n.options.map(o => o.name),
  sku: colourCode(n.variants.nodes.map(v => v.sku)),
  // an oversold size (below 0) must not hide stock another size really has
  stock: n.variants.nodes.reduce((t, v) => t + Math.max(0, v.inventoryQuantity ?? 0), 0),
  swatches: n.pv ? gids(n.pv.value) : null, parts: gids(n.si?.value),
})

async function readActive(client: ShopifyClient): Promise<Colour[]> {
  const out: Colour[] = []
  let c: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: Node[] } } = await retryShopify5xx(() => client.graphql(
      `query($c: String) { products(first: 50, after: $c, query: "status:active") { pageInfo { hasNextPage endCursor } nodes { ${FIELDS} } } }`, { c }))
    out.push(...d.products.nodes.filter(n => n.status === 'ACTIVE').map(toColour))
    if (!d.products.pageInfo.hasNextPage) return out
    c = d.products.pageInfo.endCursor
  }
}

const metaKey = (m: { ownerId: string; key: string }) => `${m.ownerId} ${m.key}`
const tidy = (v?: string | null) => { try { return JSON.stringify(JSON.parse(v ?? '')) } catch { return '' } }

async function readListed(client: ShopifyClient): Promise<{ lists: Lists; hidden: Colour[]; saved: Map<string, string> }> {
  const d = await retryShopify5xx(() => client.graphql<Record<Tab, { m: { value: string } | null; s: { value: string } | null } | null>>(
    `query($women: ID!, $men: ID!) { ${(Object.keys(TABS) as Tab[]).map(t => `${t}: collection(id: $${t}) { m: metafield(namespace: "${LIST.namespace}", key: "${LIST.key}") { value } s: metafield(namespace: "${SEARCH.namespace}", key: "${SEARCH.key}") { value } }`).join(' ')} }`, TABS))
  if (!d.women || !d.men) throw new Error('A Goodbye Edition collection was not found')
  const lists: Lists = { women: gids(d.women.m?.value), men: gids(d.men.m?.value) }
  const saved = new Map((Object.keys(TABS) as Tab[]).flatMap(t => [[metaKey({ ownerId: TABS[t], ...LIST }), tidy(d[t]!.m?.value)], [metaKey({ ownerId: TABS[t], ...SEARCH }), tidy(d[t]!.s?.value)]] as [string, string][]))
  const ids = [...new Set([...lists.women, ...lists.men])], hidden: Colour[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const r = await retryShopify5xx(() => client.graphql<{ nodes: (Node | null)[] }>(`query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { ${FIELDS} } } }`, { ids: ids.slice(i, i + 50) }))
    hidden.push(...r.nodes.filter((n): n is Node => n?.status === 'UNLISTED').map(toColour))
  }
  return { lists, hidden, saved }
}

/** Colour code → pieces in production. Throws when the tab does not look right: guessing would hide colours that are coming back. */
export function parseMaking(rows: unknown[][]): Map<string, number> {
  const at = rows.slice(0, 6).findIndex(r => r.includes('TOTAL (IN PROCESS)'))
  if (at < 0) throw new Error(`Production Sheet tab "${SHEET_TAB}" has no TOTAL (IN PROCESS) column`)
  const col = rows[at].indexOf('TOTAL (IN PROCESS)'), out = new Map<string, number>()
  for (const r of rows.slice(at + 1)) { const code = String(r[6] ?? '').trim().toUpperCase(); if (code) out.set(code, Number(r[col]) || 0) }
  if (out.size < 100) throw new Error(`Production Sheet tab "${SHEET_TAB}" returned only ${out.size} colours`)
  return out
}
async function readMaking(): Promise<Map<string, number>> {
  const credentials = await loadCredentials()
  if (!credentials) throw new Error('Google Sheets access is not configured, so the Production Sheet cannot be read')
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] })
  const res = await google.sheets({ version: 'v4', auth }).spreadsheets.values.get({ spreadsheetId: PRODUCTION_SHEET_ID, range: `'${SHEET_TAB}'!A1:BD6000`, valueRenderOption: 'UNFORMATTED_VALUE' })
  return parseMaking((res.data.values ?? []) as unknown[][])
}

// ── The run ──────────────────────────────────────────────────────────────────

type Meta = { ownerId: string; namespace: string; key: string; type: string; value: string }
async function setMeta(client: ShopifyClient, metafields: Meta[]): Promise<string[]> {
  const errors: string[] = []
  for (let i = 0; i < metafields.length; i += 25) {
    const d = await retryShopify5xx(() => client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
      'mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }', { m: metafields.slice(i, i + 25) }))
    errors.push(...d.metafieldsSet.userErrors.map(e => e.message))
  }
  return errors
}
/** The Goodbye list and, beside it, the search rows of its colours that still have stock. */
const listMeta = (l: Lists, byId: Map<string, Colour>): Meta[] => (Object.keys(TABS) as Tab[]).flatMap(t => [
  { ownerId: TABS[t], ...LIST, type: 'json', value: JSON.stringify(l[t]) },
  { ownerId: TABS[t], ...SEARCH, type: 'json', value: JSON.stringify(l[t].flatMap(id => { const p = byId.get(id); return p && p.stock > 0 ? [[p.handle, searchText(p)]] : [] })) },
])

async function setStatus(client: ShopifyClient, ids: string[], status: 'ACTIVE' | 'UNLISTED', errors: string[]): Promise<Set<string>> {
  const done = new Set<string>()
  for (const id of ids) {
    const d = await retryShopify5xx(() => client.graphql<{ productUpdate: { userErrors: { message: string }[] } }>(
      'mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }', { p: { id, status } }))
    if (d.productUpdate.userErrors.length) errors.push(...d.productUpdate.userErrors.map(e => `${status} ${id}: ${e.message}`))
    else done.add(id)
  }
  return done
}

export interface LowStockResult { hidden: Move[]; shown: Move[]; swatchLists: number; errors: string[] }
export async function runLowStock(client: ShopifyClient, write: boolean): Promise<{ plan: LowStockPlan; swatchLists: number; result: LowStockResult | null }> {
  const [active, { lists, hidden, saved }, making] = await Promise.all([readActive(client), readListed(client), readMaking()])
  const plan = planLowStock(active, hidden, lists, making)
  const all = [...active, ...hidden]
  const planned = swatchUpdates(all, plan.hidden, plan.show.map(p => p.id)).length
  if (!write || plan.stop) return { plan, swatchLists: planned, result: null }

  // Order matters: a run cut short at any step is finished by the next one.
  const errors: string[] = []
  const backIds = plan.show.map(p => p.id)
  const keepBack = (t: Tab) => [...plan.lists[t], ...lists[t].filter(id => backIds.includes(id))]
  const first: Lists = { women: keepBack('women'), men: keepBack('men') }
  const byId = new Map(all.map(p => [p.id, p]))
  const save = async (l: Lists) => {
    const todo = listMeta(l, byId).filter(m => saved.get(metaKey(m)) !== m.value)
    const e = todo.length ? await setMeta(client, todo) : []
    if (!e.length) for (const m of todo) saved.set(metaKey(m), m.value)
    return e
  }
  const e = await save(first)
  if (e.length) throw new Error(`The Goodbye list was not saved, so nothing was moved: ${e.join('; ')}`)
  const hid = await setStatus(client, plan.hide.map(p => p.id), 'UNLISTED', errors)
  const failed = new Set(plan.hide.filter(p => !hid.has(p.id)).map(p => p.id))
  const nowHidden = new Set([...plan.hidden].filter(id => !failed.has(id)))
  errors.push(...await retag(client, 'tagsAdd', all.filter(p => nowHidden.has(p.id) && !has(p, PAUSE)).map(p => p.id), PAUSE))
  const swatches = swatchUpdates(all, nowHidden, backIds)
  errors.push(...await setMeta(client, swatches.map(s => ({ ownerId: s.id, namespace: 'custom', key: 'product_variants', type: 'list.product_reference', value: JSON.stringify(s.next) }))))
  errors.push(...await retag(client, 'tagsRemove', backIds, PAUSE))
  const back = await setStatus(client, backIds, 'ACTIVE', errors)
  if (back.size) {
    const drop = (ids: string[]) => ids.filter(id => !back.has(id))
    errors.push(...await save({ women: drop(first.women), men: drop(first.men) }))
  }
  return { plan, swatchLists: planned, result: { hidden: plan.hide.filter(p => hid.has(p.id)), shown: plan.show.filter(p => back.has(p.id)), swatchLists: swatches.length, errors } }
}
