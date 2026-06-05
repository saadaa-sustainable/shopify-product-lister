import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type CollectionMetafieldValue } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  collectionId: string
  collectionTitle?: string
  metafields: CollectionMetafieldValue[]
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId || !Array.isArray(body.metafields)) {
      return NextResponse.json({ error: 'collectionId and metafields are required' }, { status: 400 })
    }

    const client = clientFromEnv()
    const errors = await client.setCollectionMetafields(body.collectionId, body.metafields)
    if (errors.length) {
      return NextResponse.json({ error: errors.join('; ') }, { status: 400 })
    }

    const caller = await getSessionUser()
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection Metafields Updated',
      `"${body.collectionTitle ?? body.collectionId}" — ${body.metafields.length} field(s): ${body.metafields.map(m => `${m.namespace}.${m.key}`).join(', ')}`,
    )

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Save failed' }, { status: 500 })
  }
}
