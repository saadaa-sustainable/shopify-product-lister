import type { ShopifyClient } from '@/lib/shopify-client'

/**
 * Products-page saved views, one per style code: the admin's "SDCES" tab that
 * filters `Tag is SDCES`. Shopify exposes these as product saved searches, so
 * a family gets its view the moment it is created — nobody has to build the
 * filter by hand after every launch.
 */

export interface FamilyViewResult {
  name: string
  /** A view with this name already existed. */
  existed: boolean
  /** Created by this call (never true on a dry run). */
  created: boolean
  id?: string
  error?: string
}

/** The filter the newer hand-made views use: exact tag match. */
export const familyViewQuery = (code: string) => `tag:"${code}"`

const LIST_QUERY = `
  query ProductViews($cursor: String) {
    productSavedSearches(first: 250, after: $cursor) {
      edges { node { id name } }
      pageInfo { hasNextPage endCursor }
    }
  }
`

const CREATE_MUTATION = `
  mutation CreateFamilyView($input: SavedSearchCreateInput!) {
    savedSearchCreate(input: $input) {
      savedSearch { id name }
      userErrors { field message }
    }
  }
`

/** name → id of every Products saved view. */
export async function listProductViews(client: ShopifyClient): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  let cursor: string | null = null
  for (;;) {
    const page: { productSavedSearches: { edges: { node: { id: string; name: string } }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await client.graphql(LIST_QUERY, { cursor })
    for (const { node } of page.productSavedSearches.edges) out.set(node.name.trim(), node.id)
    if (!page.productSavedSearches.pageInfo.hasNextPage) break
    cursor = page.productSavedSearches.pageInfo.endCursor
  }
  return out
}

/**
 * Makes sure the Products page has a view named after the style code. A
 * failure here never fails the caller — the view is a convenience; the
 * family list is the data.
 */
export async function ensureFamilyView(
  client: ShopifyClient,
  code: string,
  opts: { dryRun?: boolean; views?: Map<string, string> } = {},
): Promise<FamilyViewResult> {
  try {
    const views = opts.views ?? await listProductViews(client)
    const existingId = views.get(code)
    if (existingId) return { name: code, existed: true, created: false, id: existingId }
    if (opts.dryRun) return { name: code, existed: false, created: false }

    const res: { savedSearchCreate: { savedSearch: { id: string; name: string } | null; userErrors: { field: string[] | null; message: string }[] } } =
      await client.graphql(CREATE_MUTATION, {
        input: { resourceType: 'PRODUCT', name: code, query: familyViewQuery(code) },
      })
    const errs = res.savedSearchCreate.userErrors ?? []
    if (errs.length || !res.savedSearchCreate.savedSearch) {
      return { name: code, existed: false, created: false, error: errs.map(e => e.message).join('; ') || 'Shopify returned no view' }
    }
    return { name: code, existed: false, created: true, id: res.savedSearchCreate.savedSearch.id }
  } catch (e) {
    return { name: code, existed: false, created: false, error: e instanceof Error ? e.message : String(e) }
  }
}
