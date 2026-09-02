import type { ShopifyClient } from '@/lib/shopify-client'
import type { FamilyViewResult } from '@/lib/family-views'

/**
 * Colour family = every Shopify product carrying the same style-code tag
 * (SDCP, SMANJ, SUOST…). Each colour is its own product, and the storefront's
 * colour picker reads `custom.product_variants` — a list of product references
 * that must name the WHOLE family in ONE shared order on EVERY member, or the
 * swatches differ from product to product.
 *
 * This module keeps that list in sync: the Excel upload calls it after every
 * row (so a new colour appears on all its siblings the moment it lands), and
 * the Master Hub exposes it as a one-click repair for families that drifted.
 */

export const FAMILY_TAG_RE = /^(SD|SM|SU)[A-Z]{2,}$/

/** The style-code tag among a product's tags, or null. */
export function familyCodeFromTags(tags: readonly string[]): string | null {
  return tags.map(t => t.trim()).find(t => FAMILY_TAG_RE.test(t)) ?? null
}

export interface FamilyMember {
  id: string
  createdAt: string
  status: string
  /** The product's current custom.product_variants list (may be stale/partial). */
  list: string[]
  title?: string
}

/**
 * The shared order for a family: the longest list any member already carries
 * is the base (ties → the older product), trimmed to current members and
 * de-duplicated; members it misses are appended — first the `preferred` ids
 * in the order given (the upload passes its rows in sheet order), then any
 * others by creation date. Preserves the order the team arranged by hand
 * while never dropping a live sibling.
 */
export function canonicalFamilyOrder(members: FamilyMember[], preferred: readonly string[] = []): string[] {
  const ids = new Set(members.map(m => m.id))
  const byCreated = [...members].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  const base = byCreated.reduce<string[]>((best, m) => (m.list.length > best.length ? m.list : best), [])
  const order: string[] = []
  const seen = new Set<string>()
  const take = (id: string) => { if (ids.has(id) && !seen.has(id)) { order.push(id); seen.add(id) } }
  for (const id of base) take(id)
  for (const id of preferred) take(id)
  for (const m of byCreated) take(m.id)
  return order
}

/** Accepts a numeric Shopify product id or a full gid; returns the gid. */
export function productGid(id: string | number): string {
  const s = String(id).trim()
  return s.startsWith('gid://') ? s : `gid://shopify/Product/${s}`
}

export interface FamilySyncItem {
  id: string
  title: string
  status: string
  /** This product's list differs from the canonical one (would be / was rewritten). */
  changed: boolean
}

export interface FamilySyncResult {
  code: string
  /** Live (active + draft) products in the family. */
  members: number
  /** Products whose list was rewritten (0 on a dry run). */
  updated: number
  /** The shared order that sits (or would sit) on every member. */
  order: string[]
  /** Same order, with titles — what the preview shows. */
  items: FamilySyncItem[]
  dryRun: boolean
  errors: string[]
  /** The Products-page saved view for this code (filled in by the route). */
  view?: FamilyViewResult
}

interface ProductNode {
  id: string
  title: string
  status: string
  createdAt: string
  tags: string[]
  metafield: { value: string } | null
}

const NODE_FIELDS = 'id title status createdAt tags metafield(namespace: "custom", key: "product_variants") { value }'

const FAMILY_QUERY = `
  query Family($query: String!, $cursor: String) {
    products(first: 250, query: $query, after: $cursor) {
      edges { node { ${NODE_FIELDS} } }
      pageInfo { hasNextPage endCursor }
    }
  }
`

const NODES_QUERY = `
  query FamilyNodes($ids: [ID!]!) {
    nodes(ids: $ids) { ... on Product { ${NODE_FIELDS} } }
  }
`

const SET_MUTATION = `
  mutation SetFamily($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) { metafields { namespace key } userErrors { field message } }
  }
`

function parseList(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

const toMember = (n: ProductNode): FamilyMember => ({
  id: n.id, createdAt: n.createdAt, status: n.status, list: parseList(n.metafield?.value), title: n.title,
})

/**
 * Rewrites `custom.product_variants` on every live member of the family so all
 * of them carry the same ordered list. Archived products leave the list.
 *
 * `includeIds`: products that must be treated as members even if Shopify's
 * search index hasn't caught up yet — products created moments ago are not
 * findable by tag for a while, and those are exactly the ones to add. Their
 * order is the preferred order for newcomers (the upload passes sheet order).
 * `dryRun`: compute and report, write nothing — the preview before applying.
 */
export async function syncFamilyVariants(
  client: ShopifyClient,
  code: string,
  opts: { includeIds?: string[]; dryRun?: boolean } = {},
): Promise<FamilySyncResult> {
  const errors: string[] = []
  const byId = new Map<string, FamilyMember>()
  const preferred = (opts.includeIds ?? []).map(productGid)

  const query = `tag:"${code.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  let cursor: string | null = null
  for (;;) {
    const page: { products: { edges: { node: ProductNode }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await client.graphql(FAMILY_QUERY, { query, cursor })
    for (const { node } of page.products.edges) {
      // Tag search is a prefix match — keep only exact carriers of the code.
      if (node.tags.includes(code) && node.status !== 'ARCHIVED') byId.set(node.id, toMember(node))
    }
    if (!page.products.pageInfo.hasNextPage) break
    cursor = page.products.pageInfo.endCursor
  }

  const missing = preferred.filter(id => !byId.has(id))
  for (let i = 0; i < missing.length; i += 50) {
    const res: { nodes: (ProductNode | null)[] } = await client.graphql(NODES_QUERY, { ids: missing.slice(i, i + 50) })
    for (const node of res.nodes) {
      if (node?.id && node.status !== 'ARCHIVED') byId.set(node.id, toMember(node))
    }
  }

  const members = [...byId.values()]
  const dryRun = opts.dryRun === true
  if (members.length === 0) {
    return { code, members: 0, updated: 0, order: [], items: [], dryRun, errors: [`No live products carry the tag ${code}`] }
  }

  const order = canonicalFamilyOrder(members, preferred)
  const value = JSON.stringify(order)
  const stale = members.filter(m => JSON.stringify(m.list) !== value)
  const items: FamilySyncItem[] = order.map(id => {
    const m = byId.get(id)!
    return { id, title: m.title ?? id, status: m.status, changed: JSON.stringify(m.list) !== value }
  })
  if (dryRun) return { code, members: members.length, updated: 0, order, items, dryRun, errors }

  for (let i = 0; i < stale.length; i += 25) {
    const chunk = stale.slice(i, i + 25)
    try {
      const res: { metafieldsSet: { userErrors: { field: string[] | null; message: string }[] } } = await client.graphql(SET_MUTATION, {
        metafields: chunk.map(m => ({
          ownerId: m.id, namespace: 'custom', key: 'product_variants', type: 'list.product_reference', value,
        })),
      })
      for (const e of res.metafieldsSet.userErrors ?? []) errors.push(e.message)
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e))
    }
  }

  return { code, members: members.length, updated: errors.length ? 0 : stale.length, order, items, dryRun, errors }
}
