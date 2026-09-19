import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { PICK_ANY_TEMPLATE, handlesOf, isBundleParent, parseThemeOfferMap, slotsFromFields, type Bundle, type BundleParent } from '@/lib/bundles'
import { mainTheme, readThemeFiles } from '@/lib/theme-file'

export const runtime = 'nodejs'

const PAGE = 250

interface ReferencerNode {
  referencer: {
    __typename: string
    id?: string
    handle?: string
    title?: string
    status?: string
    templateSuffix?: string | null
    featuredImage?: { url: string } | null
    variants?: { nodes: { id: string; price: string; compareAtPrice: string | null }[] }
    offer?: { value: string } | null
  }
}

interface MetaobjectNode {
  id: string
  handle: string
  displayName: string
  fields: { key: string; value: string | null }[]
  referencedBy: { pageInfo: { hasNextPage: boolean }; nodes: ReferencerNode[] }
}

const LIST_QUERY = `
  query ($type: String!, $first: Int!, $after: String) {
    metaobjects(type: $type, first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        handle
        displayName
        fields { key value }
        referencedBy(first: 30) {
          pageInfo { hasNextPage }
          nodes {
            referencer {
              __typename
              ... on Product {
                id
                handle
                title
                status
                templateSuffix
                featuredImage { url }
                variants(first: 1) { nodes { id price compareAtPrice } }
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
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Sign in to view bundles.' }, { status: 401 })
  if (user.role !== 'admin' && user.role !== 'uploader') return NextResponse.json({ error: 'You cannot view bundles.' }, { status: 403 })
  try {
    const client = clientFromEnv()

    /* 58 live bundles still take their offer id from a map hardcoded in the theme,
       not from custom.fly_offer_id. Reading only the metafield made every one of
       them look unsellable, so read both and say which source won. A theme read
       that fails must not blank the whole screen — the bundles still list. */
    let themeOfferMap: Record<string, string> = {}
    let themeOfferMapComplete = false
    try {
      const theme = await mainTheme(client)
      const files = await readThemeFiles(client, theme.id, [PICK_ANY_TEMPLATE])
      const template = files.get(PICK_ANY_TEMPLATE)
      if (!template?.includes('offerIdMap')) throw new Error('Theme offer map unavailable')
      themeOfferMap = parseThemeOfferMap(template)
      if (Object.keys(themeOfferMap).length === 0) throw new Error('Theme offer map could not be parsed')
      themeOfferMapComplete = true
    } catch {
      /* fall through with an empty map */
    }

    type ListResponse = {
      metaobjects: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: MetaobjectNode[] }
    }

    const nodes: { node: MetaobjectNode; source: Bundle['source'] }[] = []
    for (const source of ['combo_config', 'combo_family'] as const) {
      let after: string | null = null
      for (;;) {
        const data: ListResponse = await client.graphql<ListResponse>(LIST_QUERY, { type: source, first: PAGE, after })
        nodes.push(...data.metaobjects.nodes.map(node => ({ node, source })))
        if (!data.metaobjects.pageInfo.hasNextPage) break
        after = data.metaobjects.pageInfo.endCursor
      }
    }

    const bundles: Bundle[] = nodes.map(({ node, source }) => {
      const fields: Record<string, string | null> = {}
      for (const f of node.fields) fields[f.key] = f.value

      const slots = source === 'combo_config' ? slotsFromFields(fields) : []
      const packSize = Number(fields.pack_size)

      const parents: BundleParent[] = node.referencedBy.nodes
        .map(n => n.referencer)
        .filter(r => r.__typename === 'Product' && isBundleParent(r.templateSuffix ?? null))
        .map(r => ({
          id: r.id ?? '',
          handle: r.handle ?? '',
          title: r.title ?? '',
          status: r.status ?? '',
          offerId: r.offer?.value ?? '',
          themeOfferId: themeOfferMap[r.handle ?? ''] ?? '',
          templateSuffix: r.templateSuffix ?? null,
          image: r.featuredImage?.url ?? null,
          variantId: r.variants?.nodes[0]?.id ?? null,
          price: r.variants?.nodes[0]?.price ?? null,
          compareAtPrice: r.variants?.nodes[0]?.compareAtPrice ?? null,
        }))

      return {
        id: node.id,
        handle: node.handle,
        displayName: node.displayName,
        source,
        styleCode: source === 'combo_family' ? fields.style_code ?? '' : undefined,
        slots,
        slotCount: source === 'combo_family' && Number.isInteger(packSize) && packSize >= 2 && packSize <= 6 ? packSize : slots.length,
        handles: handlesOf(slots),
        parents,
        parentLinksComplete: node.referencedBy.pageInfo?.hasNextPage === false,
        themeOfferMapComplete,
      }
    })

    bundles.sort((a, b) => a.displayName.localeCompare(b.displayName))
    return NextResponse.json({ bundles, themeOfferCount: Object.keys(themeOfferMap).length })
  } catch {
    return NextResponse.json({ error: 'Could not load bundle catalogue. Retry.' }, { status: 502 })
  }
}
