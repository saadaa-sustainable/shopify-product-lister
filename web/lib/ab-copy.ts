import { BRAND_VENDOR } from '@/lib/brand'
import type { ShopifyClient } from '@/lib/shopify-client'
import { baseSku } from '@/lib/sku-base'
import { normalizeNewProductWeights } from '@/lib/new-product-weights'

/** A/B test copy: a hidden twin of a live product on another PDP template, reachable only by its
 *  own link (`<handle>-2`), so ads can split traffic between the two pages. Pure helpers first
 *  (safe in the browser bundle), then the Shopify steps used by the duplicate-products and
 *  ab-copies routes. */

export const AB_TAG = 'ab-hide'
export const AB_SUFFIX = '-2'
export const AB_TEMPLATE = 'pdp-v2'
/** Original tags the copy keeps: the ones that drive offers on the PDP. Everything else would put
 *  the copy on shop pages, so it goes. */
export const AB_KEEP_TAGS = ['Fly Bundles', 'women', 'Women', 'men', 'Men']
export const HIDE_FROM_SEARCH_COLLECTION = 'gid://shopify/Collection/462621278454'
export const FALLBACK_LOCATION = 'gid://shopify/Location/51959562389'
/** The only sales channels a copy stays on. */
export const AB_PUBLICATIONS = [
  { id: 'gid://shopify/Publication/61835542677', name: 'Online Store' },
  { id: 'gid://shopify/Publication/107654807798', name: 'GoKwik' },
  { id: 'gid://shopify/Publication/66765095061', name: 'Shiprocket' },
]
const STORE = 'https://saadaa.in/products/'

export function computeAbTags(originalTags: string[], keepSet: readonly string[] = AB_KEEP_TAGS): { keep: string[]; remove: string[]; final: string[] } {
  const keepS = new Set(keepSet)
  const keep = [...new Set(originalTags.filter(t => keepS.has(t)))]
  const remove = originalTags.filter(t => !keepS.has(t) && t !== AB_TAG)
  return { keep, remove, final: [...keep, AB_TAG] }
}

/** True for an A/B copy. Copies live only on their own PDP, so every nightly listing task
 *  (broken inventory, Most Loved tabs, discover map, sub-page snapshots, Loox) skips them. */
export const isAbHidden = (tags: readonly string[] | null | undefined) => !!tags?.some(t => t.trim().toLowerCase() === AB_TAG)
export const abHandle = (handle: string) => `${handle}${AB_SUFFIX}`
/** "x-2" → "x"; a handle without the suffix is not a copy → null. */
export const originalHandleOf = (copyHandle: string) =>
  copyHandle.endsWith(AB_SUFFIX) && copyHandle.length > AB_SUFFIX.length ? copyHandle.slice(0, -AB_SUFFIX.length) : null
export const productUrl = (handle: string) => `${STORE}${handle}`
export function abUrls(handle: string) {
  return { handle, originalUrl: productUrl(handle), copyUrl: productUrl(abHandle(handle)) }
}

export interface StockVariant { sku: string | null; title: string; available: number }
export interface CopyVariant extends StockVariant { inventoryItemId: string; locationId: string | null }

/** Per-variant `available` to set on the copy so it equals the original. Matched by SKU (the
 *  duplicate keeps SKUs), by variant title when a SKU is blank. `changedOnly` drops variants that
 *  already match. */
export function planStockCopy(original: StockVariant[], copy: CopyVariant[], changedOnly = false) {
  const key = (v: StockVariant) => v.sku?.trim() || `title:${v.title}`
  const qty = new Map(original.map(v => [key(v), v.available]))
  const quantities: { inventoryItemId: string; locationId: string; quantity: number }[] = []
  for (const v of copy) {
    const q = qty.get(key(v))
    if (q === undefined || (changedOnly && q === v.available)) continue
    quantities.push({ inventoryItemId: v.inventoryItemId, locationId: v.locationId ?? FALLBACK_LOCATION, quantity: Math.max(0, q) })
  }
  return { quantities, matched: copy.filter(v => qty.has(key(v))).length, total: copy.length }
}

