import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { unstable_cache } from 'next/cache'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

// listColorSwatches scans up to ~2000 products on every call. Swatches change
// rarely, so memoize for 60s — turns a multi-second scan into an instant hit
// for the common case. Display-only data; 60s staleness is acceptable.
const getCachedSwatches = unstable_cache(
  async () => clientFromEnv().listColorSwatches(),
  ['color-swatches-v1'],
  { revalidate: 60, tags: ['colors'] },
)

export async function GET() {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const colors = await getCachedSwatches()
    return NextResponse.json({ colors }, {
      headers: { 'Cache-Control': 'private, max-age=30, stale-while-revalidate=120' },
    })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}
