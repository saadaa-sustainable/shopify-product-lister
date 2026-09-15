import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'

export const runtime = 'nodejs'

export interface FamilyMemberLite {
  id: string
  title: string
  handle: string
  status: string
  image: string | null
  colorName: string | null
  colorValue: string | null
}

export interface FamilyGroup {
  /** The id of the first selected product that resolved this family. */
  key: string
  /** Ids from the request that belong to this family (duplicates of each other). */
  requested: string[]
  members: FamilyMemberLite[]
}

const LITE = `
  query Family($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Product {
        id title handle status
        featuredImage { url(transform: { maxWidth: 200 }) }
        name: metafield(namespace: "custom", key: "product_variant_name") { value }
        value: metafield(namespace: "custom", key: "product_variant_value") { value }
        family: metafield(namespace: "custom", key: "product_variants") { value }
      }
    }
  }
`

type Node = {
  id: string; title: string; handle: string; status: string
  featuredImage: { url: string } | null
  name: { value: string } | null
  value: { value: string } | null
  family: { value: string } | null
}

/**
 * Groups the selected products into colour families and lists every colour each family
 * already carries. The launch page uses this to show what exists, to stop a colour being
 * launched twice, and to keep one source per family selected.
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { productIds } = await req.json() as { productIds?: string[] }
  if (!productIds?.length) return NextResponse.json({ families: [] })

  const client = clientFromEnv()
  const fetchNodes = async (ids: string[]): Promise<Node[]> => {
    const out: Node[] = []
    for (let i = 0; i < ids.length; i += 100) {
      const d = await client.graphql<{ nodes: (Node | null)[] }>(LITE, { ids: ids.slice(i, i + 100) })
      for (const n of d.nodes) if (n?.id) out.push(n)
    }
    return out
  }

  const seeds = await fetchNodes(productIds.slice(0, 100))
  const byId = new Map(seeds.map(n => [n.id, n]))

  const families: FamilyGroup[] = []
  const claimed = new Set<string>()

  for (const gid of productIds) {
    if (claimed.has(gid)) {
      families.find(f => f.members.some(m => m.id === gid))?.requested.push(gid)
      continue
    }
    const seed = byId.get(gid)
    let ids: string[] = []
    try { ids = seed?.family?.value ? JSON.parse(seed.family.value) : [] } catch { ids = [] }
    if (!ids.includes(gid)) ids = [gid, ...ids]

    const known = ids.filter(id => byId.has(id))
    const missing = ids.filter(id => !byId.has(id))
    const extra = missing.length ? await fetchNodes(missing) : []
    for (const n of extra) byId.set(n.id, n)

    const members = [...known, ...extra.map(n => n.id)]
      .map(id => byId.get(id))
      .filter((n): n is Node => !!n && n.status !== 'ARCHIVED')
      .map(n => ({
        id: n.id, title: n.title, handle: n.handle, status: n.status,
        image: n.featuredImage?.url ?? null,
        colorName: n.name?.value?.trim() || null,
        colorValue: n.value?.value?.trim() || null,
      }))

    for (const m of members) claimed.add(m.id)
    families.push({ key: gid, requested: [gid], members })
  }

  return NextResponse.json({ families })
}
