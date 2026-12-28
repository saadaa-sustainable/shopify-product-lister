import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

function toGid(idParam: string): string {
  const id = decodeURIComponent(idParam)
  return id.startsWith('gid://') ? id : `gid://shopify/Collection/${id}`
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const { id } = await params
    const gid = toGid(id)
    const client = clientFromEnv()
    const [collection, definitions] = await Promise.all([
      client.getCollection(gid),
      client.loadCollectionMetafieldDefinitions(),
    ])
    if (!collection) {
      return NextResponse.json({ error: 'Collection not found' }, { status: 404 })
    }
    return NextResponse.json({ collection, definitions })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}
