import type { BrandConfig } from './brands/types'
import { getBrand, DEFAULT_BRAND_ID } from './brands'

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
    const res = await fetch(this.graphqlUrl, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify({ query, variables: variables ?? {} }),
    })
    if (!res.ok) throw new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`)
    const json = await res.json()
    if (json.errors) throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`)
    return json.data as T
  }

  async restPost(path: string, body: object): Promise<Response> {
    return fetch(`https://${this.store}/admin/api/${this.version}${path}`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(body),
    })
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
}

export function clientForBrand(brand: BrandConfig): ShopifyClient {
  const store   = process.env[brand.shopify.storeEnvKey] ?? ''
  const token   = process.env[brand.shopify.tokenEnvKey] ?? ''
  const version = brand.shopify.apiVersion ?? process.env.SHOPIFY_API_VERSION ?? '2024-10'
  if (!store || !token) {
    throw new Error(`Missing Shopify credentials for brand "${brand.id}" (need ${brand.shopify.storeEnvKey} and ${brand.shopify.tokenEnvKey})`)
  }
  return new ShopifyClient(store, token, version)
}

// Back-compat: default brand client.
export function clientFromEnv(): ShopifyClient {
  return clientForBrand(getBrand(DEFAULT_BRAND_ID))
}
