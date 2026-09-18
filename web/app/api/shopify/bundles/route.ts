import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { handlesOf, slotsFromFields, type Bundle, type BundleParent } from '@/lib/bundles'

export const runtime = 'nodejs'

const PAGE = 250

/**
 * Products carrying a `custom.combo_config` reference include the bundle's own
 * member products, not just the "Pick Any N" parent. Only the parent is put on a
 * combo template, so the template suffix is what tells them apart.
 */
function isBundleParent(templateSuffix: string | null): boolean {
  if (!templateSuffix) return false
  const t = templateSuffix.toLowerCase()
  return t.includes('combo') || t.includes('pick-any')
}

interface ReferencerNode {
  referencer: {
    __typename: string
    id?: string
    handle?: string
    title?: string
    status?: string
    templateSuffix?: string | null
    offer?: { value: string } | null
  }
}

interface MetaobjectNode {
  id: string
  handle: string
  displayName: string
  fields: { key: string; value: string | null }[]
  referencedBy: { nodes: ReferencerNode[] }
}

const LIST_QUERY = `
  query ($first: Int!, $after: String) {
    metaobjects(type: "combo_config", first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        handle
        displayName
        fields { key value }
        referencedBy(first: 30) {
          nodes {
            referencer {
              __typename
              ... on Product {
                id
                handle
                title
                status
                templateSuffix
                offer: metafield(namespace: "custom", key: "fly_offer_id") { value }
              }
            }
          }
        }
      }
    }
  }
`

export async function GET() {
  try {
    const client = clientFromEnv()

    type ListResponse = {
      metaobjects: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: MetaobjectNode[] }
    }

    const nodes: MetaobjectNode[] = []
    let after: string | null = null
    for (;;) {
      const data: ListResponse = await client.graphql<ListResponse>(LIST_QUERY, { first: PAGE, after })
      nodes.push(...data.metaobjects.nodes)
      if (!data.metaobjects.pageInfo.hasNextPage) break
      after = data.metaobjects.pageInfo.endCursor
    }

    const bundles: Bundle[] = nodes.map(node => {
      const fields: Record<string, string | null> = {}
      for (const f of node.fields) fields[f.key] = f.value

      const slots = slotsFromFields(fields)

      const parents: BundleParent[] = node.referencedBy.nodes
        .map(n => n.referencer)
        .filter(r => r.__typename === 'Product' && isBundleParent(r.templateSuffix ?? null))
        .map(r => ({
          id: r.id ?? '',
          handle: r.handle ?? '',
          title: r.title ?? '',
          status: r.status ?? '',
          offerId: r.offer?.value ?? '',
          templateSuffix: r.templateSuffix ?? null,
        }))

      return {
        id: node.id,
        handle: node.handle,
        displayName: node.displayName,
        slots,
        slotCount: slots.length,
        handles: handlesOf(slots),
        parents,
      }
    })

    bundles.sort((a, b) => a.displayName.localeCompare(b.displayName))
    return NextResponse.json({ bundles })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'List failed' }, { status: 500 })
  }
}
