import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { readLaunchHistory, adminProductBase } from '@/lib/color-launch-history'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Current state of the products a run created — status/image live in Shopify, not the log. */
export interface LiveProduct { id: string; status: string; image: string | null; handle: string; title: string; adminUrl: string | null }

export async function GET() {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const client = clientFromEnv()
  const { history } = await readLaunchHistory(client)

  const ids = Array.from(new Set(history.slice(0, 20).flatMap(r => r.created.map(c => c.id))))
  const base = adminProductBase()
  const products: Record<string, LiveProduct> = {}
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    try {
      const d = await client.graphql<{ nodes: ({ id: string; title: string; handle: string; status: string; featuredImage: { url: string } | null } | null)[] }>(
        `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title handle status featuredImage { url(transform: { maxWidth: 160 }) } } } }`, { ids: chunk })
      for (const n of d.nodes) {
        if (n?.id) products[n.id] = { id: n.id, title: n.title, handle: n.handle, status: n.status, image: n.featuredImage?.url ?? null, adminUrl: base ? base + n.id.split('/').pop() : null }
      }
    } catch { /* missing = deleted; the UI shows that */ }
  }
  return NextResponse.json({ history, products, storeBase: `https://${process.env.SHOPIFY_STOREFRONT_DOMAIN || 'saadaa.in'}/products/` })
}
