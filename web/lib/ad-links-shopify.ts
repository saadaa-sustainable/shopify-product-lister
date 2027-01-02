import 'server-only'

import {
  BUILT_IN_PAGES, buildCategory, collectionOpens, engineSetup, GROUPED_PAGES, groupOfPage, isRfsTemplate, leadsLinkedBlock, leftOut, missingStyles, NO_CATEGORY, pageCodes, parseEngine, parsePageConfig,
  placeCategoryPage, placeCollection, placeEngine, placeShopAll, ranksLinkedProduct, RFS_PAGE, shopAllHides, STORE_URL, visitsQuery, type AdCategory, type AdColour, type AdLink, type AdPage, type MissingStyle, type Opens, type StoreProduct,
} from './ad-links'
import { listerDbEnabled, requireListerDb } from './lister-db'
import { clientFromEnv, ShopifyClient } from './shopify-client'
import { STOREFRONT_TOKEN } from './subpage-snapshots'

const API_VERSION = '2025-10'
const TTL = 10 * 60 * 1000

const admin = () => {
  const { SHOPIFY_STORE: store, SHOPIFY_ACCESS_TOKEN: token } = process.env
  return store && token ? new ShopifyClient(store, token, API_VERSION) : clientFromEnv()
}

const FIELDS = `id title handle productType tags totalInventory col: metafield(namespace: "custom", key: "product_variant_name") { value }
  cat: metafield(namespace: "custom", key: "category_filter_name") { value }
  catImg: metafield(namespace: "custom", key: "category_filter_image") { reference { ... on MediaImage { image { url } } } }
  featuredImage { url } priceRange { minVariantPrice { amount } } variants(first: 30) { nodes { sku quantityAvailable selectedOptions { name value } } }`

interface Node {
  id: string; title: string; handle: string; productType: string; tags: string[]; totalInventory: number | null
  col: { value: string } | null
  cat: { value: string } | null
  catImg: { reference: { image: { url: string } } | null } | null
  featuredImage: { url: string } | null
  priceRange: { minVariantPrice: { amount: string } }
  variants: { nodes: { sku: string | null; quantityAvailable: number | null; selectedOptions: { name: string; value: string }[] }[] }
}
type Page = { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: Node[] } } | null

/** The collection is not on the website (or does not exist), so no page can read it. */
export class NotOnWebsite extends Error {}

/** Storefront API with the page's own key: the team sees exactly the products a shopper sees. */
export async function collectionProducts(handle: string): Promise<StoreProduct[]> {
  const out: StoreProduct[] = []
  let after: string | null = null
  do {
    const res: Response = await fetch(`https://saadaa-design.myshopify.com/api/${API_VERSION}/graphql.json`, {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': STOREFRONT_TOKEN },
      body: JSON.stringify({ query: `query($h: String!, $a: String) { collection(handle: $h) { products(first: 250, after: $a) { pageInfo { hasNextPage endCursor } nodes { ${FIELDS} } } } }`, variables: { h: handle, a: after } }),
    })
    if (!res.ok) throw new Error(`Shopify did not answer for ${handle} (${res.status}).`)
    const page: Page = (await res.json()).data?.collection ?? null
    if (!page) throw new NotOnWebsite(`${handle} is not on the website.`)
    for (const n of page.products.nodes) {
      const sizes = n.variants.nodes.filter(v => (v.quantityAvailable ?? 0) > 0).map(v => v.selectedOptions.find(o => /size/i.test(o.name))?.value).filter((s): s is string => !!s)
      out.push({
        id: n.id, title: n.title, handle: n.handle, sku: n.variants.nodes[0]?.sku || undefined, colour: n.col?.value, productType: n.productType, tags: n.tags,
        category: n.cat?.value, categoryImage: n.catImg?.reference?.image?.url ?? null,
        image: n.featuredImage?.url ?? null, price: Number(n.priceRange.minVariantPrice.amount), stock: sizes.length ? Math.max(0, n.totalInventory ?? 0) : 0, sizes: [...new Set(sizes)], sizeCount: n.variants.nodes.length,
      })
    }
    after = page.products.pageInfo.hasNextPage ? page.products.pageInfo.endCursor : null
  } while (after)
  return out
}

