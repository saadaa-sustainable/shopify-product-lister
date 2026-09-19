import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { readBundleHistory } from '@/lib/bundle-history-store'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Sign in to view bundle history.' }, { status: 401 })
  if (user.role !== 'admin' && user.role !== 'uploader') return NextResponse.json({ error: 'You cannot view bundle history.' }, { status: 403 })
  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!/^gid:\/\/shopify\/Metaobject\/\d+$/.test(id)) return NextResponse.json({ error: 'Invalid bundle ID.' }, { status: 400 })
  try {
    return NextResponse.json({ entries: await readBundleHistory(clientFromEnv(), id) })
  } catch (error) {
    console.error('Bundle history read failed', { id, error })
    return NextResponse.json({ error: 'Could not load bundle history.' }, { status: 502 })
  }
}
