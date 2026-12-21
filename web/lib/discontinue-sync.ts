import { logChange } from '@/lib/change-log'
import type { ShopifyClient } from '@/lib/shopify-client'
import { finishRun, startRun, type RunTrigger } from '@/lib/lister-db'
import { mirrorProductTags } from '@/lib/product-master-data'
import {
  DISCONTINUED_TAG, applyDiscontinue, discontinueByCode, discontinueStatus, planLines, productTags, stepTimer,
  type CodeState, type DiscontinuePlan, type PlanProduct,
} from '@/lib/discontinue'
import { resolveDiscontinue, type Resolved, type SheetReport } from '@/lib/discontinue-data'

/**
 * The one place the `discontinued` tag is written. The Hub's buttons and the nightly sheet sync
 * both end here, so a run is logged, read back and copied to product_master the same way whoever
 * started it.
 */

export interface WriteResult {
  /** Products Shopify now holds in the wanted state (read back by id, not what was sent). */
  written: number
  tagged: number
  untagged: number
  errors: string[]
  states: Record<string, CodeState>
  productMaster: { products: number; error: string | null }
}

export interface WriteOptions {
  jobKey: string
  trigger: RunTrigger
  by: { name: string; role: string }
  level: 'code' | 'colour' | 'sheet'
  /** What the change log calls the place: "SDCP, all colours". */
  where: (done: PlanProduct[], codes: string[]) => string
  subject: { id: string; label: string }
  mark: (step: string, ms: number) => void
}

/** Applies `plan` (and `revert`, when the sheet sync has one), then reads back, mirrors and logs. */
export async function writeDiscontinue(client: ShopifyClient, { families, plan, revert }: Pick<Resolved, 'families' | 'plan' | 'revert'>, o: WriteOptions): Promise<WriteResult> {
  const timed = stepTimer(o.mark)
  const plans = [plan, ...(revert ? [revert] : [])].filter(p => p.writes > 0)
  const planned = plans.reduce((n, p) => n + p.writes, 0)
  if (!planned) return { written: 0, tagged: 0, untagged: 0, errors: [], states: {}, productMaster: { products: 0, error: null } }

  // The run log never blocks a write: a stalled or failed start just leaves this run unlogged there.
  const runId = await timed('The run log', 10_000, startRun(o.jobKey, { trigger: o.trigger })).catch(() => null)
  const errors: string[] = []
  try {
    for (const p of plans) errors.push(...await timed(`Shopify (${p.action === 'discontinue' ? 'adding' : 'removing'} tags)`, 130_000, applyDiscontinue(client, p)))
  } catch (e) {
    await finishRun(runId, { status: 'failed', error: e instanceof Error ? e.message : String(e) })
    throw e
  }

  // Read the tags back by id: the count reported and logged is what Shopify now holds, not what was sent.
  const tagsNow = await timed('Shopify (reading tags back)', 30_000, productTags(client, [...families, ...plans.flatMap(p => p.products)].map(p => p.id)))
  const after = new Set([...tagsNow].filter(([, t]) => discontinueStatus(t) === 'discontinued').map(([id]) => id))
  const doneOf = (p: DiscontinuePlan) => p.products.filter(x => x.write && after.has(x.id) === (p.action === 'discontinue'))
  const done = plans.map(p => ({ plan: p, done: doneOf(p) }))
  const all = done.flatMap(d => d.done)
  const count = (action: DiscontinuePlan['action']) => done.filter(d => d.plan.action === action).reduce((n, d) => n + d.done.length, 0)
  // product_master.discontinue_status (DAM database) follows at once, not at the next sync.
  const doneIds = new Set(all.map(p => p.id))
  const productMaster = await timed('product_master', 30_000, mirrorProductTags(new Map([...tagsNow].filter(([id]) => doneIds.has(id)))))
    .catch(e => ({ products: 0, error: e instanceof Error ? e.message : String(e) }))
  await finishRun(runId, {
    status: errors.length ? 'failed' : 'ok',
    summary: {
      action: plans.length === 1 ? plans[0].action : 'sync', level: o.level, tag: DISCONTINUED_TAG, codes: [...new Set(all.map(p => p.code))],
      planned, written: all.length, tagged: count('discontinue'), untagged: count('revert'), errors, productMaster,
    },
    error: errors.length ? errors.slice(0, 5).join('; ') : null,
  })

  for (const { plan: p, done: list } of done) {
    if (!list.length) continue
    const add = p.action === 'discontinue'
    const n = `${list.length} product${list.length === 1 ? '' : 's'}`
    const titles = list.map(x => x.title).join(', ')
    void logChange(
      o.by.name, o.by.role,
      add ? 'Product discontinued' : 'Product discontinue reverted',
      `${o.where(list, [...new Set(list.map(x => x.code))])}: tag "${DISCONTINUED_TAG}" ${add ? 'added to' : 'removed from'} ${n}` + (errors.length ? ` (${errors.length} failed)` : ''),
      {
        entryType: 'Change',
        history: {
          area: 'product_master', subjectId: o.subject.id, subject: o.subject.label,
          changes: planLines({ ...p, products: list }).map(line => `${add ? 'Discontinued' : 'Brought back'} — ${line}`),
        },
        db: add
          ? { before: `No "${DISCONTINUED_TAG}" tag: ${titles}`, after: `Tag "${DISCONTINUED_TAG}" on ${n}: ${titles}` }
          : { before: `Tag "${DISCONTINUED_TAG}" on ${n}: ${titles}`, after: `No "${DISCONTINUED_TAG}" tag: ${titles}` },
        runId,
      },
    )
  }
  return { written: all.length, tagged: count('discontinue'), untagged: count('revert'), errors, states: discontinueByCode(families, after), productMaster }
}

