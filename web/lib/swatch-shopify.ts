import 'server-only'

import { isAbHidden } from './ab-copy'
import { clientFromEnv, ShopifyClient } from './shopify-client'
import { swatchStockTargets, type SwatchFamily, type SwatchProduct, type SwatchStock } from './swatch-rank'

const STORE = 'saadaa-design.myshopify.com'
const STOREFRONT = `https://${STORE}/api/2026-10/graphql.json`
const SWATCH_FIELD = 'swatches: metafield(namespace: "custom", key: "product_variants") { type value compareDigest }'
const PRODUCT_ID = /^gid:\/\/shopify\/Product\/[1-9][0-9]*$/
const SWATCH_TEMPLATES = new Set(['pdp-v2', 'yt-combo-bundle-template'])
const RETRY_LIMIT = 3
// Variant-level publication is not available on the Lister's legacy Admin API.
const CLONE_ADMIN_VERSION = '2026-10'

type Updates = SwatchFamily['updates']
type FamilyState = 'before' | 'after' | 'drift'

interface Metafield {
  type: string
  value: string
  compareDigest: string | null
}

interface Page<T> {
  nodes: T[]
  pageInfo: { endCursor: string | null; hasNextPage: boolean }
}

interface OwnerNode {
  id: string
  handle: string
  onlineStoreUrl: string | null
  templateSuffix: string | null
  swatches: Metafield | null
}

interface ProductNode extends OwnerNode {
  title: string
  tags: string[]
  options: { name: string }[]
  colour: { value: string } | null
  variants: { nodes: { sku: string | null }[] }
}

interface Variant {
  id: string
  selectedOptions: { name: string; value: string }[]
  availableForSale: boolean
}

interface StorefrontVariant extends Variant { quantityAvailable: number | null }
interface CloneVariant extends Variant { sellableOnlineQuantity: number; publishedOnPublication: boolean }

function saadaaClient(version?: string): ShopifyClient {
  if (process.env.SHOPIFY_STORE !== STORE) throw new Error('Swatch order requires the SAADAA Shopify store.')
  if (!version) return clientFromEnv()
  const token = process.env.SHOPIFY_ACCESS_TOKEN
  if (!token) throw new Error('Shopify Admin access is not configured.')
  return new ShopifyClient(STORE, token, version)
}

function chunks<T>(items: T[], size: number): T[][] {
  const batches: T[][] = []
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size))
  return batches
}

function nextPage<T>(page: Page<T>, after: string | null): string | null {
  if (!page.pageInfo.hasNextPage) return null
  const cursor = page.pageInfo.endCursor
  if (!cursor || cursor === after) throw new Error('Shopify returned an invalid pagination cursor.')
  return cursor
}

function readRefs(field: Metafield | null): string[] | null {
  if (field?.type !== 'list.product_reference') return null
  try {
    const refs: unknown = JSON.parse(field.value)
    return Array.isArray(refs) && refs.every(ref => typeof ref === 'string' && PRODUCT_ID.test(ref)) ? refs : null
  } catch {
    return null
  }
}

function productUrl(url: string | null): string | null {
  if (!url) return null
  try {
    const theUrl = new URL(url)
    return theUrl.protocol === 'https:' && ['saadaa.in', 'www.saadaa.in', STORE].includes(theUrl.host) ? url : null
  } catch {
    return null
  }
}

function swatchProduct(node: ProductNode): SwatchProduct {
  const styleCodes = new Set<string>()
  for (const variant of node.variants.nodes) {
    const sku = /^(S[A-Z0-9]+)_[A-Z0-9-]+$/.exec(variant.sku ?? '')?.[1]
    if (sku && sku.length >= 5) styleCodes.add(sku.slice(0, -2))
  }
  return {
    id: node.id,
    handle: node.handle,
    title: node.title,
    label: node.colour?.value.trim() || node.title,
    url: productUrl(node.onlineStoreUrl),
    template: node.templateSuffix ?? '',
    styleCodes: [...styleCodes].sort(),
    refs: readRefs(node.swatches),
    digest: node.swatches?.compareDigest ?? null,
  }
}

