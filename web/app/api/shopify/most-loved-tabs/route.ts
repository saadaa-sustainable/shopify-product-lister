import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, writeThemeFile } from '@/lib/theme-file'
import { buildTabs, TABS_FILE } from '@/lib/most-loved-tabs'
import { runIdFrom } from '@/lib/nightly-tasks'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Rebuilds assets/saw-tabs.json — the Top Rated / Best Sellers / Price Drop membership the
 *  storefront reads. See lib/most-loved-tabs.ts for why the decision cannot be made on the
 *  storefront side.
 *
 *  POST { action: 'preview' }   compute and return the counts, write nothing
 *  POST { action: 'publish' }   compute and write the theme asset (the nightly job's action)
 */
export async function POST(req: Request) {
  /* The nightly job has no session; it presents CRON_SECRET instead. */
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
    const { body: file, counts, overlaps } = await buildTabs(client)

    // A product in two tabs means the single-pass assignment broke. Publishing that would show the
    // same card twice on one page, so stop rather than ship it.
    if (overlaps.length) {
      return NextResponse.json({ error: `Products landed in more than one tab: ${overlaps.slice(0, 10).join(', ')}` }, { status: 500 })
    }
    const empty = (['best', 'top', 'drop'] as const).filter(k => !counts[k].total)
    if (empty.length) {
      return NextResponse.json({ error: `No products qualified for: ${empty.join(', ')} — refusing to publish an empty tab` }, { status: 500 })
    }

    if (action === 'preview') return NextResponse.json({ action, counts, bytes: file.length })

    const theme = await mainTheme(client)
    await writeThemeFile(client, theme.id, TABS_FILE, file, { actor: user.name, runId })

    const summary = (['best', 'top', 'drop'] as const)
      .map(k => `${k} ${counts[k].total} (${counts[k].airy} Airy Linen)`).join(', ')
    await logChange(user.name, user.role, 'Most Loved tabs rebuilt', `${TABS_FILE}: ${summary}`, { runId })

    return NextResponse.json({ action, counts, bytes: file.length, theme: theme.name })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
