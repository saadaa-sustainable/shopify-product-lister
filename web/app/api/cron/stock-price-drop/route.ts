import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { runDaily } from '@/lib/stock-price-drop-job'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Daily stock price drop (vercel.json, 02:30 IST). Preview mode builds the plan only; automatic mode also applies it. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const r = await runDaily(clientFromEnv(), 'cron')
    return NextResponse.json({ ok: true, mode: r.mode, styles: r.plan.styles, cut: r.plan.cut, restore: r.plan.restore, applied: r.applied })
  } catch (e) {
    console.error('[stock-price-drop] cron', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Stock price drop run failed' }, { status: 500 })
  }
}