/** Files of the live theme, by name. A file Shopify keeps at a web address is downloaded. */
async function themeFiles(names: readonly string[]): Promise<Record<string, string>> {
  const r = await admin().graphql<{ themes: { nodes: { files: { nodes: { filename: string; body: { content?: string; url?: string } }[] } }[] } }>(
    `query($names: [String!]!) { themes(first: 1, roles: [MAIN]) { nodes { files(filenames: $names, first: 10) { nodes { filename body { ... on OnlineStoreThemeFileBodyText { content } ... on OnlineStoreThemeFileBodyUrl { url } } } } } } }`,
    { names })
  const out: Record<string, string> = {}
  for (const f of r.themes.nodes[0]?.files.nodes ?? []) {
    out[f.filename] = f.body.content ?? (f.body.url ? await (await fetch(f.body.url, { cache: 'no-store' })).text() : '')
  }
  return out
}

/** Title and template of a collection, from Shopify's admin. Null when Shopify has no collection with that handle. */
export async function collectionInfo(handle: string): Promise<{ title: string; templateSuffix: string } | null> {
  const r = await admin().graphql<{ collectionByHandle: { title: string; templateSuffix: string | null } | null }>(
    `query($h: String!) { collectionByHandle(handle: $h) { title templateSuffix } }`, { h: handle })
  return r.collectionByHandle ? { title: r.collectionByHandle.title, templateSuffix: r.collectionByHandle.templateSuffix ?? '' } : null
}

export interface Catalogue { page: AdPage; opens: Opens; categories: AdCategory[]; missing: MissingStyle[] }
const memo = new Map<string, { at: number; data: Promise<Catalogue> }>()

/** Categories, rows and colours of one page, and the styles it leaves out. Kept for 10 minutes per server; `fresh` reads again. */
export function loadCatalogue(page: AdPage, fresh = false): Promise<Catalogue> {
  const hit = memo.get(page.id)
  if (hit && !fresh && Date.now() - hit.at < TTL) return hit.data
  const data = build(page)
  memo.set(page.id, { at: Date.now(), data })
  data.catch(() => { if (memo.get(page.id)?.data === data) memo.delete(page.id) })
  return data
}

async function build(page: AdPage): Promise<Catalogue> {
  if (page.kind === 'rfs') return buildRfs(page)
  if (page.kind === 'engine') return buildEngine(page)
  if (page.kind === 'category') return buildCategoryPage(page)
  if (page.kind === 'shopall') return buildShopAll(page)
  return buildCollection(page)
}

/** Risk Free Shopping: the categories and rows are written in the theme section. */
async function buildRfs(page: AdPage): Promise<Catalogue> {
  const files = await themeFiles(['sections/rfs-cro.liquid'])
  const cfg = parsePageConfig(files['sections/rfs-cro.liquid'] ?? '')
  const jobs = [...cfg.cats.w.map(c => ['women', c] as const), ...cfg.cats.m.map(c => ['men', c] as const)]
  // The list of what is missing is extra: when it cannot be read, the links still work.
  const [categories, all] = await Promise.all([
    Promise.all(jobs.map(async ([gender, c]) => buildCategory(gender, c, await collectionProducts(c.coll)))),
    collectionProducts('non-flash-sale').catch(e => { console.error('[ad-links] missing styles', e instanceof Error ? e.message : e); return [] }),
  ])
  return { page, opens: 'product', categories, missing: missingStyles(all, categories) }
}

