import { NextRequest, NextResponse } from 'next/server'
import { requireUser, STAFF_ROLES } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'
const ALLOWED = [...STAFF_ROLES, 'performance']

/** Search for the "Add a page" picker. Its own route, so the performance role reaches it without the collections route for every tool. */
export async function GET(req: NextRequest) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  try {
    const q = req.nextUrl.searchParams.get('q')?.trim() || undefined
    const collections = await clientFromEnv().listCollections({ q, first: 25 })
    return NextResponse.json({ collections }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'List failed' }, { status: 500 })
  }
}