const CATALOGUE = `query SwatchCatalogue($after: String) {
  products(first: 150, after: $after, sortKey: ID) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id handle title tags onlineStoreUrl templateSuffix
      options { name }
      ${SWATCH_FIELD}
      colour: metafield(namespace: "custom", key: "product_variant_name") { value }
      variants(first: 2) { nodes { sku } }
    }
  }
}`

async function productNodes(client: ShopifyClient): Promise<Map<string, ProductNode>> {
  const nodes = new Map<string, ProductNode>()
  let after: string | null = null
  do {
    const result: { products: Page<ProductNode> } = await client.graphql(CATALOGUE, { after })
    for (const node of result.products.nodes) {
      if (!PRODUCT_ID.test(node.id) || nodes.has(node.id)) throw new Error('Shopify returned a duplicate or invalid catalogue product.')
      nodes.set(node.id, node)
    }
    after = nextPage(result.products, after)
  } while (after)

  const { productsCount } = await client.graphql<{ productsCount: { count: number; precision: string } }>(
    'query SwatchCatalogueCount { productsCount(limit: null) { count precision } }',
  )
  if (productsCount.precision !== 'EXACT' || productsCount.count !== nodes.size) {
    throw new Error('The Shopify catalogue changed during the scan. Swatch stock was not calculated from the incomplete list.')
  }
  return nodes
}

const STOREFRONT_FIELDS = 'id selectedOptions { name value } availableForSale quantityAvailable'
const STOREFRONT_STOCK = `query SwatchSellableStock($ids: [ID!]!) {
  nodes(ids: $ids) { ... on Product {
    id handle
    variants(first: 32) {
      pageInfo { hasNextPage endCursor }
      nodes { ${STOREFRONT_FIELDS} }
    }
  } }
}`
const MORE_STOREFRONT_STOCK = `query MoreSwatchSellableStock($id: ID!, $after: String!) {
  node(id: $id) { ... on Product {
    id
    variants(first: 64, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { ${STOREFRONT_FIELDS} }
    }
  } }
}`

async function storefront<T>(token: string, query: string, variables: object): Promise<T> {
  for (let attempt = 0; attempt < RETRY_LIMIT; attempt++) {
    let response: Response | null
    try {
      response = await fetch(STOREFRONT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': token },
        body: JSON.stringify({ query, variables }),
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      response = null
    }
    if (response?.ok) {
      const result = await response.json() as { data?: T; errors?: { message: string }[] }
      if (result.errors?.length || !result.data) throw new Error('Shopify refused the Storefront swatch stock query.')
      return result.data
    }
    if (response && ![429, 502, 503, 504].includes(response.status)) {
      throw new Error(`Shopify Storefront swatch stock returned HTTP ${response.status}.`)
    }
    if (attempt + 1 < RETRY_LIMIT) await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt))
  }
  throw new Error('Could not read Shopify Storefront swatch stock after retrying.')
}

function measure<V extends Variant>(variants: V[], quantity: (variant: V) => number | null): SwatchStock | null {
  if (!variants.length) return null
  const sizes = new Set<string>()
  const ids = new Set<string>()
  let units = 0
  let inStock = 0
  for (const variant of variants) {
    const count = quantity(variant)
    const option = variant.selectedOptions[0]
    if (count === null || !Number.isSafeInteger(count) || !option || variant.selectedOptions.length !== 1) return null
    const size = JSON.stringify([option.name, option.value])
    if (sizes.has(size) || ids.has(variant.id)) return null
    sizes.add(size)
    ids.add(variant.id)
    if (variant.availableForSale && count > 0) {
      units += count
      inStock++
    }
  }
  return { sizes: sizes.size, inStock, units }
}

