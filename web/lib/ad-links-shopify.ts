import 'server-only'

import { buildCategory, missingStyles, parsePageConfig, STORE_URL, visitsQuery, type AdCategory, type AdColour, type AdLink, type MissingStyle, type StoreProduct } from './ad-links'
import { clientFromEnv, ShopifyClient } from './shopify-client'
import { STOREFRONT_TOKEN } from './subpage-snapshots'

const API_VERSION = '2025-10'
const TTL = 10 * 60 * 1000

const admin = () => {
  const { SHOPIFY_STORE: store, SHOPIFY_ACCESS_TOKEN: token } = process.env
  return store && token ? new ShopifyClient(store, token, API_VERSION) : clientFromEnv()
}

const FIELDS = `id title handle productType tags totalInventory col: metafield(namespace: "custom", key: "product_variant_name") { value } featuredImage { url }
  priceRange { minVariantPrice { amount } } variants(first: 30) { nodes { sku quantityAvailable selectedOptions { name value } } }`

interface Node {
  id: string; title: string; handle: string; productType: string; tags: string[]; totalInventory: number | null
  col: { value: string } | null
  featuredImage: { url: string } | null
  priceRange: { minVariantPrice: { amount: string } }
  variants: { nodes: { sku: string | null; quantityAvailable: number | null; selectedOptions: { name: string; value: string }[] }[] }
}
type Page = { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: Node[] } } | null

/** Storefront API with the page's own key: the team sees exactly the products a shopper sees. */
async function collectionProducts(handle: string): Promise<StoreProduct[]> {
  const out: StoreProduct[] = []
  let after: string | null = null
  do {
    const res: Response = await fetch(`https://saadaa-design.myshopify.com/api/${API_VERSION}/graphql.json`, {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': STOREFRONT_TOKEN },
      body: JSON.stringify({ query: `query($h: String!, $a: String) { collection(handle: $h) { products(first: 250, after: $a) { pageInfo { hasNextPage endCursor } nodes { ${FIELDS} } } } }`, variables: { h: handle, a: after } }),
    })
    const page: Page = res.ok ? (await res.json()).data?.collection ?? null : null
    if (!page) throw new Error(`Shopify did not return the collection ${handle}.`)
    for (const n of page.products.nodes) {
      const sizes = n.variants.nodes.filter(v => (v.quantityAvailable ?? 0) > 0).map(v => v.selectedOptions.find(o => /size/i.test(o.name))?.value).filter((s): s is string => !!s)
      out.push({ id: n.id, title: n.title, handle: n.handle, sku: n.variants.nodes[0]?.sku || undefined, colour: n.col?.value, productType: n.productType, tags: n.tags, image: n.featuredImage?.url ?? null, price: Number(n.priceRange.minVariantPrice.amount), stock: sizes.length ? Math.max(0, n.totalInventory ?? 0) : 0, sizes: [...new Set(sizes)] })
    }
    after = page.products.pageInfo.hasNextPage ? page.products.pageInfo.endCursor : null
  } while (after)
  return out
}

export interface Catalogue { categories: AdCategory[]; missing: MissingStyle[] }
let memo: { at: number; data: Promise<Catalogue> } | null = null

/** Categories, rows and colours of the live page, and the styles it leaves out. Kept for 10 minutes per server; `fresh` reads again. */
export function loadCatalogue(fresh = false): Promise<Catalogue> {
  if (memo && !fresh && Date.now() - memo.at < TTL) return memo.data
  const data = (async () => {
    const r = await admin().graphql<{ themes: { nodes: { files: { nodes: { body: { content?: string } }[] } }[] } }>(
      `{ themes(first: 1, roles: [MAIN]) { nodes { files(filenames: ["sections/rfs-cro.liquid"], first: 1) { nodes { body { ... on OnlineStoreThemeFileBodyText { content } } } } } } }`)
    const cfg = parsePageConfig(r.themes.nodes[0]?.files.nodes[0]?.body.content ?? '')
    const jobs = [...cfg.cats.w.map(c => ['women', c] as const), ...cfg.cats.m.map(c => ['men', c] as const)]
    // The list of what is missing is extra: when it cannot be read, the links still work.
    const [categories, all] = await Promise.all([
      Promise.all(jobs.map(async ([gender, c]) => buildCategory(gender, c, await collectionProducts(c.coll)))),
      collectionProducts('non-flash-sale').catch(e => { console.error('[ad-links] missing styles', e instanceof Error ? e.message : e); return [] }),
    ])
    return { categories, missing: missingStyles(all, categories) }
  })()
  memo = { at: Date.now(), data }
  data.catch(() => { memo = null })
  return data
}

export type ShortState = 'ready' | 'missing' | 'different' | 'unknown'

/** Opens the short link the way a shopper does and looks where Shopify forwards it. */
export async function shortLinkState(link: AdLink): Promise<ShortState> {
  try {
    const res = await fetch(STORE_URL + link.path, { method: 'HEAD', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (res.status === 404) return 'missing'
    const to = res.headers.get('location')
    if (res.status !== 301 && res.status !== 302 || !to) return 'unknown'
    const u = new URL(to, STORE_URL)
    return u.pathname + u.search === link.target ? 'ready' : 'different'
  } catch { return 'unknown' }
}

/** Gives a colour its own line in Shopify reports: one tag on the product, the same words as its link. Never blocks the link: without it the colour counts under its style. */
export async function addReportTag(colour: AdColour): Promise<void> {
  if (colour.own || !colour.canOwn || !colour.id) return
  try {
    const r = await admin().graphql<{ tagsAdd: { userErrors: { message: string }[] } }>(
      `mutation($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { userErrors { message } } }`, { id: colour.id, tags: [colour.slug] })
    if (!r.tagsAdd.userErrors.length) colour.own = true   // the kept catalogue follows at once
  } catch (e) { console.error('[ad-links] report tag', e instanceof Error ? e.message : e) }
}

/** Makes the short link in Shopify. `permission: false` = the Lister's Shopify app may not manage URL redirects yet. */
export async function createShortLink(link: AdLink): Promise<{ ok: true } | { ok: false; permission: boolean; error: string }> {
  try {
    const r = await admin().graphql<{ urlRedirectCreate: { userErrors: { message: string }[] } }>(
      `mutation($r: UrlRedirectInput!) { urlRedirectCreate(urlRedirect: $r) { urlRedirect { id } userErrors { message } } }`,
      { r: { path: link.path, target: link.target } })
    const error = r.urlRedirectCreate.userErrors.map(e => e.message).join(' ')
    return error ? { ok: false, permission: true, error } : { ok: true }
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Shopify did not answer.'
    return { ok: false, permission: !/access denied|ACCESS_DENIED/i.test(error), error }
  }
}

export async function linkVisits(link: AdLink): Promise<{ visits: number; addedToBag: number } | null> {
  try {
    const r = await admin().graphql<{ shopifyqlQuery: { parseErrors: string[]; tableData: { rows: Record<string, string>[] } | null } }>(
      `query($q: String!) { shopifyqlQuery(query: $q) { parseErrors tableData { rows } } }`, { q: visitsQuery(link) })
    const row = r.shopifyqlQuery.tableData?.rows[0]
    if (r.shopifyqlQuery.parseErrors.length) return null
    return { visits: Number(row?.sessions ?? 0), addedToBag: Number(row?.sessions_with_cart_additions ?? 0) }
  } catch { return null }
}
