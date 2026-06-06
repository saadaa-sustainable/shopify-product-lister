import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const client = clientFromEnv()
    const colors = await client.listColorSwatches()
    return NextResponse.json({ colors })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}