async function readStockBatch(token: string, targets: SwatchProduct[], stock: Map<string, SwatchStock>): Promise<SwatchProduct[]> {
  type StockProduct = { id: string; handle: string; variants: Page<StorefrontVariant> }
  const result = await storefront<{ nodes: (StockProduct | null)[] }>(
    token, STOREFRONT_STOCK, { ids: targets.map(product => product.id) },
  )
  if (result.nodes.length !== targets.length) throw new Error('Shopify Storefront returned an incomplete stock batch.')
  const absent: SwatchProduct[] = []
  for (const [index, target] of targets.entries()) {
    const node = result.nodes[index]
    if (!node) {
      absent.push(target)
      continue
    }
    if (node.id !== target.id || node.handle !== target.handle) throw new Error('Shopify Storefront stock did not match the catalogue.')
    const variants = [...node.variants.nodes]
    let after = nextPage(node.variants, null)
    while (after) {
      const page: { node: { id: string; variants: Page<StorefrontVariant> } | null } = await storefront(
        token, MORE_STOREFRONT_STOCK, { id: node.id, after },
      )
      if (!page.node || page.node.id !== node.id) throw new Error('Shopify Storefront changed a product during the stock scan.')
      variants.push(...page.node.variants.nodes)
      after = nextPage(page.node.variants, after)
    }
    const counts = measure(variants, variant => variant.quantityAvailable)
    if (counts) stock.set(target.id, counts)
  }
  return absent
}

const CLONE_STOCK = `query OnlineStoreCloneStock($ids: [ID!]!, $online: ID!) {
  nodes(ids: $ids) { ... on Product {
    id handle publishedOnPublication(publicationId: $online)
    variants(first: 32) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id selectedOptions { name value } availableForSale sellableOnlineQuantity
        publishedOnPublication(publicationId: $online)
      }
    }
  } }
}`

async function readAbStock(client: ShopifyClient, targets: SwatchProduct[], stock: Map<string, SwatchStock>): Promise<void> {
  if (!targets.length) return
  const publications = (await client.getAllPublications()).filter(publication => publication.name === 'Online Store')
  if (publications.length !== 1) return
  for (const batch of chunks(targets, 20)) {
    const { nodes } = await client.graphql<{ nodes: ({
      id: string; handle: string; publishedOnPublication: boolean; variants: Page<CloneVariant>
    } | null)[] }>(CLONE_STOCK, { ids: batch.map(product => product.id), online: publications[0].id })
    if (nodes.length !== batch.length) throw new Error('Shopify Online Store returned an incomplete A/B stock batch.')
    for (const [index, node] of nodes.entries()) {
      const target = batch[index]
      if (!node || node.id !== target.id || node.handle !== target.handle || !node.publishedOnPublication || node.variants.pageInfo.hasNextPage) continue
      const counts = measure(node.variants.nodes.filter(variant => variant.publishedOnPublication), variant => variant.sellableOnlineQuantity)
      if (counts) stock.set(target.id, counts)
    }
  }
}

export class SwatchReadError extends Error {
  constructor(readonly stage: 'configuration' | 'admin-catalogue' | 'storefront-stock' | 'online-store-clone-stock', cause?: unknown) {
    super(`Swatch stock check failed: ${stage}.`, { cause })
    this.name = 'SwatchReadError'
  }
}

export async function readSwatchCatalogue(): Promise<{ products: SwatchProduct[]; stock: Map<string, SwatchStock> }> {
  const token = process.env.SHOPIFY_STOREFRONT_TOKEN
  if (!token || !process.env.SHOPIFY_ACCESS_TOKEN || process.env.SHOPIFY_STORE !== STORE) {
    throw new SwatchReadError('configuration')
  }
  const nodes = await productNodes(saadaaClient()).catch(error => {
    throw new SwatchReadError('admin-catalogue', error)
  })
  const products = [...nodes.values()].map(swatchProduct)
  const targets = swatchStockTargets(products).filter(product => nodes.get(product.id)?.options.length === 1)
  const stock = new Map<string, SwatchStock>()
  const absent: SwatchProduct[] = []
  // Bound in-flight Storefront queries to match the catalogue-verified inventory scan.
  try {
    for (const group of chunks(chunks(targets, 20), 4)) {
      absent.push(...(await Promise.all(group.map(batch => readStockBatch(token, batch, stock)))).flat())
    }
  } catch (error) {
    throw new SwatchReadError('storefront-stock', error)
  }
  const clones = absent.filter(product => product.handle.endsWith('-2') && isAbHidden(nodes.get(product.id)?.tags))
  if (clones.length) {
    await readAbStock(saadaaClient(CLONE_ADMIN_VERSION), clones, stock).catch(error => {
      throw new SwatchReadError('online-store-clone-stock', error)
    })
  }
  return { products, stock }
}

