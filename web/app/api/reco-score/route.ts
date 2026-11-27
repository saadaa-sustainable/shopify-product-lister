import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { startRun, finishRun } from '@/lib/lister-db'
import { buildRecoPlan, writeRecoPlan, writeRecoSheet } from '@/lib/reco-score'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Hourly collection sorting (More <Kind> / Pair It With / Bought Together order / reco_score), see lib/reco-score.ts.
 *  Runs every hour from the Vercel cron in vercel.json (team is on Pro). */
/** Vercel cron (vercel.json, every hour at minute 0) calls GET with Authorization: Bearer CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return run(req, true)
}

/** Manual run: signed-in user, or x-cron-key = CRON_SECRET. ?dry=1 builds the plan and writes nothing. */
export async function POST(req: Request) {
  const isCron = !!process.env.CRON_SECRET && req.headers.get('x-cron-key') === process.env.CRON_SECRET
  if (!isCron && !(await getSessionUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return run(req, isCron)
}

async function run(req: Request, isCron: boolean) {
  const dry = new URL(req.url).searchParams.get('dry') === '1'
  const runId = dry ? null : await startRun('reco-score', { trigger: isCron ? 'cron' : 'manual' })
  try {
    const client = clientFromEnv()
    const { plan, scores, codeOf } = await buildRecoPlan(client)
    const lists = plan.filter(r => r.more?.length).length
    if (dry) return NextResponse.json({ ok: true, dry, collections: plan.length, lists, scores: scores.size,
      sample: plan.filter(r => r.more?.length).slice(0, 5).map(r => ({ handle: r.handle, kind: r.kind, more: r.more!.length, pair: r.pair?.length ?? 0 })) })
    const written = await writeRecoPlan(client, plan, scores, codeOf)
    const sheetRows = await writeRecoSheet(plan, { trigger: isCron ? 'hourly' : 'manual', ...written }).catch(e => `sheet failed: ${e instanceof Error ? e.message : e}`)
    const { changes, ...counts } = written
    const summary = { collections: plan.length, lists, ...counts, changed: changes.length, changes: changes.slice(0, 40), sheetRows }
    await finishRun(runId, { status: written.errors.length ? 'partial' : 'ok', summary, error: written.errors.join('; ') || null })
    return NextResponse.json({ ok: true, ...summary })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await finishRun(runId, { status: 'failed', error: msg })
    return NextResponse.json({ ok: false, error: msg }, { status: 500 })
  }
}
