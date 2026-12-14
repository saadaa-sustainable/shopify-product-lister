import { logChange } from '@/lib/change-log'
import { rankSwatchFamilies } from '@/lib/swatch-rank'
import { readSwatchCatalogue, readSwatchFamily, SwatchReadError, writeSwatchFamily } from '@/lib/swatch-shopify'
import { mirrorSwatchRows, swatchSheetRows } from '@/lib/swatch-sheet'
import {
  claimSwatchLease, liveSwatchWritesEnabled, outstandingSwatchRuns, readSwatchEvents, recordSwatchEvent, runSummary,
  saveSwatchRun, startSwatchRun, type SwatchEvent, type SwatchRun, type SwatchStage, type SwatchSummary,
} from '@/lib/swatch-timeline'

function report(stage: string, error: unknown) {
  console.error(`[swatch-order] ${stage} failed`, error instanceof Error ? error.name : 'service error')
}

function latestByFamily(events: SwatchEvent[]) {
  return new Map(events.map(event => [event.familyId, event]))
}

async function outcome(updates: NonNullable<SwatchEvent['updates']>, recovered = false): Promise<{ status: SwatchStage; reason: string }> {
  try {
    switch (await readSwatchFamily(updates)) {
      case 'after': return { status: 'verified', reason: 'Exact Shopify order verified by readback' }
      case 'before': return { status: 'failed', reason: recovered ? 'Interrupted before the Shopify update' : 'Shopify retained the original order' }
      default: return { status: 'conflict', reason: 'Order changed outside this plan. Review the current Shopify list.' }
    }
  } catch (error) {
    report('Shopify readback', error)
    return { status: 'uncertain', reason: 'Shopify readback unavailable. Verification is pending.' }
  }
}

async function reconcilePrevious(run: SwatchRun, events: SwatchEvent[]) {
  const summary = runSummary(run)
  const latest = latestByFamily(events)
  const pending = events.filter(event => event.status === 'planned' && event.updates?.length
    && ['planned', 'uncertain'].includes(latest.get(event.familyId)?.status ?? ''))
  if (!pending.length && run.finished_at) {
    if (summary.needsReconcile) await saveSwatchRun(run.id, { ...summary, needsReconcile: false })
    return false
  }
  for (const event of pending) {
    const result = await outcome(event.updates!, true)
    await recordSwatchEvent(run.id, event, result.status, result.reason)
    latest.set(event.familyId, { ...event, status: result.status })
  }
  if (pending.length || !run.finished_at) {
    summary.changed = [...latest.values()].filter(event => event.status === 'verified')
      .reduce((count, event) => count + event.pages, 0)
    summary.sheetStatus = 'pending'
    summary.needsReconcile = [...latest.values()].some(event => event.status === 'uncertain')
    const complete = summary.mode === 'live' && summary.planned > 0 && summary.changed === summary.planned
      && [...latest.values()].every(event => event.status === 'verified')
    await saveSwatchRun(run.id, summary, {
      status: complete ? 'ok' : 'partial',
      error: complete ? null : 'Interrupted run reconciled without repeating a Shopify write.',
    })
  }
  return Boolean(summary.needsReconcile)
}

async function mirrorPendingRuns() {
  const runs = (await outstandingSwatchRuns()).filter(run => run.finished_at && runSummary(run).sheetStatus !== 'synced')
  if (!runs.length) return
  const records = await readSwatchEvents(runs.map(run => run.id))
  try {
    await mirrorSwatchRows([...runs].reverse().flatMap(run => swatchSheetRows(run, records.get(run.id) ?? [])))
  } catch (error) {
    report('Checklist sync', error)
    for (const run of runs) await saveSwatchRun(run.id, { ...runSummary(run), sheetStatus: 'failed' })
    return
  }
  for (const run of runs) await saveSwatchRun(run.id, { ...runSummary(run), sheetStatus: 'synced' })
}

async function readSwatchPlan() {
  const { products, stock } = await readSwatchCatalogue()
  const families = rankSwatchFamilies(products, stock)
  if (!families.length) throw new Error('No published swatch families were read')
  return families
}