/** Winter Wear: the Diwali engine. Its rows, order and roundel names come from its script; its two collections from its template. */
async function buildEngine(page: AdPage): Promise<Catalogue> {
  const name = `templates/collection.${page.template}.json`
  const files = await themeFiles([name, 'assets/diwali-special.js'])
  const setup = engineSetup(files[name] ?? '')
  if (!setup) throw new Error(`${page.title}: its template does not name the collections the engine reads.`)
  const rules = parseEngine(files['assets/diwali-special.js'] ?? '')
  const [w, m] = await Promise.all([collectionProducts(setup.women), setup.men ? collectionProducts(setup.men) : Promise.resolve([])])
  const women = placeEngine('women', w, rules), men = placeEngine('men', m, rules)
  return {
    page, opens: rules.opensProduct ? 'product' : 'category',
    categories: [...women.categories, ...men.categories],
    missing: leftOut([...women.left, ...men.left]),
  }
}

const RANKING = 'snippets/saadaa-rank90.liquid'

/** One of the 11 category pages. It draws only the styles its template lists, so a new style can be in the collection and not on the page: it is named as missing. */
async function buildCategoryPage(page: AdPage): Promise<Catalogue> {
  const name = `templates/collection.${page.template}.json`, script = 'assets/category-page.js'
  const [files, products] = await Promise.all([themeFiles([RANKING, script, name]), collectionProducts(page.id)])
  const placed = placeCategoryPage(page, pageCodes(files[name] ?? '', page.gender!), products)
  return { page, opens: ranksLinkedProduct(files[RANKING] ?? '') && leadsLinkedBlock(files[script] ?? '') ? 'product' : 'page', categories: placed.categories, missing: leftOut(placed.left) }
}

/** Shop All, Best Sellers, and the Shop All of one category. Their script opens the row ?category= names; the shared ranking puts the linked colour first in it. */
async function buildShopAll(page: AdPage): Promise<Catalogue> {
  const [info, products] = await Promise.all([collectionInfo(page.id), collectionProducts(page.id)])
  const name = `templates/collection${info?.templateSuffix ? `.${info.templateSuffix}` : ''}.json`
  const files = await themeFiles([RANKING, name])
  const placed = placeShopAll(page, products, shopAllHides(files[name] ?? ''))
  return { page, opens: ranksLinkedProduct(files[RANKING] ?? '') ? 'product' : 'category', categories: placed.categories, missing: leftOut(placed.left) }
}

/** Any other published collection: the category from its category field, the rows by style code. */
async function buildCollection(page: AdPage): Promise<Catalogue> {
  const info = await collectionInfo(page.id)
  const name = info?.templateSuffix ? `templates/collection.${info.templateSuffix}.json` : 'templates/collection.json'
  const files = await themeFiles([name])
  if (isRfsTemplate(files[name] ?? '')) throw new Error(`${page.title} uses the Risk Free Shopping setup; it is not added as a tab.`)
  const placed = placeCollection(await collectionProducts(page.id))
  return { page, opens: collectionOpens(files[name] ?? ''), categories: placed.categories, missing: leftOut(placed.left) }
}

// ── Saved pages (the Lister's own database, table ad_link_pages) ──

export interface SavedPages { pages: AdPage[]; error: string | null }

/** Tabs the team added. A database that cannot be read gives no saved tabs, and says why; the built-in tabs still work. */
export async function savedPages(): Promise<SavedPages> {
  if (!listerDbEnabled()) return { pages: [], error: 'Saved tabs are not set up on this server.' }
  try {
    const { data, error } = await requireListerDb().from('ad_link_pages').select('handle,title').is('removed_at', null).order('added_at', { ascending: true })
    if (error) throw error
    return { pages: (data ?? []).map(r => ({ id: r.handle, title: r.title, kind: 'collection', builtIn: false })), error: null }
  } catch (e) {
    console.error('[ad-links] saved pages', e instanceof Error ? e.message : e)
    return { pages: [], error: 'The saved tabs could not be read. Try again in a minute.' }
  }
}

