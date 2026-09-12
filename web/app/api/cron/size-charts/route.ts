import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Nightly: re-run every chart's stored conditions so a product added today picks up its size
 *  chart without anyone opening the editor. Kiwi used to do this implicitly by matching at render
 *  time; we store the rules instead, so something has to re-run them.
 *
 *  Vercel Cron can only issue a GET, so this hands off to the real endpoint with the shared secret.
 *  It never assigns a product that already belongs to a different chart. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 500 })

  const fromVercel = req.headers.get('user-agent')?.includes('vercel-cron')
  const authed = req.headers.get('authorization') === `Bearer ${secret}`
  if (!fromVercel && !authed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const r = await fetch(new URL('/api/shopify/size-charts', req.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-cron-key': secret },
    body: JSON.stringify({ action: 'reapply' }),
  })
  const j = await r.json()
  return NextResponse.json({ ranAt: new Date().toISOString(), ...j }, { status: r.ok ? 200 : 502 })
}