// Does not claim the cron lease, persist results, or change Shopify or the Checklist.
export async function checkSwatchOrder() {
  try {
    const families = await readSwatchPlan()
    return {
      status: 'checked' as const,
      families: families.length,
      planned: families.reduce((count, family) => count + family.updates.length, 0),
      skipped: families.filter(family => family.reason).length,
    }
  } catch (error) {
    return { status: 'failed' as const, stage: error instanceof SwatchReadError ? error.stage : 'ranking' }
  }
}

async function rankRun(runId: string, summary: SwatchSummary) {
  const families = await readSwatchPlan()
  summary.products = families.reduce((count, family) => count + family.pages, 0)
  summary.families = families.length
  summary.planned = families.reduce((count, family) => count + family.updates.length, 0)
  summary.stockReadAt = new Date().toISOString()
  await saveSwatchRun(runId, summary)
  let incomplete = 0
  for (const family of families) {
    if (family.reason) {
      incomplete++
      await recordSwatchEvent(runId, family, 'skipped', family.reason)
    } else if (family.updates.length) {
      const targets = { ...family, pages: family.updates.length }
      if (summary.mode === 'preview') {
        await recordSwatchEvent(runId, targets, 'preview', 'Proposed order from the stock snapshot')
        continue
      }
      await recordSwatchEvent(runId, targets, 'planned', 'Recorded before Shopify update')
      let result: { status: SwatchStage; reason: string }
      try {
        if (!liveSwatchWritesEnabled()) throw new Error('Live swatch mode is off')
        await writeSwatchFamily(targets.updates)
        result = { status: 'verified', reason: 'Exact Shopify order verified by readback' }
      } catch (error) {
        report('Family update', error)
        result = await outcome(targets.updates)
      }
      await recordSwatchEvent(runId, targets, result.status, result.reason)
      if (result.status === 'verified') summary.changed += targets.pages
      else incomplete++
      if (result.status === 'uncertain') summary.needsReconcile = true
    }
  }
  await saveSwatchRun(runId, summary, { status: incomplete ? 'partial' : 'ok',
    error: incomplete ? `${incomplete} colour lists need review` : null })
  if (summary.mode === 'live' && summary.changed > 0) {
    const codes = [...new Set(families.filter(family => family.updates.length).flatMap(family => family.label.match(/\bS[DMU][A-Z0-9]+\b/g) ?? []))]
    await logChange('Swatch order cron', 'system', 'Swatch order updated',
      `${summary.changed} product pages verified against sellable stock across ${summary.families} colour lists. ${codes.join(', ')}`,
      { runId, db: { before: `${summary.planned} planned product updates`, after: `${summary.changed} verified product updates` } },
    ).catch(error => report('Master Change Log', error))
  }
}

export async function runSwatchOrder(now = new Date()) {
  const lease = await claimSwatchLease(now)
  if (lease.status !== 'claimed') return { status: lease.status }
  try {
    // Repair incomplete history before evaluating a new stock snapshot. Recovery reads Shopify only.
    const previous = (await outstandingSwatchRuns()).filter(run => (run.status === 'running' || runSummary(run).needsReconcile)
      && new Date(run.started_at).getTime() <= now.getTime() - 7 * 60_000)
    const events = await readSwatchEvents(previous.map(run => run.id))
    let priorUnverified = false
    for (const run of previous) {
      if (await reconcilePrevious(run, events.get(run.id) ?? [])) priorUnverified = true
    }

    const run = await startSwatchRun(now, liveSwatchWritesEnabled() && !priorUnverified ? 'live' : 'preview')
    if (run) {
      try {
        await rankRun(run.id, run.summary)
      } catch (error) {
        report(error instanceof SwatchReadError ? error.stage : 'Ranking run', error)
        if (run.summary.mode === 'live') run.summary.needsReconcile = true
        await saveSwatchRun(run.id, run.summary, {
          status: 'failed', error: error instanceof SwatchReadError ? error.message
            : 'Run interrupted. Review the family timeline for recorded outcomes.',
        })
        await mirrorPendingRuns()
        return { status: 'failed', runId: run.id }
      }
    }
    await mirrorPendingRuns()
    return run ? { status: 'complete', runId: run.id, ...run.summary } : { status: 'already-recorded' }
  } finally {
    await lease.release().catch(error => report('Lease release', error))
  }
}
