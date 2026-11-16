import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import { runIdFrom } from '@/lib/nightly-tasks'
import { buildDhv2Home, type ReadThemeFile, type SnapDiff, type ThemeSnapshot } from '@/lib/dhv2-home-snap'
import { targetThemeIds } from '@/lib/dhv2-targets'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Page snapshots on the Dhanteras v2 theme — server-built product lists the storefront reads from the
 *  CDN instead of querying the Storefront API on every visit. Each page falls back to live calls when its
 *  snapshot is missing or older than 48 h, so a missed night degrades speed, not content.
 *
 *  Snapshots are built from the published (MAIN) theme and written to it plus every theme in
 *  EXTRA_THEMES that has not passed its `until` date (A/B test themes serve the same home page to
 *  their share of visitors, so they need the same fresh files). DHV2_THEME_IDS (comma list)
 *  overrides the whole list; the first id is the one read from.
 *  11 Nov 2026: the old default (unpublished Dhanteras v2 theme 168007303414) left the live theme's
 *  snapshot unrefreshed after that design went live, so its home tabs fell back to slow live calls.
 *
 *  POST { action: 'preview' }   compute and return counts + diffs, write nothing
 *  POST { action: 'publish' }   compute and write the theme files (the nightly job's action)
 *
 *  The answer carries `diffs` (one per page, against the file now on the theme); the nightly stores it
 *  as the run summary and the Nightly page's "What changed" shows a block per page from it.
 */
const SNAPSHOTS: { title: string; build: (readFile: ReadThemeFile, themeId: string) => Promise<ThemeSnapshot> }[] = [
  { title: 'Home · Shop tabs (Dhanteras)', build: readFile => buildDhv2Home(readFile) },
  /* 16 Nov 2026: Diwali Special dropped — the campaign page no longer renders its config, so every night since 11 Nov failed
     ('Diwali Special page did not render its config') and turned the nightly red. buildDhv2Diwali stays in lib for a re-run. */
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
    const ids = targetThemeIds((await mainTheme(client)).id.split('/').pop() as string)
    const gid = (id: string) => `gid://shopify/OnlineStoreTheme/${id}`
    const themeId = gid(ids[0])   // built from (and diffed against) this theme
    const readFile: ReadThemeFile = async f => (await readThemeFiles(client, themeId, [f])).get(f) ?? null

    // Independent pages: one failing must not stop the others from publishing.
    const results = await Promise.all(SNAPSHOTS.map(async s => {
      try {
        const { files, counts, diff } = await s.build(readFile, ids[0])
        if (action === 'publish') {
          const written: string[] = []
          for (const id of ids) {
            try {
              for (const [f, b] of Object.entries(files)) await writeThemeFile(client, gid(id), f, b, { actor: user.name, runId })
              written.push(id)
            } catch (e) {
              if (id === ids[0]) throw e   // the published theme must get it; an ended A/B theme may be gone
              console.error(`[dhv2-snapshot] ${s.title}: theme ${id} not written:`, e instanceof Error ? e.message : e)
            }
          }
          await logChange(user.name, user.role, `${s.title} snapshot rebuilt`,
            `${Object.keys(files).join(' + ')} on theme ${written.join(', ')}: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}`, { runId })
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
      { action, theme: ids.join(','), pages, diffs, ...(failed.length ? { error: failed.map(r => `${r.title}: ${r.error}`).join('; ') } : {}) },
      { status: failed.length ? 500 : 200 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
