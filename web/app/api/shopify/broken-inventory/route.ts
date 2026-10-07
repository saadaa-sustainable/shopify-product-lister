import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { recordChange } from '@/lib/lister-db'
import { BROKEN_COLLECTION, syncBrokenInventory } from '@/lib/broken-inventory'
import { runIdFrom } from '@/lib/nightly-tasks'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Keeps the Broken Inventory collection current: tags products whose sizes are half sold out,
 *  untags the rest, then orders the collection goodbye_edition first, best-selling within.
 *  POST { action: 'preview' } computes only; 'publish' writes. */
export async function POST(req: Request) {
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const user = sessionUser ?? { name: 'Nightly job', role: 'system' }
  const body = (await req.json().catch(() => ({}))) as { action?: unknown }
  const publish = body.action !== 'preview'
  try {
    const r = await syncBrokenInventory(clientFromEnv(), { publish })
    if (publish && (r.added.length || r.removed.length || r.reordered)) {
      // recordChange, not logChange: a "collection" logChange emails the team, and this runs nightly
      await recordChange({
        area: 'collections', action: 'Broken Inventory synced',
        target: { kind: 'collection', ...BROKEN_COLLECTION },
        summary: `Broken Inventory: ${r.before} → ${r.broken} products (+${r.added.length} / −${r.removed.length})${r.reordered ? ', re-sorted' : ''}`,
        before: { count: r.before },
        after: { count: r.broken, added: r.added, removed: r.removed, reordered: r.reordered },
        actor: { label: user.name },
        runId: runIdFrom(req),
      })
    }
    return NextResponse.json({ action: publish ? 'publish' : 'preview', ...r, ...(r.ok ? {} : { error: r.errors?.join('; ') }) }, { status: r.ok ? 200 : 500 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
