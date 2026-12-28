import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const sp = req.nextUrl.searchParams
    const q = sp.get('q') ?? undefined
    const typeParam = sp.get('type')
    const type = typeParam === 'smart' || typeParam === 'custom' ? typeParam : undefined

    const client = clientFromEnv()
    const collections = await client.listCollections({ q, type, first: 25 })
    return NextResponse.json({ collections })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'List failed' }, { status: 500 })
  }
}
