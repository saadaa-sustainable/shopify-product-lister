import { guardedShopifyFetch, governedStaging, isolatedShopifyConfig } from '@/lib/shopify-change-boundary'
import type { CollectionMetafieldDef } from '@/lib/collection-metafields'
import type { RuleInput } from '@/lib/collection-rules'
import { rgbToHex } from '@/lib/color'

const MAX_RETRIES = 5
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
// Exponential backoff with jitter; honor Retry-After when present.
function backoffMs(attempt: number, retryAfterHeader?: string | null): number {
  const ra = Number(retryAfterHeader)
  if (ra > 0) return ra * 1000
  return Math.min(500 * 2 ** attempt, 8000) + Math.floor(Math.random() * 250)
}

/** Retries an IDEMPOTENT call (metafieldsSet / metafieldsDelete: same input, same end state) when Shopify
 *  answers INTERNAL_SERVER_ERROR or an HTTP 5xx — a one-off failure on Shopify's side. graphql() itself
 *  never retries 5xx, because a create may have gone through; only wrap calls that are safe to repeat. */
export async function retryShopify5xx<T>(fn: () => Promise<T>, tries = 3, wait: (attempt: number) => number = a => backoffMs(a)): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (e) {
      if (attempt + 1 >= tries || !/INTERNAL_SERVER_ERROR|GraphQL HTTP 5\d\d/.test(String(e))) throw e
      await sleep(wait(attempt))
    }
  }
}

export interface CollectionSummary {
  id: string
  title: string
  handle: string
  image: string | null
  productsCount: number
  updatedAt: string
  isSmart: boolean
  /** First few product images (list view only) — the card's photo tray. */
  productImages?: string[]
}

export interface CollectionRuleSet {
  appliedDisjunctively: boolean
  rules: { column: string; relation: string; condition: string }[]
}

export interface CollectionMetafieldValue {
  namespace: string
  key: string
  type: string
  value: string
  /** Display name of the field (for history labels); never sent to Shopify. */
  name?: string
}

export interface CollectionProduct {
  id: string
  title: string
  image: string | null
  status: string
}

export interface CollectionDetail extends CollectionSummary {
  descriptionHtml: string
  templateSuffix: string // '' = default template
  ruleSet: CollectionRuleSet | null
  metafields: CollectionMetafieldValue[]
  products: CollectionProduct[]
  previews: Record<string, string>  // MediaImage GID -> image url (for image-metafield thumbnails)
  refLabels: Record<string, string> // reference GID -> human label (for ref chips)
}

export interface MetafieldDef {
  id: string
  name: string
  namespace: string
  key: string
  type: { name: string }
  validations: { name: string; value: string }[]
}

export class ShopifyClient {
  private store: string
  private token: string
  private version: string
  private graphqlUrl: string
  private headers: Record<string, string>

  // In-memory caches (per API route invocation)
  private productHandleCache = new Map<string, string | null>()
  private metaobjectHandleCache = new Map<string, string | null>()
  private metaobjectTypeCache = new Map<string, string | null>()
  private metafieldDefCache = new Map<string, MetafieldDef>()
  private metafieldDefsLoaded = false
  private publicationsCache: { id: string; name: string }[] | null = null
  private taxonomyCache = new Map<string, string | null>()

  constructor(store: string, token: string, version: string) {
    this.store = store
    this.token = token
    this.version = version
    this.graphqlUrl = `https://${store}/admin/api/${version}/graphql.json`
    this.headers = {
      'X-Shopify-Access-Token': token,
      'Content-Type': 'application/json',
    }
  }

