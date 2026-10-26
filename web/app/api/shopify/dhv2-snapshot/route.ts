import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import { runIdFrom } from '@/lib/nightly-tasks'
import { buildDhv2Home, type ReadThemeFile, type SnapDiff, type ThemeSnapshot } from '@/lib/dhv2-home-snap'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Page snapshots on the Dhanteras v2 theme — server-built product lists the storefront reads from the
 *  CDN instead of querying the Storefront API on every visit. Each page falls back to live calls when its
 *  snapshot is missing or older than 48 h, so a missed night degrades speed, not content.
 *
 *  The theme is DHV2_THEME_ID (default: the unpublished Dhanteras v2 theme). Once that theme is
 *  published, point DHV2_THEME_ID at it — it is then the live theme.
 *
 *  POST { action: 'preview' }   compute and return counts + diffs, write nothing
 *  POST { action: 'publish' }   compute and write the theme files (the nightly job's action)
 *
 *  The answer carries `diffs` (one per page, against the file now on the theme); the nightly stores it
 *  as the run summary and the Nightly page's "What changed" shows a block per page from it.
 */
const SNAPSHOTS: { title: string; build: (readFile: ReadThemeFile) => Promise<ThemeSnapshot> }[] = [
  { title: 'Home · Shop tabs (Dhanteras)', build: buildDhv2Home },
  // Diwali Special page snapshot goes here once its format is final: a builder in lib/ that returns
  // { files, counts, diff } like buildDhv2Home. Its page must keep a live fallback too.
]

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
    const themeId = `gid://shopify/OnlineStoreTheme/${process.env.DHV2_THEME_ID || '168007303414'}`
    const readFile: ReadThemeFile = async f => (await readThemeFiles(client, themeId, [f])).get(f) ?? null

    // Independent pages: one failing must not stop the others from publishing.
    const results = await Promise.all(SNAPSHOTS.map(async s => {
      try {
        const { files, counts, diff } = await s.build(readFile)
        if (action === 'publish') {
          for (const [f, b] of Object.entries(files)) await writeThemeFile(client, themeId, f, b, { actor: user.name, runId })
          await logChange(user.name, user.role, `${s.title} snapshot rebuilt`,
            `${Object.keys(files).join(' + ')} on theme ${themeId.split('/').pop()}: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}`, { runId })
        }
        return { title: s.title, ok: true, counts, bytes: Object.fromEntries(Object.entries(files).map(([f, b]) => [f, b.length])), diff }
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e)
        const diff: SnapDiff = { page: { title: s.title }, unit: 'card', beforeCount: 0, afterCount: 0, added: [], removed: [], genders: [], error }
        return { title: s.title, ok: false, error, diff }
      }
    }))

    const diffs = results.map(r => r.diff)
    const pages = results.map(r => ({ ...r, diff: undefined }))   // the diff goes once, in diffs
    const failed = results.filter(r => !r.ok)
    return NextResponse.json(
      { action, theme: themeId.split('/').pop(), pages, diffs, ...(failed.length ? { error: failed.map(r => `${r.title}: ${r.error}`).join('; ') } : {}) },
      { status: failed.length ? 500 : 200 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