// ── Browser-facing shapes ──────────────────────────────────────────────────────────────────

export interface AbProduct {
  gid: string
  title: string
  handle: string
  status: string
  code: string
  image: string | null
  price: string
  stock: number
  tags: string[]
  templateSuffix: string | null
  channels: number | null
  sizes: { n: string; q: number }[]
  /** a -2 copy already exists on the store */
  hasCopy?: boolean
}

export interface AbCopyResult {
  ok: boolean
  gid: string
  title: string
  handle: string
  originalUrl: string
  copyUrl: string
  copyId?: string
  stock?: { matched: number; total: number }
  errors: string[]
}

// ── Shopify steps ──────────────────────────────────────────────────────────────────────────

type UserErrors = { field?: string[] | string | null; message: string }[]
const msgs = (ue: UserErrors | undefined) => (ue ?? []).map(e => e.message).join(', ')
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const esc = (v: string) => v.replace(/[\\:()"*]/g, '\\$&')

// List queries take fewer variants per product so their query cost stays under Shopify's 1,000.
const VARIANTS = (n = 100) => `variants(first: ${n}) { nodes { sku title price inventoryQuantity selectedOptions { name value } } }`
const COPY_VARIANTS = (n = 100) => `variants(first: ${n}) { nodes { sku title inventoryQuantity inventoryItem { id inventoryLevels(first: 1) { nodes { location { id } } } } } }`

type VariantNode = { sku: string | null; title: string; price: string; inventoryQuantity: number | null; selectedOptions: { name: string; value: string }[] }
type CopyVariantNode = { sku: string | null; title: string; inventoryQuantity: number | null; inventoryItem: { id: string; inventoryLevels: { nodes: { location: { id: string } }[] } } }

const toStock = (v: { sku: string | null; title: string; inventoryQuantity: number | null }): StockVariant => ({ sku: v.sku, title: v.title, available: v.inventoryQuantity ?? 0 })
const toCopy = (v: CopyVariantNode): CopyVariant => ({ ...toStock(v), inventoryItemId: v.inventoryItem.id, locationId: v.inventoryItem.inventoryLevels.nodes[0]?.location.id ?? null })

/** Products for the A/B page, by SKU code prefix or title words. Existing copies are left out. */
export async function lookupAbProducts(client: ShopifyClient, field: 'sku' | 'title', values: string[]): Promise<AbProduct[]> {
  const terms = values.map(v => v.trim()).filter(Boolean).slice(0, 20)
  if (!terms.length) return []
  const q = `(${terms.map(v => (field === 'sku' ? `sku:${esc(v)}*` : `title:*${esc(v)}*`)).join(' OR ')}) AND -tag:"${AB_TAG}"`
  type R = { products: { nodes: { id: string; title: string; handle: string; status: string; tags: string[]; templateSuffix: string | null; totalInventory: number | null; featuredImage: { url: string } | null; resourcePublicationsCount: { count: number } | null; variants: { nodes: VariantNode[] } }[] } }
  const data = await client.graphql<R>(`query AbLookup($q: String!) {
    products(first: 25, query: $q) { nodes {
      id title handle status tags templateSuffix totalInventory featuredImage { url }
      resourcePublicationsCount(onlyPublished: true) { count }
      ${VARIANTS(20)}
    } }
  }`, { q })
  // handles of copies that already exist, so the page can mark (and not pre-select) those products
  const ex = await client.graphql<{ products: { nodes: { handle: string }[] } }>(`query AbExisting($q: String!) { products(first: 250, query: $q) { nodes { handle } } }`, { q: `tag:"${AB_TAG}"` })
  const existing = new Set(ex.products.nodes.map(n => n.handle))
  return data.products.nodes.map(p => {
    const vs = p.variants.nodes
    return {
      gid: p.id, title: p.title, handle: p.handle, status: p.status,
      code: baseSku(vs.find(v => v.sku)?.sku ?? ''),
      image: p.featuredImage?.url ?? null,
      price: vs[0]?.price ?? '',
      stock: p.totalInventory ?? vs.reduce((s, v) => s + Math.max(0, v.inventoryQuantity ?? 0), 0),
      tags: p.tags, templateSuffix: p.templateSuffix,
      channels: p.resourcePublicationsCount?.count ?? null,
      sizes: vs.map(v => ({ n: v.selectedOptions.find(o => o.name.toLowerCase() === 'size')?.value ?? v.title, q: Math.max(0, v.inventoryQuantity ?? 0) })),
      hasCopy: existing.has(abHandle(p.handle)),
    }
  })
}

async function setStatusActive(client: ShopifyClient, id: string): Promise<string> {
  type U = { productUpdate: { product: { status: string } | null; userErrors: UserErrors } }
  const r = await client.graphql<U>(`mutation AbActivate($product: ProductUpdateInput!) {
    productUpdate(product: $product) { product { status } userErrors { field message } }
  }`, { product: { id, status: 'ACTIVE' } })
  if (r.productUpdate.userErrors.length) throw new Error(msgs(r.productUpdate.userErrors))
  return r.productUpdate.product?.status ?? ''
}

/** Steps 1–8 for one product. Stops at the first step a later one depends on (duplicate, handle);
 *  the rest are best-effort and report into `errors`. */
export async function createAbCopy(client: ShopifyClient, gid: string, opts: { recheckMs?: number } = {}): Promise<AbCopyResult> {
  const errors: string[] = []
  type O = { product: { title: string; handle: string; tags: string[]; variants: { nodes: VariantNode[] } } | null }
  const o = (await client.graphql<O>(`query AbOriginal($id: ID!) { product(id: $id) { title handle tags ${VARIANTS()} } }`, { id: gid })).product
  if (!o) return { ok: false, gid, title: gid, handle: '', originalUrl: '', copyUrl: '', errors: ['Product not found'] }
  const urls = abUrls(o.handle)
  const base = { gid, title: o.title, ...urls }
  const fail = (e: string) => ({ ...base, ok: false, errors: [...errors, e] })

  const target = abHandle(o.handle)
  const taken = await client.graphql<{ productByHandle: { id: string } | null }>(`query AbHandle($handle: String!) { productByHandle(handle: $handle) { id } }`, { handle: target })
  if (taken.productByHandle) return fail(`Handle "${target}" already exists. Skipped.`)

  // 1. duplicate as a draft
  type D = { productDuplicate: { newProduct: { id: string } | null; userErrors: UserErrors } }
  const d = await client.graphql<D>(`mutation AbDuplicate($productId: ID!, $newTitle: String!) {
    productDuplicate(productId: $productId, newTitle: $newTitle, newStatus: DRAFT, includeImages: true) { newProduct { id } userErrors { field message } }
  }`, { productId: gid, newTitle: o.title })
  const copyId = d.productDuplicate.newProduct?.id
  if (d.productDuplicate.userErrors.length || !copyId) return fail(`Duplicate: ${msgs(d.productDuplicate.userErrors) || 'no product returned'}`)
  const withId = { ...base, copyId }

  // 2. handle, template, tags
  type U = { productUpdate: { product: { handle: string } | null; userErrors: UserErrors } }
  const u = await client.graphql<U>(`mutation AbUpdate($product: ProductUpdateInput!) {
    productUpdate(product: $product) { product { handle } userErrors { field message } }
  }`, { product: { id: copyId, vendor: BRAND_VENDOR, handle: target, templateSuffix: AB_TEMPLATE, tags: computeAbTags(o.tags).final } })
  if (u.productUpdate.userErrors.length || u.productUpdate.product?.handle !== target) {
    return { ...withId, ok: false, errors: [...errors, `Update (copy left as draft ${copyId}): ${msgs(u.productUpdate.userErrors) || `handle is ${u.productUpdate.product?.handle}`}`] }
  }

  try {
    await normalizeNewProductWeights(client, copyId)
  } catch (e) {
    return { ...withId, ok: false, errors: [...errors, `Weights could not be verified in grams (copy left as draft ${copyId}): ${e instanceof Error ? e.message : String(e)}`] }
  }

  const step = async (label: string, fn: () => Promise<string | void>) => {
    try { const e = await fn(); if (e) errors.push(`${label}: ${e}`) } catch (e) { errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`) }
  }

  // 3. off search + sitemap
  await step('seo.hidden', async () => {
    const r = await client.graphql<{ metafieldsSet: { userErrors: UserErrors } }>(`mutation AbSeo($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) { userErrors { field message } }
    }`, { metafields: [{ ownerId: copyId, namespace: 'seo', key: 'hidden', type: 'number_integer', value: '1' }] })
    return msgs(r.metafieldsSet.userErrors)
  })

  // 4. Hide from Search collection
  await step('Hide from Search', async () => (await client.addProductsToCollection(HIDE_FROM_SEARCH_COLLECTION, [copyId])).join(', '))

  // 5. stock per SKU
  let stock: AbCopyResult['stock']
  await step('Stock', async () => {
    const c = await client.graphql<{ product: { variants: { nodes: CopyVariantNode[] } } | null }>(`query AbCopyVariants($id: ID!) { product(id: $id) { ${COPY_VARIANTS()} } }`, { id: copyId })
    const plan = planStockCopy(o.variants.nodes.map(toStock), (c.product?.variants.nodes ?? []).map(toCopy))
    stock = { matched: plan.matched, total: plan.total }
    return setAvailable(client, plan.quantities)
  })

  // 6. channels: Online Store, GoKwik, Shiprocket only
  await step('Channels', async () => {
    const keep = new Set(AB_PUBLICATIONS.map(p => p.id))
    const others = (await client.getAllPublications()).filter(p => !keep.has(p.id))
    const out: string[] = []
    if (others.length) {
      const r = await client.graphql<{ publishableUnpublish: { userErrors: UserErrors } }>(`mutation AbUnpublish($id: ID!, $input: [PublicationInput!]!) {
        publishableUnpublish(id: $id, input: $input) { userErrors { field message } }
      }`, { id: copyId, input: others.map(p => ({ publicationId: p.id })) })
      out.push(msgs(r.publishableUnpublish.userErrors))
    }
    const r = await client.graphql<{ publishablePublish: { userErrors: UserErrors } }>(`mutation AbPublish($id: ID!, $input: [PublicationInput!]!) {
      publishablePublish(id: $id, input: $input) { userErrors { field message } }
    }`, { id: copyId, input: AB_PUBLICATIONS.map(p => ({ publicationId: p.id })) })
    out.push(msgs(r.publishablePublish.userErrors))
    return out.filter(Boolean).join(', ')
  })

  // 7. activate; a Shopify Flow may flip new products back, so re-check once
  await step('Activate', async () => {
    await setStatusActive(client, copyId)
    await sleep(opts.recheckMs ?? 3000)
    const s = await client.graphql<{ product: { status: string } | null }>(`query AbStatus($id: ID!) { product(id: $id) { status } }`, { id: copyId })
    if (s.product?.status !== 'ACTIVE') {
      const again = await setStatusActive(client, copyId)
      if (again !== 'ACTIVE') return `status is ${again} after re-asserting ACTIVE`
    }
  })

  return { ...withId, ok: true, stock, errors }
}

// ignoreCompareQuantity is deprecated in 2025-10 and removed in 2026-04: when SHOPIFY_API_VERSION
// moves there, pass `changeFromQuantity: null` on each quantity instead.
async function setAvailable(client: ShopifyClient, quantities: { inventoryItemId: string; locationId: string; quantity: number }[]): Promise<string> {
  if (!quantities.length) return ''
  const r = await client.graphql<{ inventorySetQuantities: { userErrors: UserErrors } }>(`mutation AbStock($input: InventorySetQuantitiesInput!) {
    inventorySetQuantities(input: $input) { userErrors { field message } }
  }`, { input: { name: 'available', reason: 'correction', ignoreCompareQuantity: true, quantities } })
  return msgs(r.inventorySetQuantities.userErrors)
}

/** createAbCopy over many products, three at a time (each product's steps stay in order). */
export async function createAbCopies(client: ShopifyClient, gids: string[]): Promise<AbCopyResult[]> {
  const out: AbCopyResult[] = new Array(gids.length)
  let next = 0
  const worker = async () => {
    while (next < gids.length) {
      const i = next++
      try { out[i] = await createAbCopy(client, gids[i]) } catch (e) {
        out[i] = { ok: false, gid: gids[i], title: gids[i], handle: '', originalUrl: '', copyUrl: '', errors: [e instanceof Error ? e.message : String(e)] }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, gids.length) }, worker))
  return out
}

export interface AbCopyRow {
  copy: { id: string; title: string; handle: string; status: string; image: string | null }
  originalHandle: string | null
  original: { id: string; title: string; status: string } | null
  originalUrl: string | null
  copyUrl: string
}

type CopyNode = { id: string; title: string; handle: string; status: string; tags: string[]; featuredImage?: { url: string } | null; variants: { nodes: CopyVariantNode[] } }
type OriginalNode = { id: string; title: string; status: string; variants: { nodes: VariantNode[] } }

async function fetchPairs(client: ShopifyClient): Promise<{ copy: CopyNode; original: OriginalNode | null; originalHandle: string | null }[]> {
  const copies: CopyNode[] = []
  let cursor: string | null = null
  type P = { products: { nodes: CopyNode[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }
  do {
    const page: P = await client.graphql<P>(`query AbCopies($q: String!, $cursor: String) {
      products(first: 10, query: $q, after: $cursor) { nodes { id title handle status tags featuredImage { url } ${COPY_VARIANTS(30)} } pageInfo { hasNextPage endCursor } }
    }`, { q: `tag:"${AB_TAG}"`, cursor })
    copies.push(...page.products.nodes.filter(p => p.tags.includes(AB_TAG)))
    cursor = page.products.pageInfo.hasNextPage ? page.products.pageInfo.endCursor : null
  } while (cursor)

  const pairs = []
  for (const copy of copies) {
    const originalHandle = originalHandleOf(copy.handle)
    const original = originalHandle
      ? (await client.graphql<{ productByHandle: OriginalNode | null }>(`query AbPair($handle: String!) { productByHandle(handle: $handle) { id title status ${VARIANTS()} } }`, { handle: originalHandle })).productByHandle
      : null
    pairs.push({ copy, original, originalHandle })
  }
  return pairs
}

/** Every product tagged ab-hide, with the original it copies (its handle minus "-2"). */
export async function listAbCopies(client: ShopifyClient): Promise<AbCopyRow[]> {
  return (await fetchPairs(client)).map(({ copy, original, originalHandle }) => ({
    copy: { id: copy.id, title: copy.title, handle: copy.handle, status: copy.status, image: copy.featuredImage?.url ?? null },
    originalHandle,
    original: original && { id: original.id, title: original.title, status: original.status },
    originalUrl: originalHandle && productUrl(originalHandle),
    copyUrl: productUrl(copy.handle),
  }))
}

/** Copies each original's per-SKU available quantity onto its -2 copy (only variants that differ).
 *  A copy whose original is gone is listed in `orphans`, not failed.
 *  ponytail: compares variant totals and writes at the copy's first location; a copy stocked at
 *  several locations needs per-location quantities. */
export async function syncAbStock(client: ShopifyClient): Promise<{ ok: boolean; copies: number; updated: number; orphans: string[]; errors: string[] }> {
  const errors: string[] = []
  const orphans: string[] = []
  let updated = 0
  const pairs = await fetchPairs(client)
  for (const { copy, original } of pairs) {
    if (!original) { orphans.push(copy.handle); continue }
    const plan = planStockCopy(original.variants.nodes.map(toStock), copy.variants.nodes.map(toCopy), true)
    try {
      const e = await setAvailable(client, plan.quantities)
      if (e) errors.push(`${copy.handle}: ${e}`)
      else updated += plan.quantities.length
    } catch (e) {
      errors.push(`${copy.handle}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return { ok: errors.length === 0, copies: pairs.length, updated, orphans, errors }
}
