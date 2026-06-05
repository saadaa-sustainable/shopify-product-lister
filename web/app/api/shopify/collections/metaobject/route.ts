import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })
    const client = clientFromEnv()
    const mo = await client.getMetaobject(id)
    if (!mo) return NextResponse.json({ error: 'Metaobject not found' }, { status: 404 })
    return NextResponse.json(mo)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}
