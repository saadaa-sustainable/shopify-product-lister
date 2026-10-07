import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, writeThemeFile } from '@/lib/theme-file'
import { buildDiscoverMap, DISCOVER_FILE } from '@/lib/discover-map'
import { runIdFrom } from '@/lib/nightly-tasks'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Rebuilds assets/discover-map.json — the category browser behind "Discover more" on the lean
 *  collection template. POST { action: 'preview' } computes only; 'publish' writes the asset. */
export async function POST(req: Request) {
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const user = sessionUser ?? { name: 'Nightly job', role: 'system' }
  const runId = runIdFrom(req)
  const body = (await req.json().catch(() => ({}))) as { action?: unknown }
  const action = body.action === 'preview' ? 'preview' : 'publish'
  try {
    const client = clientFromEnv()
    const { map, body: file } = await buildDiscoverMap(client)
    const counts = { women: map.women.reduce((n, g) => n + g.cards.length, 0), men: map.men.reduce((n, g) => n + g.cards.length, 0) }
    if (!counts.women || !counts.men) return NextResponse.json({ error: `Empty catalogue: women ${counts.women}, men ${counts.men} — refusing to publish` }, { status: 500 })
    if (action === 'preview') return NextResponse.json({ action, counts, bytes: file.length })
    const theme = await mainTheme(client)
    await writeThemeFile(client, theme.id, DISCOVER_FILE, file, { actor: user.name, runId })
    await logChange(user.name, user.role, 'Discover map rebuilt', `${DISCOVER_FILE}: women ${counts.women} cards, men ${counts.men} cards`, { runId })
    return NextResponse.json({ action, counts, bytes: file.length, theme: theme.name })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
