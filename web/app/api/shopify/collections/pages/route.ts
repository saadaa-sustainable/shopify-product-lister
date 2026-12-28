import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const q = req.nextUrl.searchParams.get('q') ?? undefined
    const client = clientFromEnv()
    const pages = await client.listPages(q)
    return NextResponse.json({ pages })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Pages load failed' }, { status: 500 })
  }
}