export interface SheetSyncOutcome extends SheetReport {
  tag: string
  /** Approved lines' products that do not carry the tag yet. */
  toTag: { id: string; code: string; title: string; status: string | null }[]
  /** How many products this run would change: toTag + untag. */
  writes: number
  /** written = Shopify was changed; the rest wrote nothing. */
  outcome: 'written' | 'dry-run' | 'stopped' | 'changed' | 'nothing-to-do'
  result?: WriteResult
}

/**
 * Makes Shopify's tag match the approved lines of the Production Sheet, both ways.
 * Writes only when `write` is true, no safety stop applies and (when the caller showed a list
 * first) the list is still the one that was shown.
 */
export async function syncDiscontinueSheet(
  client: ShopifyClient,
  o: Pick<WriteOptions, 'jobKey' | 'trigger' | 'by' | 'mark'> & { write: boolean; expect?: number },
): Promise<SheetSyncOutcome> {
  const resolved = await resolveDiscontinue(client, 'discontinue', { level: 'sheet' }, o.mark)
  const sheet = resolved.sheet!
  const writes = resolved.plan.writes + (resolved.revert?.writes ?? 0)
  const base = {
    ...sheet, tag: DISCONTINUED_TAG, writes,
    toTag: resolved.plan.products.filter(p => p.write).map(p => ({ id: p.id, code: p.code, title: p.title, status: p.status })),
  }
  if (sheet.stop) return { ...base, outcome: 'stopped' }
  if (!o.write) return { ...base, outcome: 'dry-run' }
  if (o.expect !== undefined && o.expect !== writes) return { ...base, outcome: 'changed' }
  if (!writes) return { ...base, outcome: 'nothing-to-do' }
  const result = await writeDiscontinue(client, resolved, {
    ...o, level: 'sheet', subject: { id: 'production-sheet', label: 'Production Sheet list' },
    where: (_done, codes) => `Production Sheet list (${codes.join(', ')})`,
  })
  return { ...base, outcome: 'written', result }
}
