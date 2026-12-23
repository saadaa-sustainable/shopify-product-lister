import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, writeThemeFile } from '@/lib/theme-file'
import {
  appendSnapshotPush, discoverSubPages, historyForDisplay, historyRow, planSync, readLastRun, refreshStoreSnapshots, readSnapshotHistory, readSnapshots,
  runPages, snapshotFile, summarisePage, summaryLine, writeLastRun, type LastRun,
} from '@/lib/subpage-snapshots'
import { runIdFrom } from '@/lib/nightly-tasks'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Rebuilds the saw3 product snapshots behind the Shop All gender sub-pages. See
 *  lib/subpage-snapshots.ts for why they need a nightly rebuild.
 *
 *  GET / POST { action: 'status' }   list the sub-pages with their snapshot age and size
 *  POST { action: 'preview' }        rebuild in memory and return the before/after diff, write nothing
 *  POST { action: 'publish' }        write every changed snapshot that passes the guard, plus the files behind Shop All Women / Men
 *                                    3–5, Broken Sizes and Get 2 (nightly job, and after a stock price drop Apply);
 *                                    every run, quiet or not, overwrites custom.subpage_snapshot_last_run
 */
async function auth(req: Request) {
  /* The nightly job has no session; it presents CRON_SECRET instead. */
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return null
  return sessionUser ?? { name: 'Nightly job', role: 'system' }
}

async function status() {
  const client = clientFromEnv()
  const theme = await mainTheme(client)
  const pages = await discoverSubPages(client, theme.id)
  const [snaps, { history }, lastRun] = await Promise.all([
    readSnapshots(client, theme.id, pages), readSnapshotHistory(client), readLastRun(client).catch(() => null),
  ])
  const summaries = pages.map(p => summarisePage(p, snaps.get(p.source) ?? null))
  return { theme: theme.name, pages: summaries, history: historyForDisplay(history, summaries), lastRun }
}

export async function GET(req: Request) {
  if (!(await auth(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json(await status())
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const user = await auth(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const runId = runIdFrom(req)
  const body = (await req.json().catch(() => ({}))) as { action?: unknown }
  const action = body.action === 'status' ? 'status' : body.action === 'preview' ? 'preview' : 'publish'

  const started = Date.now()
  const run = (pages: LastRun['pages'], error?: string): LastRun => ({
    ts: new Date().toISOString(), trigger: user.role === 'system' ? 'cron' : 'manual', by: user.name,
    durationMs: Date.now() - started, pages, ...(error ? { error } : {}),
  })

  try {
    if (action === 'status') return NextResponse.json(await status())

    const client = clientFromEnv()
    const { theme, diffs, bodies } = await planSync(client)
    if (action === 'preview') return NextResponse.json({ action, theme: theme.name, diffs })

    // Each page stands alone: a refused or failed page is reported, the rest still publish.
    const written: string[] = []
    for (const d of diffs) {
      const file = bodies.get(d.page.source)
      if (d.error || !d.changed || !file) continue
      try {
        await writeThemeFile(client, theme.id, snapshotFile(d.page.source), file, { actor: user.name, runId })
        written.push(d.page.source)
      } catch (e) {
        d.error = `Write failed: ${e instanceof Error ? e.message : String(e)}`
      }
    }
    // the other pages on the same engine (Shop All Women / Men 3–5, Broken Sizes, Get 2)
    const store = await refreshStoreSnapshots(client, theme, { actor: user.name, runId })
    const storeFailed = store.filter(s => s.status === 'failed')
    const failed = diffs.filter(d => d.error)
    const reported = diffs.filter(d => written.includes(d.page.source) || d.error)
    const lines = [
      ...diffs.filter(d => written.includes(d.page.source)).map(summaryLine),
      ...failed.map(d => `${d.page.title}: NOT published — ${d.error}`),
      ...store.filter(s => s.status !== 'unchanged').map(s => (s.status === 'written' ? `${s.title}: ${s.products} products` : `${s.title}: NOT published — ${s.error}`)),
    ]

    let history
    if (lines.length) {
      history = await appendSnapshotPush(client, {
        id: crypto.randomUUID(), ts: new Date().toISOString(), user: user.name, theme: theme.name,
        lines, rows: reported.map(historyRow), written: written.length, failed: failed.length + storeFailed.length,
      }).catch(() => undefined)
      await logChange(user.name, user.role, 'Sub-page snapshots rebuilt', lines.join('\n'), { runId })
    }

    await writeLastRun(client, run(runPages(diffs, written))).catch(() => {})

    const errors = [...failed.map(d => `${d.page.title}: ${d.error}`), ...storeFailed.map(s => `${s.title}: ${s.error}`)]
    const ok = !errors.length
    return NextResponse.json(
      { action, theme: theme.name, diffs, written, store, history, ...(ok ? {} : { error: errors.join('; ') }) },
      { status: ok ? 200 : 500 })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (action === 'publish') {
      try { await writeLastRun(clientFromEnv(), run([], message)) } catch { /* the response still carries the error */ }
    }
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
