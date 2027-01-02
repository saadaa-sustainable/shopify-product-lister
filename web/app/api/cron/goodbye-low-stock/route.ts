import { NextResponse } from 'next/server'
import { logChange } from '@/lib/change-log'
import { sendEmail } from '@/lib/email'
import { runLowStock, type Move } from '@/lib/goodbye-low-stock'
import { finishRun, startRun } from '@/lib/lister-db'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'
export const maxDuration = 300

const JOB_KEY = 'goodbye-low-stock'
const ALERT_TO = 'devesh@saadaa.in'
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const names = (l: Move[]) => l.map(p => `${p.sku} ${p.title} (${p.stock})`).join('; ')

async function alert(what: string, detail: string) {
  const sent = await sendEmail('Goodbye low-stock job needs a look', what, [{ label: 'Why', value: esc(detail.slice(0, 900)) }], undefined, ALERT_TO)
  if (!sent) console.error('[goodbye-low-stock] alert email was not sent')
}

/**
 * Daily at 12:00 am IST (vercel.json; swatch-order follows at 12:15 because it rewrites the same swatch lists): a colour with under 15 units in total is sold only on the Goodbye Edition page;
 * at 15 or more it returns to its normal pages. The rule and the exceptions are in lib/goodbye-low-stock.
 *
 * It writes ONLY when GOODBYE_LOW_STOCK_WRITE is exactly `on`; anything else, and `?dryRun=1` always,
 * answers with the full plan and changes nothing. A failed read or a safety stop also writes nothing.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const armed = process.env.GOODBYE_LOW_STOCK_WRITE === 'on'
  const write = armed && !['1', 'true'].includes(new URL(request.url).searchParams.get('dryRun') ?? '')
  const runId = write ? await startRun(JOB_KEY, { trigger: 'cron' }) : null
  try {
    const { plan, swatchLists, result } = await runLowStock(clientFromEnv(), write)
    const counts = { hide: plan.hide.length, show: plan.show.length, kept: plan.kept.length, hidden: plan.hidden.size, swatchLists }
    console.info(`[goodbye-low-stock] ${write ? 'write' : 'dry run'}: ${JSON.stringify(counts)}${plan.stop ? ` · ${plan.stop}` : ''}${result?.errors.length ? ` · ${result.errors.length} errors` : ''}`)
    if (result && (result.hidden.length || result.shown.length)) {
      await logChange('Goodbye low-stock job', 'system', 'Low-stock colours moved', [
        result.hidden.length ? `Under 15 units, now only on Goodbye Edition (${result.hidden.length}): ${names(result.hidden)}` : '',
        result.shown.length ? `Back on normal pages (${result.shown.length}): ${names(result.shown)}` : '',
      ].filter(Boolean).join(' · '), { runId, db: { before: { active: result.hidden, unlisted: result.shown }, after: { unlisted: result.hidden, active: result.shown } } })
    }
    const problem = plan.stop ?? (result?.errors.length ? result.errors.slice(0, 8).join('; ') : null)
    await finishRun(runId, { status: plan.stop ? 'failed' : problem ? 'partial' : 'ok', summary: counts, error: problem?.slice(0, 900) ?? null })
    if (write && problem) await alert(plan.stop ? 'Safety stop, nothing changed' : 'Shopify refused some changes', problem)
    return NextResponse.json({ ok: !problem, writes: armed ? 'on' : 'off', stop: plan.stop, counts, hide: plan.hide, show: plan.show, kept: plan.kept, result }, { status: write && problem ? 500 : 200 })
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    console.error(`[goodbye-low-stock] failed: ${error}`)
    await finishRun(runId, { status: 'failed', error })
    if (write) await alert('Run failed', error)
    return NextResponse.json({ ok: false, error }, { status: 500 })
  }
}