/** Built-in tabs, then the saved ones. */
export async function listPages(): Promise<{ pages: AdPage[]; error: string | null }> {
  const saved = await savedPages()
  return { pages: [...BUILT_IN_PAGES, ...saved.pages], error: saved.error }
}

/** The page a link belongs to, by its id. Unknown ids are not pages. */
export async function resolvePage(id: string | undefined): Promise<AdPage | null> {
  if (!id || id === RFS_PAGE.id) return RFS_PAGE
  const grouped = GROUPED_PAGES.find(p => p.id === id)
  if (grouped) return grouped
  const { pages } = await listPages()
  return pages.find(p => p.id === id) ?? null
}

export interface PageCheck {
  page: AdPage; opens: Opens
  categories: number; codes: number; products: number; noCategory: number; noCode: number; noGender: number
  missing: MissingStyle[]
}
/** What adding this collection as a tab would show, before anything is saved. Reads only. */
export async function checkCollection(handle: string): Promise<PageCheck> {
  const info = await collectionInfo(handle)
  if (!info) throw new NotOnWebsite(`No collection with the address ${handle}.`)
  const page: AdPage = { id: handle, title: info.title, kind: 'collection', builtIn: false }
  const cat = await loadCatalogue(page, true)
  const colours = cat.categories.flatMap(c => c.rows.flatMap(r => r.colours))
  const noCategory = cat.categories.filter(c => c.name === NO_CATEGORY).flatMap(c => c.rows.flatMap(r => r.colours)).length
  const count = (why: string) => cat.missing.filter(m => m.why === why).reduce((a, m) => a + m.colours, 0)
  return {
    page, opens: cat.opens,
    categories: cat.categories.length,
    codes: new Set(cat.categories.flatMap(c => c.rows.map(r => r.code))).size,
    products: new Set(colours.map(x => x.handle)).size,
    noCategory, noCode: count('No product code tag'), noGender: count('No Women or Men tag'),
    missing: cat.missing,
  }
}

/** Adds a collection as a tab. Its page is checked again here, so the list the team saw is never trusted. */
export async function addPage(handle: string, by: string): Promise<AdPage> {
  const group = groupOfPage(handle)
  if (group) throw new Error(`This page is already in the ${group.title} tab.`)
  const check = await checkCollection(handle)
  if (check.categories === 0) throw new Error(`${check.page.title} has no product with a code and a Women or Men tag, so it has nothing to link to.`)
  const { error } = await requireListerDb().from('ad_link_pages').upsert(
    { handle, title: check.page.title, added_by: by, added_at: new Date().toISOString(), removed_at: null, removed_by: null },
    { onConflict: 'handle' })
  if (error) throw new Error(error.message)
  return check.page
}

/** Takes a tab off the page. Links already made keep working: they live in Shopify, not here. The row stays as history. */
export async function removePage(handle: string, by: string): Promise<void> {
  const { error } = await requireListerDb().from('ad_link_pages').update({ removed_at: new Date().toISOString(), removed_by: by }).eq('handle', handle).is('removed_at', null)
  if (error) throw new Error(error.message)
}

// ── Short links in Shopify ──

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

export async function linkVisits(link: AdLink, page: AdPage): Promise<{ visits: number; addedToBag: number } | null> {
  try {
    const r = await admin().graphql<{ shopifyqlQuery: { parseErrors: string[]; tableData: { rows: Record<string, string>[] } | null } }>(
      `query($q: String!) { shopifyqlQuery(query: $q) { parseErrors tableData { rows } } }`, { q: visitsQuery(link, 30, page) })
    const row = r.shopifyqlQuery.tableData?.rows[0]
    if (r.shopifyqlQuery.parseErrors.length) return null
    return { visits: Number(row?.sessions ?? 0), addedToBag: Number(row?.sessions_with_cart_additions ?? 0) }
  } catch { return null }
}
