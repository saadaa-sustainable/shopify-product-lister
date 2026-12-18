import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { isCronRequest } from '@/proxy'
import { runShopifyThemeSync } from '@/lib/shopify-theme-sync'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/** Every 15 minutes: reconciles Shopify live theme files and all store themes against the
 *  baseline stored in public.jobs, recording direct Shopify changes into change_events,
 *  snapshots, and (when not already logged manually) Master Change Log 2.0. */
export async function GET(req: NextRequest) {
  if (!isCronRequest(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const result = await runShopifyThemeSync(clientFromEnv(), { trigger: 'cron', source: 'vercel-cron' })
    return NextResponse.json(result)
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Shopify theme sync failed'
    console.error('[cron/shopify-theme-sync]', msg)
    return NextResponse.json({ ok: false, error: msg }, { status: 500 })
  }
}
