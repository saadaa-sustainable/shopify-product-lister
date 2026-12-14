import { NextResponse } from 'next/server'
import { checkSwatchOrder, runSwatchOrder } from '@/lib/swatch-job'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const check = new URL(request.url).searchParams.getAll('check')
    if (check.length > 0 && (check.length !== 1 || check[0] !== '1')) {
      return NextResponse.json({ error: 'Invalid check mode' }, { status: 400 })
    }
    const result = check.length ? await checkSwatchOrder() : await runSwatchOrder()
    return NextResponse.json(result, { status: result.status === 'failed' ? 500 : 200 })
  } catch (error) {
    console.error('[swatch-order] Run unavailable', error instanceof Error ? error.name : 'service error')
    return NextResponse.json({ error: 'Swatch order run unavailable' }, { status: 503 })
  }
}
