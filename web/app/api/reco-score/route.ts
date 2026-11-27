import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { startRun, finishRun } from '@/lib/lister-db'
import { buildRecoPlan, writeRecoPlan, writeRecoSheet } from '@/lib/reco-score'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Hourly collection sorting (More <Kind> / Pair It With / Bought Together order / reco_score), see lib/reco-score.ts.
 *  Triggered every hour by .github/workflows/reco-score-hourly.yml (Vercel Hobby allows one cron a day).
 *  POST ?dry=1 builds the plan and returns counts, writes nothing. Auth: x-cron-key = CRON_SECRET or RECO_CRON_KEY, or a signed-in user. */
export async function POST(req: Request) {
  const key = req.headers.get('x-cron-key')
  // RECO_CRON_KEY: this job's own key (CRON_SECRET is a Vercel sensitive var and cannot be copied to GitHub)
  const isCron = !!key && ((!!process.env.CRON_SECRET && key === process.env.CRON_SECRET) || (!!process.env.RECO_CRON_KEY && key === process.env.RECO_CRON_KEY))
  if (!isCron && !(await getSessionUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const dry = new URL(req.url).searchParams.get('dry') === '1'
  const runId = dry ? null : await startRun('reco-score', { trigger: isCron ? 'cron' : 'manual' })
  try {
    const client = clientFromEnv()
    const { plan, scores } = await buildRecoPlan(client)
    const lists = plan.filter(r => r.more?.length).length
    if (dry) return NextResponse.json({ ok: true, dry, collections: plan.length, lists, scores: scores.size,
      sample: plan.filter(r => r.more?.length).slice(0, 5).map(r => ({ handle: r.handle, kind: r.kind, more: r.more!.length, pair: r.pair?.length ?? 0 })) })
    const written = await writeRecoPlan(client, plan, scores)
    const sheetRows = await writeRecoSheet(plan).catch(e => `sheet failed: ${e instanceof Error ? e.message : e}`)
    const summary = { collections: plan.length, lists, ...written, sheetRows }
    await finishRun(runId, { status: written.errors.length ? 'partial' : 'ok', summary, error: written.errors.join('; ') || null })
    return NextResponse.json({ ok: true, ...summary })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await finishRun(runId, { status: 'failed', error: msg })
    return NextResponse.json({ ok: false, error: msg }, { status: 500 })
  }
}
