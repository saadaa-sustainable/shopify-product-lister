import { NextResponse } from 'next/server'
import { listCampaigns } from '@/lib/fake-price-campaigns'

export const runtime = 'nodejs'

export async function GET() {
  try {
    return NextResponse.json({ campaigns: await listCampaigns() })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