const READ_FAMILY = `query SwatchFamilyReadback($ids: [ID!]!) {
  nodes(ids: $ids) { ... on Product { id handle onlineStoreUrl templateSuffix ${SWATCH_FIELD} } }
}`
const SET_FAMILY = `mutation SaveStockRankedSwatches($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { userErrors { field code message } }
}`

function sameOrder(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index])
}

function validateUpdates(updates: Updates): void {
  if (updates.length > 25 || new Set(updates.map(update => update.id)).size !== updates.length) {
    throw new Error('A swatch family must fit in one atomic Shopify write.')
  }
  for (const update of updates) {
    const refs = new Set(update.before)
    if (!PRODUCT_ID.test(update.id) || !update.handle || !update.digest.trim() || !refs.has(update.id) ||
        refs.size !== update.before.length || update.after.length !== refs.size ||
        new Set(update.after).size !== refs.size || !update.before.every(ref => PRODUCT_ID.test(ref)) ||
        !update.after.every(ref => refs.has(ref)) || sameOrder(update.before, update.after)) {
      throw new Error('A swatch update must reorder one existing, previously read product reference list.')
    }
  }
}

async function familyState(client: ShopifyClient, updates: Updates): Promise<FamilyState> {
  if (!updates.length) return 'after'
  const { nodes } = await client.graphql<{ nodes: (OwnerNode | null)[] }>(READ_FAMILY, { ids: updates.map(update => update.id) })
  if (nodes.length !== updates.length) return 'drift'
  const states = updates.map((update, index) => {
    const node = nodes[index]
    if (!node || node.id !== update.id || node.handle !== update.handle ||
        !productUrl(node.onlineStoreUrl) || !SWATCH_TEMPLATES.has(node.templateSuffix ?? '')) return 'drift'
    const refs = readRefs(node.swatches)
    if (!refs) return 'drift'
    if (sameOrder(refs, update.after)) return 'after'
    if (sameOrder(refs, update.before) && node.swatches?.compareDigest === update.digest) return 'before'
    return 'drift'
  })
  if (states.every(state => state === 'after')) return 'after'
  if (states.every(state => state === 'before')) return 'before'
  return 'drift'
}

export async function readSwatchFamily(updates: Updates): Promise<FamilyState> {
  validateUpdates(updates)
  return familyState(saadaaClient(), updates)
}

export async function writeSwatchFamily(updates: Updates): Promise<void> {
  validateUpdates(updates)
  const client = saadaaClient()
  const initial = await familyState(client, updates)
  if (initial === 'after') return
  if (initial !== 'before') throw new Error('The swatch family changed since planning. The order was not written.')

  let confirmedResponse = false
  try {
    const result = await client.graphql<{ metafieldsSet: { userErrors: unknown[] } }>(SET_FAMILY, {
      metafields: updates.map(update => ({
        ownerId: update.id, namespace: 'custom', key: 'product_variants', type: 'list.product_reference',
        compareDigest: update.digest, value: JSON.stringify(update.after),
      })),
    })
    confirmedResponse = result.metafieldsSet.userErrors.length === 0
  } catch {
    // A lost response can still represent a committed mutation. Never re-send it blindly.
  }
  if (await familyState(client, updates) !== 'after') {
    throw new Error(confirmedResponse
      ? 'Shopify acknowledged the family write, but readback did not match the planned order.'
      : 'Shopify refused the family write or its outcome could not be verified.')
  }
}
