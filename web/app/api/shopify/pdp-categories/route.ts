import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

const NAMESPACE = 'custom'
const KEY = 'pdp_category'

interface CollectionRow {
  id: string
  title: string
  handle: string
  productsCount: number
  isCategory: boolean
}

// GET — every collection with its PDP-category flag
export async function GET() {
  try {
    const client = clientFromEnv()
    const out: CollectionRow[] = []
    let cursor: string | null = null
    const query = `
      query($cursor: String) {
        collections(first: 250, after: $cursor, sortKey: TITLE) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id title handle
            productsCount { count }
            mf: metafield(namespace: "${NAMESPACE}", key: "${KEY}") { value }
          }
        }
      }`
    type Page = {
      collections: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
        nodes: { id: string; title: string; handle: string; productsCount: { count: number }; mf: { value: string } | null }[]
      }
    }
    do {
      const d: Page = await client.graphql<Page>(query, { cursor })
      for (const c of d.collections.nodes) {
        out.push({
          id: c.id,
          title: c.title,
          handle: c.handle,
          productsCount: c.productsCount?.count ?? 0,
          isCategory: c.mf?.value === 'true',
        })
      }
      cursor = d.collections.pageInfo.hasNextPage ? d.collections.pageInfo.endCursor : null
    } while (cursor)
    return NextResponse.json({ collections: out })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}

interface Body {
  collectionId: string
  title?: string
  on: boolean
}

// POST — flag/unflag one collection as the PDP category collection
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId) return NextResponse.json({ error: 'collectionId is required' }, { status: 400 })
    const client = clientFromEnv()

    if (body.on) {
      const r = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
        `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
        { m: [{ ownerId: body.collectionId, namespace: NAMESPACE, key: KEY, type: 'boolean', value: 'true' }] })
      if (r.metafieldsSet.userErrors.length) {
        return NextResponse.json({ error: r.metafieldsSet.userErrors.map(u => u.message).join('; ') }, { status: 400 })
      }
    } else {
      const r = await client.graphql<{ metafieldsDelete: { userErrors: { message: string }[] } }>(
        `mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }`,
        { m: [{ ownerId: body.collectionId, namespace: NAMESPACE, key: KEY }] })
      if (r.metafieldsDelete.userErrors.length) {
        return NextResponse.json({ error: r.metafieldsDelete.userErrors.map(u => u.message).join('; ') }, { status: 400 })
      }
    }

    const caller = await getSessionUser()
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      body.on ? 'PDP Category Enabled' : 'PDP Category Disabled',
      `"${body.title ?? body.collectionId}" — ${body.on ? 'now' : 'no longer'} the PDP category collection (FAQ + breadcrumb)`,
    )
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Save failed' }, { status: 500 })
  }
}
