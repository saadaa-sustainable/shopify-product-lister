import { after, NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { validHmac } from '@/lib/shopify-webhook'
import { runShopifyThemeSync } from '@/lib/shopify-theme-sync'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

const ALLOWED_TOPICS = new Set(['themes/update', 'themes/publish', 'themes/create', 'themes/delete'])

/** Shopify webhook handler for themes/update, themes/publish, themes/create, themes/delete.
 *  Verifies X-Shopify-Hmac-Sha256 using SHOPIFY_WEBHOOK_SECRET, answers within Shopify's 5 s
 *  limit, and runs the incremental theme changelog sync in Next.js after(). */
export async function POST(req: NextRequest) {
  const raw = await req.text()
  if (!validHmac(raw, req.headers.get('x-shopify-hmac-sha256'), process.env.SHOPIFY_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const topic = (req.headers.get('x-shopify-topic') || '').toLowerCase()
  if (topic && !ALLOWED_TOPICS.has(topic)) {
    return NextResponse.json({ ok: true, skipped: `unhandled topic: ${topic}` })
  }

  let themeId: number | string | null = null
  try {
    const parsed = JSON.parse(raw) as { id?: number | string }
    themeId = parsed?.id ?? null
  } catch { /* ignore malformed body; sync re-reads Shopify directly */ }

  after(async () => {
    try {
      const r = await runShopifyThemeSync(clientFromEnv(), { trigger: 'cron', source: `webhook:${topic || 'theme'}` })
      console.log(
        `[shopify-theme-webhook] topic=${topic || 'unknown'} theme=${themeId ?? '?'}: ` +
        `themeChanges=${r.themeChanges} files=${r.fileChangesRecorded}/${r.fileChangesDetected} ` +
        `skippedLister=${r.skippedListerWrites} sheetRows=${r.sheetRowsAppended}`,
      )
    } catch (e) {
      console.error('[shopify-theme-webhook] sync failed:', e instanceof Error ? e.message : e)
    }
  })

  return NextResponse.json({ ok: true, queued: true, topic: topic || 'theme', themeId })
}
