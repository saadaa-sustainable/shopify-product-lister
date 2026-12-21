import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import { TaxonomyConfigError } from '@/lib/product-taxonomy'
import { canDiscontinue, type DiscontinueAction, type DiscontinueScope } from '@/lib/discontinue'
import { resolveDiscontinue } from '@/lib/discontinue-data'
import { syncDiscontinueSheet, writeDiscontinue } from '@/lib/discontinue-sync'

export const runtime = 'nodejs'
// Same ceiling as the other Shopify-writing routes; every step below also has its own, shorter limit.
export const maxDuration = 300

const JOB_KEY = 'product-discontinue'
const CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,29}$/
const PRODUCT_RE = /^gid:\/\/shopify\/Product\/\d+$/

/**
 * Discontinue / revert — adds or removes the `discontinued` tag in Shopify.
 *   { action, level: 'code',   code }             every colour of the style code
 *   { action, level: 'colour', code, productId }  that one colour
 *   { action: 'discontinue', level: 'sheet' }     the Production Sheet's DISCONTINUE tab, both ways: approved lines are
 *                                                 tagged, every other tagged product loses the tag (the nightly cron's rule)
 * `dryRun: true` answers with the exact list and writes nothing — the confirm
 * popup shows it. The real call repeats the resolve and, when the popup sent
 * `expect`, refuses to write if the list changed in between.
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  // Dry runs too: the list and the buttons are for the named people only (lib/discontinue DISCONTINUE_EMAILS).
  if (!canDiscontinue(user)) return NextResponse.json({ error: 'Discontinue is limited to Sohan, Devesh and the founders for now' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const action: DiscontinueAction | null = body.action === 'discontinue' || body.action === 'revert' ? body.action : null
  if (!action) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  const dryRun = body.dryRun === true

  let scope: DiscontinueScope | { level: 'sheet' }
  if (body.level === 'sheet') {
    if (action !== 'discontinue') return NextResponse.json({ error: 'The sheet list is applied as it stands. To bring a product back, untick its approval on the sheet.' }, { status: 400 })
    scope = { level: 'sheet' }
  } else {
    const code = String(body.code ?? '').trim().toUpperCase()
    if (!CODE_RE.test(code)) return NextResponse.json({ error: 'Not a product code' }, { status: 400 })
    if (body.level === 'code') scope = { level: 'code', code }
    else if (body.level === 'colour' && PRODUCT_RE.test(String(body.productId ?? ''))) scope = { level: 'colour', code, productId: String(body.productId) }
    else return NextResponse.json({ error: 'Unknown level' }, { status: 400 })
  }

  // One line per request in the function log: which step took how long (and which one stalled).
  const steps: string[] = []
  const mark = (step: string, ms: number) => { steps.push(`${step} ${ms}ms`) }
  const report = (outcome: string) => console.info(`[discontinue] ${action} ${scope.level}${'code' in scope ? ` ${scope.code}` : ''}${dryRun ? ' (preview)' : ''} by ${user.email}: ${outcome} · ${steps.join(' · ')}`)

  try {
    const client = clientFromEnv()
    const by = { name: user.name, role: user.role }
    if (scope.level === 'sheet') {
      const r = await syncDiscontinueSheet(client, { jobKey: JOB_KEY, trigger: 'manual', by, mark, write: !dryRun, expect: typeof body.expect === 'number' ? body.expect : undefined })
      const { result, outcome, ...plan } = r
      report(outcome === 'written' ? `${result!.tagged} tagged, ${result!.untagged} untagged of ${r.writes}${result!.errors.length ? `, ${result!.errors.length} errors` : ''}${result!.productMaster.error ? `, product_master: ${result!.productMaster.error}` : ''}` : `${outcome}, ${r.toTag.length} to tag, ${r.untag.length} to untag`)
      // A safety stop is part of the preview (the popup shows it); asked to write through one, it is a refusal.
      if (outcome === 'stopped' && !dryRun) return NextResponse.json({ error: r.stop, ...plan }, { status: 409 })
      if (outcome === 'changed') return NextResponse.json({ error: 'Shopify or the sheet changed since this list was shown. Review it again.', ...plan }, { status: 409 })
      if (outcome === 'written') return NextResponse.json({ ...plan, ...result })
      return NextResponse.json(dryRun ? { dryRun: true, ...plan } : { ...plan, written: 0, tagged: 0, untagged: 0, errors: [], states: {} })
    }

    const resolved = await resolveDiscontinue(client, action, scope, mark)
    const { plan } = resolved
    if (plan.products.length === 0) {
      return NextResponse.json({ error: scope.level === 'code' ? `No Shopify products found for ${scope.code}` : `That colour is not part of ${scope.code}` }, { status: 404 })
    }
    if (dryRun) { report(`${plan.writes} to write`); return NextResponse.json({ dryRun: true, ...plan }) }

    if (typeof body.expect === 'number' && body.expect !== plan.writes) {
      return NextResponse.json({ error: 'Shopify changed since this list was shown. Review it again.', ...plan }, { status: 409 })
    }
    if (plan.writes === 0) return NextResponse.json({ ...plan, written: 0, errors: [], states: {} })

    const code = scope.code
    const r = await writeDiscontinue(client, resolved, {
      jobKey: JOB_KEY, trigger: 'manual', by, level: scope.level, mark, subject: { id: code, label: code },
      where: done => (scope.level === 'code' ? `${code}, all colours` : `${code}, ${done[0].title}`),
    })
    report(`${r.written} of ${plan.writes} written${r.errors.length ? `, ${r.errors.length} errors` : ''}${r.productMaster.error ? `, product_master: ${r.productMaster.error}` : ''}`)
    return NextResponse.json({ ...plan, ...r })
  } catch (e) {
    report(`failed: ${e instanceof Error ? e.message : e}`)
    const status = e instanceof TaxonomyConfigError ? 503 : 500
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
  }
}
