import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const definitionId = req.nextUrl.searchParams.get('definitionId')
    if (!definitionId) {
      return NextResponse.json({ error: 'definitionId is required' }, { status: 400 })
    }
    const client = clientFromEnv()
    const schema = await client.getMetaobjectDefinitionFields(definitionId)
    if (!schema) {
      return NextResponse.json({ error: 'Metaobject definition not found' }, { status: 404 })
    }
    return NextResponse.json(schema)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}
