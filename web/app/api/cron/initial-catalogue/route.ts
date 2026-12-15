import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { syncInitial } from '@/lib/initial-catalogue'

export const runtime = 'nodejs'
export const maxDuration = 300
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const result = await syncInitial(clientFromEnv())
  const ok = !result.errors.length
  return NextResponse.json({ ok, ...result }, { status: ok ? 200 : 502 })
}
