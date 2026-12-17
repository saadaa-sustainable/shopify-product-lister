import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { clientFromEnv } from '@/lib/shopify-client'
import { finishRun, startRun } from '@/lib/lister-db'
import { TaxonomyConfigError } from '@/lib/product-taxonomy'
import { DISCONTINUED_TAG, applyDiscontinue, canDiscontinue, discontinueByCode, planLines, productTags, within, type DiscontinueAction, type DiscontinueScope } from '@/lib/discontinue'
import { resolveDiscontinue } from '@/lib/discontinue-data'
import { mirrorProductTags } from '@/lib/product-master-data'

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
 *   { action: 'discontinue', level: 'sheet' }     the approved lines of the Production Sheet's DISCONTINUE tab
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
    if (action !== 'discontinue') return NextResponse.json({ error: 'The sheet list can only be applied, not reverted in bulk' }, { status: 400 })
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
  const timed = async <T>(step: string, ms: number, work: Promise<T>): Promise<T> => {
    const t = Date.now()
    try { return await within(step, ms, work) } finally { mark(step, Date.now() - t) }
  }
  const report = (outcome: string) => console.info(`[discontinue] ${action} ${scope.level}${'code' in scope ? ` ${scope.code}` : ''}${dryRun ? ' (preview)' : ''} by ${user.email}: ${outcome} · ${steps.join(' · ')}`)

  try {
    const client = clientFromEnv()
    const { families, plan, sheet } = await resolveDiscontinue(client, action, scope, mark)
    if (scope.level !== 'sheet' && plan.products.length === 0) {
      return NextResponse.json({ error: scope.level === 'code' ? `No Shopify products found for ${scope.code}` : `That colour is not part of ${scope.code}` }, { status: 404 })
    }
    if (dryRun) { report(`${plan.writes} to write`); return NextResponse.json({ dryRun: true, ...plan, ...(sheet ?? {}) }) }

    if (typeof body.expect === 'number' && body.expect !== plan.writes) {
      return NextResponse.json({ error: 'Shopify changed since this list was shown. Review it again.', ...plan }, { status: 409 })
    }
    if (plan.writes === 0) return NextResponse.json({ ...plan, written: 0, errors: [], states: {} })

    // The run log never blocks a write: a stalled or failed start just leaves this run unlogged there.
    const runId = await timed('The run log', 10_000, startRun(JOB_KEY, { trigger: 'manual' })).catch(() => null)
    let errors: string[]
    try {
      errors = await timed('Shopify (writing tags)', 200_000, applyDiscontinue(client, plan))
    } catch (e) {
      await finishRun(runId, { status: 'failed', error: e instanceof Error ? e.message : String(e) })
      throw e
    }

    // Read the tags back by id: the count reported and logged is what Shopify now holds, not what was sent.
    const tagsNow = await timed('Shopify (reading tags back)', 30_000, productTags(client, families.map(p => p.id)))
    const after = new Set([...tagsNow].filter(([, t]) => t.some(x => x.trim().toLowerCase() === DISCONTINUED_TAG)).map(([id]) => id))
    const done = plan.products.filter(p => p.write && after.has(p.id) === (action === 'discontinue'))
    const states = discontinueByCode(families, after)
    const codes = [...new Set(done.map(p => p.code))]
    // product_master.discontinue_status (DAM database) follows at once, not at the next sync.
    const doneIds = new Set(done.map(p => p.id))
    const mirror = await timed('product_master', 30_000, mirrorProductTags(new Map([...tagsNow].filter(([id]) => doneIds.has(id)))))
      .catch(e => ({ products: 0, error: e instanceof Error ? e.message : String(e) }))
    await finishRun(runId, {
      status: errors.length ? 'failed' : 'ok',
      summary: { action, level: scope.level, tag: DISCONTINUED_TAG, codes, planned: plan.writes, written: done.length, errors, productMaster: mirror },
      error: errors.length ? errors.slice(0, 5).join('; ') : null,
    })

    if (done.length) {
      const verb = action === 'discontinue' ? 'added to' : 'removed from'
      const n = `${done.length} product${done.length === 1 ? '' : 's'}`
      const where = scope.level === 'sheet' ? `Production Sheet list (${codes.join(', ')})`
        : scope.level === 'code' ? `${scope.code}, all colours`
        : `${scope.code}, ${done[0].title}`
      const titles = done.map(p => p.title).join(', ')
      void logChange(
        user.name, user.role,
        action === 'discontinue' ? 'Product discontinued' : 'Product discontinue reverted',
        `${where}: tag "${DISCONTINUED_TAG}" ${verb} ${n}` + (errors.length ? ` (${errors.length} failed)` : ''),
        {
          entryType: 'Change',
          history: {
            area: 'product_master',
            subjectId: scope.level === 'sheet' ? 'production-sheet' : scope.code,
            subject: scope.level === 'sheet' ? 'Production Sheet list' : scope.code,
            changes: planLines({ ...plan, products: done }).map(line => `${action === 'discontinue' ? 'Discontinued' : 'Brought back'} — ${line}`),
          },
          db: action === 'discontinue'
            ? { before: `No "${DISCONTINUED_TAG}" tag: ${titles}`, after: `Tag "${DISCONTINUED_TAG}" on ${n}: ${titles}` }
            : { before: `Tag "${DISCONTINUED_TAG}" on ${n}: ${titles}`, after: `No "${DISCONTINUED_TAG}" tag: ${titles}` },
          runId,
        },
      )
    }
    report(`${done.length} of ${plan.writes} written${errors.length ? `, ${errors.length} errors` : ''}${mirror.error ? `, product_master: ${mirror.error}` : ''}`)
    return NextResponse.json({ ...plan, written: done.length, errors, states, productMaster: mirror })
  } catch (e) {
    report(`failed: ${e instanceof Error ? e.message : e}`)
    const status = e instanceof TaxonomyConfigError ? 503 : 500
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
  }
}
