import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams
    const definitionId = sp.get('definitionId')
    const q = sp.get('q') ?? undefined
    if (!definitionId) {
      return NextResponse.json({ error: 'definitionId is required' }, { status: 400 })
    }
    const client = clientFromEnv()
    const metaobjects = await client.listMetaobjectsByDefinition(definitionId, q)
    return NextResponse.json({ metaobjects })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Metaobjects load failed' }, { status: 500 })
  }
}