  async graphql<T = Record<string, unknown>>(query: string, variables?: object): Promise<T> {
    // Retry on transient throttling so parallel callers degrade gracefully
    // instead of throwing. Safe: a 429/THROTTLED means the op was NOT applied.
    for (let attempt = 0; ; attempt++) {
      const res = await guardedShopifyFetch(this.graphqlUrl, {
        method: 'POST',
        headers: this.headers,
        body: JSON.stringify({ query, variables: variables ?? {} }),
      })
      if (res.status === 429 && attempt < MAX_RETRIES) {
        await sleep(backoffMs(attempt, res.headers.get('Retry-After')))
        continue
      }
      if (!res.ok) throw new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`)
      const json = await res.json()
      if (json.errors) {
        const throttled = Array.isArray(json.errors)
          && json.errors.some((e: { extensions?: { code?: string } }) => e?.extensions?.code === 'THROTTLED')
        if (throttled && attempt < MAX_RETRIES) {
          await sleep(backoffMs(attempt))
          continue
        }
        throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`)
      }
      return json.data as T
    }
  }

  async restPost(path: string, body: object): Promise<Response> {
    // Retry ONLY on 429 (rate-limited → request was rejected, not processed).
    // Never auto-retry on 5xx/timeout for POSTs: the create may have succeeded
    // and a blind retry would duplicate the product.
    for (let attempt = 0; ; attempt++) {
      const res = await guardedShopifyFetch(`https://${this.store}/admin/api/${this.version}${path}`, {
        method: 'POST',
        headers: this.headers,
        body: JSON.stringify(body),
      })
      if (res.status === 429 && attempt < MAX_RETRIES) {
        await sleep(backoffMs(attempt, res.headers.get('Retry-After')))
        continue
      }
      return res
    }
  }

  async restPut(path: string, body: object): Promise<Response> {
    // PUT is idempotent (same body → same result), so a 429 retry is safe.
    for (let attempt = 0; ; attempt++) {
      const res = await guardedShopifyFetch(`https://${this.store}/admin/api/${this.version}${path}`, {
        method: 'PUT',
        headers: this.headers,
        body: JSON.stringify(body),
      })
      if (res.status === 429 && attempt < MAX_RETRIES) {
        await sleep(backoffMs(attempt, res.headers.get('Retry-After')))
        continue
      }
      return res
    }
  }

  // ── Metafield definitions ────────────────────────────────────────────────

  async loadMetafieldDefinitions(): Promise<void> {
    if (this.metafieldDefsLoaded) return
    const query = `
      query ProductMetafieldDefs($cursor: String) {
        metafieldDefinitions(first: 100, ownerType: PRODUCT, after: $cursor) {
          edges { cursor node { id name namespace key type { name } validations { name value } } }
          pageInfo { hasNextPage endCursor }
        }
      }
    `
    let cursor: string | null = null
    while (true) {
      type MfPage = { metafieldDefinitions: { edges: { node: MetafieldDef }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } }
      const data: MfPage = await this.graphql<MfPage>(query, { cursor })
      for (const { node } of data.metafieldDefinitions.edges) {
        this.metafieldDefCache.set(`${node.namespace}.${node.key}`, node)
      }
      if (!data.metafieldDefinitions.pageInfo.hasNextPage) break
      cursor = data.metafieldDefinitions.pageInfo.endCursor
    }
    this.metafieldDefsLoaded = true
  }

  getMetafieldDef(ns: string, key: string): MetafieldDef | undefined {
    return this.metafieldDefCache.get(`${ns}.${key}`)
  }

  // ── Handle → GID ─────────────────────────────────────────────────────────

  async getProductIdByHandle(handle: string): Promise<string | null> {
    handle = handle.trim()
    if (!handle) return null
    if (this.productHandleCache.has(handle)) return this.productHandleCache.get(handle)!
    const data = await this.graphql<{ productByHandle: { id: string } | null }>(
      `query ($handle: String!) { productByHandle(handle: $handle) { id } }`,
      { handle },
    )
    const gid = data.productByHandle?.id ?? null
    this.productHandleCache.set(handle, gid)
    return gid
  }

  async getMetaobjectTypeForDef(defGid: string): Promise<string | null> {
    if (this.metaobjectTypeCache.has(defGid)) return this.metaobjectTypeCache.get(defGid)!
    const data = await this.graphql<{ metaobjectDefinition: { type: string } | null }>(
      `query ($id: ID!) { metaobjectDefinition(id: $id) { type } }`,
      { id: defGid },
    )
    const type = data.metaobjectDefinition?.type ?? null
    this.metaobjectTypeCache.set(defGid, type)
    return type
  }

  async getMetaobjectIdByHandle(typeStr: string, handle: string): Promise<string | null> {
    handle = handle.trim()
    if (!handle || !typeStr) return null
    const cacheKey = `${typeStr}::${handle}`
    if (this.metaobjectHandleCache.has(cacheKey)) return this.metaobjectHandleCache.get(cacheKey)!
    const data = await this.graphql<{ metaobjectByHandle: { id: string } | null }>(
      `query ($handle: MetaobjectHandleInput!) { metaobjectByHandle(handle: $handle) { id } }`,
      { handle: { type: typeStr, handle } },
    )
    const gid = data.metaobjectByHandle?.id ?? null
    this.metaobjectHandleCache.set(cacheKey, gid)
    return gid
  }

  static extractMetaobjectDefinitionId(def: MetafieldDef): string | null {
    for (const v of def.validations ?? []) {
      if (v.name === 'metaobject_definition_id') return v.value
    }
    return null
  }

  // ── Publications ──────────────────────────────────────────────────────────

  async getAllPublications(): Promise<{ id: string; name: string }[]> {
    if (this.publicationsCache) return this.publicationsCache
    const query = `
      query AllPubs($cursor: String) {
        publications(first: 50, after: $cursor) {
          edges { cursor node { id name } }
          pageInfo { hasNextPage endCursor }
        }
      }
    `
    const pubs: { id: string; name: string }[] = []
    let cursor: string | null = null
    while (true) {
      type PubPage = { publications: { edges: { node: { id: string; name: string } }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } }
      const data: PubPage = await this.graphql<PubPage>(query, { cursor })
      for (const { node } of data.publications.edges) pubs.push(node)
      if (!data.publications.pageInfo.hasNextPage) break
      cursor = data.publications.pageInfo.endCursor
    }
    this.publicationsCache = pubs
    return pubs
  }

  // ── Taxonomy / category ───────────────────────────────────────────────────

  async findTaxonomyCategoryId(search: string): Promise<string | null> {
    if (!search) return null
    const key = search.trim().toLowerCase()
    if (this.taxonomyCache.has(key)) return this.taxonomyCache.get(key)!
    try {
      const data = await this.graphql<{ taxonomy: { categories: { edges: { node: { id: string } }[] } } }>(
        `query SearchTax($q: String!) { taxonomy { categories(first: 5, search: $q) { edges { node { id name fullName } } } } }`,
        { q: search },
      )
      const gid = data.taxonomy.categories.edges[0]?.node.id ?? null
      this.taxonomyCache.set(key, gid)
      return gid
    } catch {
      this.taxonomyCache.set(key, null)
      return null
    }
  }

  async setProductCategory(productGid: string, categoryGid: string): Promise<string[]> {
    const data = await this.graphql<{ productUpdate: { userErrors: { field: string; message: string }[] } }>(
      `mutation UpdCat($product: ProductUpdateInput!) {
        productUpdate(product: $product) {
          product { id }
          userErrors { field message }
        }
      }`,
      { product: { id: productGid, category: categoryGid } },
    )
    return data.productUpdate.userErrors.map(u => `${u.field}: ${u.message}`)
  }

  async publishToAllChannels(productGid: string): Promise<{ published: number; errors: string[] }> {
    let publications: { id: string; name: string }[]
    try {
      publications = await this.getAllPublications()
    } catch (e) {
      return {
        published: 0,
        errors: [
          `Could not list sales channels. Most likely cause: your Shopify app needs 'read_publications' and 'write_publications' scopes. Underlying error: ${e}`,
        ],
      }
    }

    if (!publications.length) return { published: 0, errors: [] }

    // Publish to all channels in a single GraphQL call (not one per channel)
    const mutation = `
      mutation Publish($id: ID!, $input: [PublicationInput!]!) {
        publishablePublish(id: $id, input: $input) {
          publishable { ... on Product { id } }
          userErrors { field message }
        }
      }
    `
    try {
      const data = await this.graphql<{ publishablePublish: { userErrors: { field: string; message: string }[] } }>(
        mutation,
        { id: productGid, input: publications.map(p => ({ publicationId: p.id })) },
      )
      const ue = data.publishablePublish.userErrors
      if (ue.length) {
        return { published: publications.length - ue.length, errors: ue.map(u => u.message) }
      }
      return { published: publications.length, errors: [] }
    } catch (e) {
      return { published: 0, errors: [String(e)] }
    }
  }

  async findVariantsBySku(skus: string[]): Promise<Array<{ sku: string; productTitle: string }>> {
    if (skus.length === 0) return []

    const queryStr = skus.map(s => `sku:"${s}"`).join(' OR ')

    const gql = `
      query FindVariantsBySku($q: String!) {
        productVariants(first: 250, query: $q) {
          edges {
            node {
              sku
              product {
                title
              }
            }
          }
        }
      }
    `

    type VariantsResult = {
      productVariants: {
        edges: Array<{ node: { sku: string; product: { title: string } } }>
      }
    }

    const data = await this.graphql<VariantsResult>(gql, { q: queryStr })
    const edges = data?.productVariants?.edges ?? []
    return edges.map(e => ({
      sku: e.node.sku,
      productTitle: e.node.product.title,
    }))
  }

  async findProductsByTitle(titles: string[]): Promise<string[]> {
    if (titles.length === 0) return []

    const queryStr = titles.map(t => `title:"${t.replace(/"/g, '\\"')}"`).join(' OR ')

    const gql = `
      query FindProductsByTitle($q: String!) {
        products(first: 250, query: $q) {
          edges {
            node {
              title
            }
          }
        }
      }
    `

    type ProductsResult = {
      products: { edges: Array<{ node: { title: string } }> }
    }

    const data = await this.graphql<ProductsResult>(gql, { q: queryStr })
    return (data?.products?.edges ?? []).map(e => e.node.title)
  }

  // ── Collections ─────────────────────────────────────────────────────────

  async listCollections(opts: { q?: string; type?: 'smart' | 'custom'; first?: number }): Promise<CollectionSummary[]> {
    const parts: string[] = []
    if (opts.q?.trim()) parts.push(`(title:*${opts.q.trim()}* OR handle:*${opts.q.trim()}*)`)
    if (opts.type) parts.push(`collection_type:${opts.type}`)
    const query = parts.join(' AND ') || null

    type Node = { id: string; title: string; handle: string; updatedAt: string; image: { url: string } | null; productsCount: { count: number } | null; ruleSet: { appliedDisjunctively: boolean } | null; products: { nodes: { featuredImage: { url: string } | null }[] } | null }
    const data = await this.graphql<{ collections: { edges: { node: Node }[] } }>(
      `query Cols($q: String, $first: Int!) {
        collections(first: $first, sortKey: ID, reverse: true, query: $q) {
          edges { node { id title handle updatedAt image { url } productsCount { count } ruleSet { appliedDisjunctively } products(first: 9) { nodes { featuredImage { url } } } } }
        }
      }`,
      { q: query, first: opts.first ?? 25 },
    )
    return (data?.collections?.edges ?? []).map(({ node }) => ({
      id: node.id,
      title: node.title,
      handle: node.handle,
      image: node.image?.url ?? null,
      productsCount: node.productsCount?.count ?? 0,
      updatedAt: node.updatedAt,
      isSmart: node.ruleSet != null,
      productImages: (node.products?.nodes ?? []).map(p => p.featuredImage?.url).filter((u): u is string => !!u),
    }))
  }

  async getCollection(id: string): Promise<CollectionDetail | null> {
    type RawProduct = { id: string; title: string; status: string; featuredImage: { url: string } | null }
    type RefNode = { __typename: string; id?: string; image?: { url: string } | null; displayName?: string; title?: string }
    type RawMf = CollectionMetafieldValue & { reference: RefNode | null; references: { nodes: RefNode[] } | null }
    type Raw = {
      id: string; title: string; handle: string; descriptionHtml: string | null; updatedAt: string; templateSuffix: string | null
      image: { url: string } | null; productsCount: { count: number } | null
      ruleSet: CollectionRuleSet | null
      metafields: { edges: { node: RawMf }[] }
      products: { edges: { node: RawProduct }[] }
    }
    const refFragments = `
      __typename
      ... on MediaImage { id image { url } }
      ... on Metaobject { id displayName }
      ... on Product { id title }
      ... on Collection { id title }
    `
    const data = await this.graphql<{ collection: Raw | null }>(
      `query Col($id: ID!) {
        collection(id: $id) {
          id title handle descriptionHtml updatedAt templateSuffix
          image { url }
          productsCount { count }
          ruleSet { appliedDisjunctively rules { column relation condition } }
          metafields(first: 100) {
            edges { node {
              namespace key type value
              reference { ${refFragments} }
              references(first: 30) { nodes { ${refFragments} } }
            } }
          }
          products(first: 50, sortKey: COLLECTION_DEFAULT) {
            edges { node { id title status featuredImage { url } } }
          }
        }
      }`,
      { id },
    )
    const c = data.collection
    if (!c) return null

    const previews: Record<string, string> = {}
    const refLabels: Record<string, string> = {}
    const addNode = (n: RefNode | null | undefined) => {
      if (!n || !n.id) return
      if (n.image?.url) previews[n.id] = n.image.url
      const label = n.displayName ?? n.title
      if (label) refLabels[n.id] = label
    }
    for (const e of c.metafields.edges) {
      addNode(e.node.reference)
      for (const n of e.node.references?.nodes ?? []) addNode(n)
    }

    return {
      id: c.id,
      title: c.title,
      handle: c.handle,
      descriptionHtml: c.descriptionHtml ?? '',
      templateSuffix: c.templateSuffix ?? '',
      updatedAt: c.updatedAt,
      image: c.image?.url ?? null,
      productsCount: c.productsCount?.count ?? 0,
      isSmart: c.ruleSet != null,
      ruleSet: c.ruleSet,
      metafields: c.metafields.edges.map(e => ({ namespace: e.node.namespace, key: e.node.key, type: e.node.type, value: e.node.value })),
      products: (c.products?.edges ?? []).map(e => ({
        id: e.node.id,
        title: e.node.title,
        image: e.node.featuredImage?.url ?? null,
        status: e.node.status,
      })),
      previews,
      refLabels,
    }
  }

  async loadCollectionMetafieldDefinitions(): Promise<CollectionMetafieldDef[]> {
    const out: CollectionMetafieldDef[] = []
    let cursor: string | null = null
    const query = `
      query Defs($cursor: String) {
        metafieldDefinitions(first: 100, ownerType: COLLECTION, after: $cursor) {
          edges { node { id name namespace key type { name } description validations { name value } } }
          pageInfo { hasNextPage endCursor }
        }
      }`
    while (true) {
      type RawDef = { id: string; name: string; namespace: string; key: string; type: { name: string }; description: string | null; validations: { name: string; value: string }[] }
      type Page = { metafieldDefinitions: { edges: { node: RawDef }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } }
      const data: Page = await this.graphql<Page>(query, { cursor })
      for (const { node } of data.metafieldDefinitions.edges) {
        const moDef = (node.validations ?? []).find(v => v.name === 'metaobject_definition_id')?.value ?? null
        out.push({
          id: node.id, name: node.name, namespace: node.namespace, key: node.key,
          type: node.type.name, description: node.description ?? undefined, metaobjectDefinitionId: moDef,
        })
      }
      if (!data.metafieldDefinitions.pageInfo.hasNextPage) break
      cursor = data.metafieldDefinitions.pageInfo.endCursor
    }
    return out
  }

  async createCollection(input: {
    title: string
    descriptionHtml?: string
    imageSrc?: string | null
    ruleSet?: { appliedDisjunctively: boolean; rules: RuleInput[] } | null
  }): Promise<{ id: string; handle: string; userErrors: string[] }> {
    const collectionInput: Record<string, unknown> = { title: input.title }
    if (input.descriptionHtml) collectionInput.descriptionHtml = input.descriptionHtml
    if (input.imageSrc) collectionInput.image = { src: input.imageSrc }
    if (input.ruleSet) collectionInput.ruleSet = input.ruleSet

    const data = await this.graphql<{ collectionCreate: { collection: { id: string; handle: string } | null; userErrors: { field: string; message: string }[] } }>(
      `mutation Create($input: CollectionInput!) {
        collectionCreate(input: $input) { collection { id handle } userErrors { field message } }
      }`,
      { input: collectionInput },
    )
    const r = data.collectionCreate
    return { id: r.collection?.id ?? '', handle: r.collection?.handle ?? '', userErrors: r.userErrors.map(u => `${u.field}: ${u.message}`) }
  }

  async addProductsToCollection(collectionId: string, productIds: string[]): Promise<string[]> {
    if (!productIds.length) return []
    const data = await this.graphql<{ collectionAddProducts: { userErrors: { field: string; message: string }[] } }>(
      `mutation Add($id: ID!, $productIds: [ID!]!) {
        collectionAddProducts(id: $id, productIds: $productIds) { userErrors { field message } }
      }`,
      { id: collectionId, productIds },
    )
    return (data.collectionAddProducts?.userErrors ?? []).map(u => u.message)
  }

  /** Current raw values of some collection metafields, keyed "namespace.key" (missing = ''). */
  async getCollectionMetafieldValues(collectionId: string, fields: { namespace: string; key: string }[]): Promise<Record<string, string>> {
    if (!fields.length) return {}
    const sel = fields.map((f, i) => `m${i}: metafield(namespace: ${JSON.stringify(f.namespace)}, key: ${JSON.stringify(f.key)}) { value }`).join(' ')
    const data = await this.graphql<{ collection: Record<string, { value: string } | null> | null }>(
      `query CurVals($id: ID!) { collection(id: $id) { ${sel} } }`, { id: collectionId },
    )
    const out: Record<string, string> = {}
    fields.forEach((f, i) => { out[`${f.namespace}.${f.key}`] = data.collection?.[`m${i}`]?.value ?? '' })
    return out
  }

  /** Image / file URL for each file GID (MediaImage or GenericFile). Unknown or still-processing files are omitted. */
  async fileUrls(gids: string[]): Promise<Record<string, string>> {
    const ids = [...new Set(gids.filter(g => g.startsWith('gid://')))]
    if (!ids.length) return {}
    const data = await this.graphql<{ nodes: ({ id: string; image?: { url: string } | null; url?: string } | null)[] }>(
      `query FileUrls($ids: [ID!]!) { nodes(ids: $ids) { ... on MediaImage { id image { url } } ... on GenericFile { id url } } }`, { ids },
    )
    const out: Record<string, string> = {}
    for (const n of data.nodes ?? []) {
      const u = n?.image?.url ?? n?.url
      if (n?.id && u) out[n.id] = u
    }
    return out
  }

  async setCollectionMetafields(ownerId: string, metafields: CollectionMetafieldValue[]): Promise<string[]> {
    if (!metafields.length) return []
    const data = await retryShopify5xx(() => this.graphql<{ metafieldsSet: { userErrors: { field: string; message: string }[] } }>(
      `mutation Set($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) { userErrors { field message } }
      }`,
      { metafields: metafields.map(m => ({ ownerId, namespace: m.namespace, key: m.key, type: m.type, value: m.value })) },
    ))
    return (data.metafieldsSet?.userErrors ?? []).map(u => `${u.field}: ${u.message}`)
  }

  // Delete (clear) collection metafields. Used when a field is emptied — Shopify
  // can't "set" an empty file_reference, so removal must go through metafieldsDelete.
  async deleteCollectionMetafields(ownerId: string, fields: { namespace: string; key: string }[]): Promise<string[]> {
    if (!fields.length) return []
    const data = await retryShopify5xx(() => this.graphql<{ metafieldsDelete: { userErrors: { field: string; message: string }[] } }>(
      `mutation Del($metafields: [MetafieldIdentifierInput!]!) {
        metafieldsDelete(metafields: $metafields) { userErrors { field message } }
      }`,
      { metafields: fields.map(f => ({ ownerId, namespace: f.namespace, key: f.key })) },
    ))
    return (data.metafieldsDelete?.userErrors ?? []).map(u => `${u.field}: ${u.message}`)
  }

  async uploadFileWebp(opts: { filename: string; mimeType: string; bytes: Uint8Array }): Promise<{ gid: string; url: string }> {
    const staged = await this.graphql<{ stagedUploadsCreate: { stagedTargets: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }[]; userErrors: { message: string }[] } }>(
      `mutation Staged($input: [StagedUploadInput!]!) {
        stagedUploadsCreate(input: $input) {
          stagedTargets { url resourceUrl parameters { name value } }
          userErrors { message }
        }
      }`,
      { input: [{ resource: 'FILE', filename: opts.filename, mimeType: opts.mimeType, httpMethod: 'POST' }] },
    )
    const target = staged.stagedUploadsCreate.stagedTargets[0]
    if (!target) throw new Error('Staged upload target missing: ' + JSON.stringify(staged.stagedUploadsCreate.userErrors))

    const form = new FormData()
    for (const p of target.parameters) form.append(p.name, p.value)
    // Slice the exact byte range — Buffer.from() can return a view into Node's shared
    // pool, so opts.bytes.buffer may be larger than the data. .slice() copies just this view.
    const fileBytes = opts.bytes.buffer.slice(opts.bytes.byteOffset, opts.bytes.byteOffset + opts.bytes.byteLength) as ArrayBuffer
    form.append('file', new Blob([fileBytes], { type: opts.mimeType }), opts.filename)
    if (governedStaging()) throw new Error('Governed staged uploads require a dedicated approved adapter')
    const up = await fetch(target.url, { method: 'POST', body: form })
    if (!up.ok && up.status !== 201) throw new Error(`Staged upload failed: HTTP ${up.status}: ${await up.text()}`)

    const created = await this.graphql<{ fileCreate: { files: { id: string }[]; userErrors: { message: string }[] } }>(
      `mutation FileCreate($files: [FileCreateInput!]!) {
        fileCreate(files: $files) { files { id } userErrors { message } }
      }`,
      // APPEND_UUID, never REPLACE: REPLACE overwrote the existing file in place and returned the SAME id, so
      // re-uploading a collection banner went live immediately (skipping Save, the confirm step, the change
      // log and the email) and the metafield value never changed — Save stayed disabled on "No changes".
      // Callers pass a timestamped name (metafieldFileName), so the UUID suffix only appears on a true clash.
      { files: [{ originalSource: target.resourceUrl, contentType: 'IMAGE', filename: opts.filename, duplicateResolutionMode: 'APPEND_UUID' }] },
    )
    const fileId = created.fileCreate.files[0]?.id
    if (!fileId) throw new Error('fileCreate failed: ' + JSON.stringify(created.fileCreate.userErrors))

    for (let i = 0; i < 15; i++) {
      const node = await this.graphql<{ node: { fileStatus: string; image: { url: string } | null } | null }>(
        `query Node($id: ID!) { node(id: $id) { ... on MediaImage { fileStatus image { url } } } }`,
        { id: fileId },
      )
      const status = node.node?.fileStatus
      if (status === 'READY') return { gid: fileId, url: node.node?.image?.url ?? '' }
      if (status === 'FAILED') throw new Error('File processing failed on Shopify')
      await new Promise(r => setTimeout(r, 1000))
    }
    return { gid: fileId, url: '' } // metafield only needs the GID
  }

  async listPages(q?: string): Promise<{ id: string; title: string }[]> {
    const query = q?.trim() ? `title:*${q.trim()}*` : null
    const data = await this.graphql<{ pages: { edges: { node: { id: string; title: string } }[] } }>(
      `query Pages($q: String) { pages(first: 50, query: $q) { edges { node { id title } } } }`,
      { q: query },
    )
    return (data?.pages?.edges ?? []).map(e => e.node)
  }

  async listMetaobjectsByDefinition(definitionGid: string, q?: string): Promise<{ id: string; displayName: string }[]> {
    const type = await this.getMetaobjectTypeForDef(definitionGid)
    if (!type) return []
    const data = await this.graphql<{ metaobjects: { edges: { node: { id: string; displayName: string } }[] } }>(
      `query MOs($type: String!) { metaobjects(type: $type, first: 100) { edges { node { id displayName } } } }`,
      { type },
    )
    let list = (data?.metaobjects?.edges ?? []).map(e => e.node)
    if (q?.trim()) {
      const s = q.trim().toLowerCase()
      list = list.filter(m => m.displayName.toLowerCase().includes(s))
    }
    return list
  }

  // Bulk-fetch core fields for the spreadsheet bulk editor.
  async getCollectionsCore(ids: string[]): Promise<{ id: string; title: string; handle: string; descriptionHtml: string; templateSuffix: string | null; seoTitle: string; seoDescription: string; image: string | null; isSmart: boolean }[]> {
    if (!ids.length) return []
    type Node = { __typename: string; id: string; title: string; handle: string; descriptionHtml: string | null; templateSuffix: string | null; seo: { title: string | null; description: string | null } | null; image: { url: string } | null; ruleSet: { appliedDisjunctively: boolean } | null }
    const data = await this.graphql<{ nodes: (Node | null)[] }>(
      `query Cores($ids: [ID!]!) {
        nodes(ids: $ids) {
          __typename
          ... on Collection {
            id title handle descriptionHtml templateSuffix
            seo { title description }
            image { url }
            ruleSet { appliedDisjunctively }
          }
        }
      }`,
      { ids },
    )
    return (data.nodes ?? [])
      .filter((n): n is Node => n != null && n.__typename === 'Collection')
      .map(n => ({
        id: n.id,
        title: n.title,
        handle: n.handle,
        descriptionHtml: n.descriptionHtml ?? '',
        templateSuffix: n.templateSuffix,
        seoTitle: n.seo?.title ?? '',
        seoDescription: n.seo?.description ?? '',
        image: n.image?.url ?? null,
        isSmart: n.ruleSet != null,
      }))
  }

  // Update a collection's core fields (title/description/template/SEO).
  async updateCollectionCore(id: string, input: { title?: string; descriptionHtml?: string; templateSuffix?: string | null; seoTitle?: string; seoDescription?: string }): Promise<string[]> {
    const ci: Record<string, unknown> = { id }
    if (input.title != null) ci.title = input.title
    if (input.descriptionHtml != null) ci.descriptionHtml = input.descriptionHtml
    if (input.templateSuffix !== undefined) ci.templateSuffix = input.templateSuffix
    if (input.seoTitle != null || input.seoDescription != null) ci.seo = { title: input.seoTitle ?? null, description: input.seoDescription ?? null }
    const data = await this.graphql<{ collectionUpdate: { userErrors: { field: string; message: string }[] } }>(
      `mutation UpdCore($input: CollectionInput!) {
        collectionUpdate(input: $input) { userErrors { field message } }
      }`,
      { input: ci },
    )
    return data.collectionUpdate.userErrors.map(u => `${u.field}: ${u.message}`)
  }

  // Set the collection's own image (distinct from metafield images).
  async setCollectionImage(collectionId: string, src: string): Promise<string[]> {
    const data = await this.graphql<{ collectionUpdate: { userErrors: { field: string; message: string }[] } }>(
      `mutation UpdImg($input: CollectionInput!) {
        collectionUpdate(input: $input) { userErrors { field message } }
      }`,
      { input: { id: collectionId, image: { src } } },
    )
    return data.collectionUpdate.userErrors.map(u => `${u.field}: ${u.message}`)
  }

  // Field schema for a metaobject definition (used to render an inline create form).
  async getMetaobjectDefinitionFields(definitionGid: string): Promise<{ type: string; fields: { key: string; name: string; type: string; required: boolean }[] } | null> {
    const data = await this.graphql<{ metaobjectDefinition: { type: string; fieldDefinitions: { key: string; name: string; required: boolean; type: { name: string } }[] } | null }>(
      `query MoDef($id: ID!) {
        metaobjectDefinition(id: $id) {
          type
          fieldDefinitions { key name required type { name } }
        }
      }`,
      { id: definitionGid },
    )
    const d = data.metaobjectDefinition
    if (!d) return null
    return { type: d.type, fields: d.fieldDefinitions.map(f => ({ key: f.key, name: f.name, type: f.type.name, required: f.required })) }
  }

  // Create a metaobject of the given definition. Tries ACTIVE (publishable) first,
  // falls back to no-capabilities for definitions without the publishable capability.
  async createMetaobject(definitionGid: string, fields: { key: string; value: string }[]): Promise<{ id: string; displayName: string; userErrors: string[] }> {
    const type = await this.getMetaobjectTypeForDef(definitionGid)
    if (!type) return { id: '', displayName: '', userErrors: ['Could not resolve metaobject type'] }
    const nonEmpty = fields.filter(f => f.value != null && f.value.trim() !== '')

    const mutation = `mutation MoCreate($metaobject: MetaobjectCreateInput!) {
      metaobjectCreate(metaobject: $metaobject) {
        metaobject { id displayName }
        userErrors { field message }
      }
    }`
    const run = (withCap: boolean) => this.graphql<{ metaobjectCreate: { metaobject: { id: string; displayName: string } | null; userErrors: { field: string; message: string }[] } }>(
      mutation,
      { metaobject: { type, fields: nonEmpty, ...(withCap ? { capabilities: { publishable: { status: 'ACTIVE' } } } : {}) } },
    )

    let data = await run(true)
    let r = data.metaobjectCreate
    if (r.userErrors.some(u => /capab|publish/i.test(u.message))) {
      data = await run(false)
      r = data.metaobjectCreate
    }
    return { id: r.metaobject?.id ?? '', displayName: r.metaobject?.displayName ?? '', userErrors: r.userErrors.map(u => `${u.field}: ${u.message}`) }
  }

  // Fetch an existing metaobject's fields + current values (for inline editing).
  async getMetaobject(id: string): Promise<{ id: string; displayName: string; fields: { key: string; name: string; type: string; value: string; refLabel?: string }[] } | null> {
    type RawField = { key: string; value: string | null; definition: { name: string; type: { name: string } }; reference: { __typename: string; title?: string; displayName?: string } | null }
    const data = await this.graphql<{ metaobject: { id: string; displayName: string; fields: RawField[] } | null }>(
      `query Mo($id: ID!) {
        metaobject(id: $id) {
          id displayName
          fields {
            key value
            definition { name type { name } }
            reference { __typename ... on Product { title } ... on Metaobject { displayName } }
          }
        }
      }`,
      { id },
    )
    const m = data.metaobject
    if (!m) return null
    return {
      id: m.id,
      displayName: m.displayName,
      fields: m.fields.map(f => ({
        key: f.key,
        name: f.definition.name,
        type: f.definition.type.name,
        value: f.value ?? '',
        refLabel: f.reference?.title ?? f.reference?.displayName,
      })),
    }
  }

  async updateMetaobject(id: string, fields: { key: string; value: string }[]): Promise<{ displayName: string; userErrors: string[] }> {
    const data = await this.graphql<{ metaobjectUpdate: { metaobject: { displayName: string } | null; userErrors: { field: string; message: string }[] } }>(
      `mutation MoUpd($id: ID!, $metaobject: MetaobjectUpdateInput!) {
        metaobjectUpdate(id: $id, metaobject: $metaobject) {
          metaobject { displayName }
          userErrors { field message }
        }
      }`,
      { id, metaobject: { fields } },
    )
    const r = data.metaobjectUpdate
    return { displayName: r.metaobject?.displayName ?? '', userErrors: r.userErrors.map(u => `${u.field}: ${u.message}`) }
  }

  // Rename all of a product's images to <sku>_1 … <sku>_N (in current media order).
  async renameProductImagesBySku(productGid: string, sku: string): Promise<{ renamed: number; userErrors: string[] }> {
    const data = await this.graphql<{ product: { media: { edges: { node: { id?: string } }[] } } | null }>(
      `query ProductMedia($id: ID!) {
        product(id: $id) { media(first: 50) { edges { node { ... on MediaImage { id } } } } }
      }`,
      { id: productGid },
    )
    const gids = (data.product?.media?.edges ?? []).map(e => e.node.id).filter((x): x is string => !!x)
    if (!gids.length) return { renamed: 0, userErrors: [] }
    const files = gids.map((id, i) => ({ id, filename: `${sku}_${i + 1}.webp` }))
    const res = await this.graphql<{ fileUpdate: { userErrors: { field: string; message: string }[] } }>(
      `mutation Rename($files: [FileUpdateInput!]!) {
        fileUpdate(files: $files) { userErrors { field message } }
      }`,
      { files },
    )
    return { renamed: gids.length, userErrors: res.fileUpdate.userErrors.map(u => `${u.field}: ${u.message}`) }
  }

  // Aggregate the distinct colour swatches across products (variant name + value metafields),
  // collecting the products (title + image + id) that use each colour.
  async listColorSwatches(): Promise<ColorSwatch[]> {
    const map = new Map<string, ColorSwatch>()
    const seen = new Map<string, Set<string>>() // key -> product ids already added
    let cursor: string | null = null
    const query = `
      query Colors($cursor: String) {
        products(first: 250, after: $cursor) {
          edges {
            node {
              id
              title
              featuredImage { url }
              nameMf: metafield(namespace: "custom", key: "product_variant_name") { value }
              valMf: metafield(namespace: "custom", key: "product_variant_value") { value }
            }
          }
          pageInfo { hasNextPage endCursor }
        }
      }`
    for (let page = 0; page < 8; page++) {
      type Node = { id: string; title: string; featuredImage: { url: string } | null; nameMf: { value: string } | null; valMf: { value: string } | null }
      type Page = { products: { edges: { node: Node }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } }
      const data: Page = await this.graphql<Page>(query, { cursor })
      for (const { node } of data.products.edges) {
        const name = node.nameMf?.value?.trim()
        const rgb = node.valMf?.value?.trim()
        if (!name || !rgb) continue
        const key = name.toLowerCase()
        const product = { id: node.id, title: node.title, image: node.featuredImage?.url ?? null }
        if (!map.has(key)) {
          map.set(key, { name, rgb, hex: rgbToHex(rgb), products: [] })
          seen.set(key, new Set())
        }
        const ids = seen.get(key)!
        if (!ids.has(node.id)) { ids.add(node.id); map.get(key)!.products.push(product) }
      }
      if (!data.products.pageInfo.hasNextPage) break
      cursor = data.products.pageInfo.endCursor
    }
    return [...map.values()]
      .map(c => ({ ...c, products: c.products.sort((a, b) => a.title.localeCompare(b.title)) }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
}

export interface ColorSwatch {
  name: string
  rgb: string
  hex: string | null
  products: { id: string; title: string; image: string | null }[]
}

export function clientFromEnv(): ShopifyClient {
  if (governedStaging()) { const c = isolatedShopifyConfig(); return new ShopifyClient(c.store, c.token, c.version) }
  const store   = process.env.SHOPIFY_STORE ?? ''
  const token   = process.env.SHOPIFY_ACCESS_TOKEN ?? ''
  const version = process.env.SHOPIFY_API_VERSION ?? '2024-10'
  if (!store || !token) throw new Error('SHOPIFY_STORE and SHOPIFY_ACCESS_TOKEN must be set')
  return new ShopifyClient(store, token, version)
}
