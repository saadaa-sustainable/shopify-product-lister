import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const { ids } = (await req.json()) as { ids: string[] }
    if (!Array.isArray(ids) || !ids.length) {
      return NextResponse.json({ error: 'ids are required' }, { status: 400 })
    }
    const client = clientFromEnv()
    const collections = await client.getCollectionsCore(ids)
    return NextResponse.json({ collections })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}
