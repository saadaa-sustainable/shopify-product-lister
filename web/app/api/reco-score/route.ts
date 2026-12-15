import { syncRoundels90 } from '@/lib/roundels90'
import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { startRun, finishRun } from '@/lib/lister-db'
import { buildRecoPlan, writeRecoPlan, writeRecoSheet } from '@/lib/reco-score'
import { syncSold7d } from '@/lib/sold-7d'
import { syncSetsOos } from '@/lib/sets-oos'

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
    const { plan, scores, codeOf, rank90, roundelRanks } = await buildRecoPlan(client)
    const lists = plan.filter(r => r.more?.length).length
    if (dry) return NextResponse.json({ ok: true, dry, rank90Products: Object.keys(rank90).length, collections: plan.length, lists, scores: scores.size,
      sample: plan.filter(r => r.more?.length).slice(0, 5).map(r => ({ handle: r.handle, kind: r.kind, more: r.more!.length, pair: r.pair?.length ?? 0 })) })
    const written = await writeRecoPlan(client, plan, scores, codeOf, rank90)
    const roundels90 = isCron && !written.errors.length
      ? await syncRoundels90(client, roundelRanks).catch(e => {
          written.errors.push('roundels90: ' + (e instanceof Error ? e.message : String(e)))
          return { written: false }
        })
      : undefined
    // Product page info strip: orders per product in the last 7 days -> custom.sold_7d. Off until SOLD_7D=1 (cron) or ?sold7d=on|test (manual); never breaks the run.
    const sp = new URL(req.url).searchParams.get('sold7d')
    const sold7d = (sp === 'on' || sp === 'test' || (isCron && process.env.SOLD_7D === '1'))
      ? await syncSold7d(client, [...scores.keys()], { limit: sp === 'test' ? 10 : undefined }).catch(e => ({ error: e instanceof Error ? e.message : String(e) }))
      : undefined
    const sheetRows = await writeRecoSheet(plan, { trigger: isCron ? 'hourly' : 'manual', ...written }).catch(e => `sheet failed: ${e instanceof Error ? e.message : e}`)
    const { changes, ...counts } = written
    // Sets / co-ords with an out-of-stock or inactive part -> DRAFT (tag auto-oos-draft); back ACTIVE when every part is in stock. Off until SETS_OOS=1 (cron) or ?setsoos=on|dry.
    const so = new URL(req.url).searchParams.get('setsoos')
    const setsOos = (so === 'on' || so === 'dry' || (isCron && process.env.SETS_OOS === '1'))
      ? await syncSetsOos(client, { dry: so === 'dry' }).catch(e => ({ error: e instanceof Error ? e.message : String(e) }))
      : undefined
    const summary = { collections: plan.length, lists, ...counts, changed: changes.length, changes: changes.slice(0, 40), sheetRows, sold7d, setsOos, roundels90 }
    await finishRun(runId, { status: written.errors.length ? 'partial' : 'ok', summary, error: written.errors.join('; ') || null })
    return NextResponse.json({ ok: true, ...summary })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await finishRun(runId, { status: 'failed', error: msg })
    return NextResponse.json({ ok: false, error: msg }, { status: 500 })
  }
}
