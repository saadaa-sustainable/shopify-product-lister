import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { sendEmail } from '@/lib/email'
import { syncDiscontinueSheet } from '@/lib/discontinue-sync'

export const runtime = 'nodejs'
export const maxDuration = 300

const JOB_KEY = 'discontinue-sheet'
const ALERT_TO = 'devesh@saadaa.in'
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** A night that stopped or failed is mailed, like the nightly job's failures: nobody reads the function log unprompted. */
async function alert(what: string, detail: string) {
  const sent = await sendEmail('Discontinue sheet sync needs a look', what, [{ label: 'Why', value: esc(detail.slice(0, 900)) }], undefined, ALERT_TO)
  if (!sent) console.error('[discontinue-sheet] alert email was not sent (GOOGLE_APPS_SCRIPT_EMAIL_URL unset or send failed)')
}

/**
 * Nightly (vercel.json, 02:45 IST): Shopify's `discontinued` tag follows the FY26-27 Production
 * Sheet, tab DISCONTINUE, where AK / MT tick "Final Approval" per colour line. Approved lines are
 * tagged; every other product carrying the tag loses it (blank or FALSE on the sheet, or not on it).
 * Pick Any / pack bundles and A/B copies are reported, never written. The rule is
 * lib/discontinue planSheetSync, the same one behind the Hub's "Discontinue list" button.
 *
 * It writes ONLY when DISCONTINUE_CRON_WRITE is exactly `on`; anything else, and `?dryRun=1` always,
 * answers with the full plan and changes nothing. A failed sheet read, an empty sheet, no approved
 * line, more than 150 to untag or more than 300 to tag also write nothing, answer 500 and mail the reason.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const armed = process.env.DISCONTINUE_CRON_WRITE === 'on'
  const dryRun = ['1', 'true'].includes(new URL(request.url).searchParams.get('dryRun') ?? '')
  const steps: string[] = []
  try {
    const r = await syncDiscontinueSheet(clientFromEnv(), {
      jobKey: JOB_KEY, trigger: 'cron', by: { name: 'Discontinue sheet sync', role: 'system' },
      write: armed && !dryRun, mark: (step, ms) => { steps.push(`${step} ${ms}ms`) },
    })
    const { result, outcome, stop } = r
    const counts = { lines: r.lines.total, approved: r.lines.approved, toTag: r.toTag.length, toUntag: r.untag.length, excluded: r.excluded.length, notFound: r.notFound.length }
    console.info(`[discontinue-sheet] ${outcome}${armed ? '' : ' (writes off)'}: ${JSON.stringify(counts)}${stop ? ` · ${stop}` : ''}${result ? ` · ${result.tagged} tagged, ${result.untagged} untagged, ${result.errors.length} errors` : ''} · ${steps.join(' · ')}`)
    // A safety stop or a Shopify refusal is a failed night: the cron dashboard should show it red.
    const failed = outcome === 'stopped' || !!result?.errors.length
    if (outcome === 'stopped') await alert('Safety stop', stop ?? '')
    else if (result?.errors.length) await sendEmail('Discontinue sheet sync: Shopify refused some products', 'Partly written',
      [{ label: 'Written', value: `${result.tagged} tagged, ${result.untagged} untagged` }, { label: 'Refused', value: esc(result.errors.slice(0, 8).join('; ').slice(0, 900)) }], undefined, ALERT_TO)
    return NextResponse.json({ ok: !failed, outcome, writes: armed ? 'on' : 'off', stop, counts, toTag: r.toTag, toUntag: r.untag, excluded: r.excluded, notFound: r.notFound, result }, { status: failed ? 500 : 200 })
  } catch (e) {
    // A read that failed or stalled lands here, before anything was planned or written.
    const error = e instanceof Error ? e.message : String(e)
    console.error(`[discontinue-sheet] failed: ${error} · ${steps.join(' · ')}`)
    await alert('Run failed', error)
    return NextResponse.json({ ok: false, outcome: 'failed', error }, { status: 500 })
  }
}
