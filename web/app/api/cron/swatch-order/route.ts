import { NextResponse } from 'next/server'
import { runSwatchOrder } from '@/lib/swatch-job'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await runSwatchOrder()
    return NextResponse.json(result, { status: result.status === 'failed' ? 500 : 200 })
  } catch (error) {
    console.error('[swatch-order] Run unavailable', error instanceof Error ? error.name : 'service error')
    return NextResponse.json({ error: 'Swatch order run unavailable' }, { status: 503 })
  }
}
