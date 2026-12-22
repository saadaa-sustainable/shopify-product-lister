import { randomUUID } from 'node:crypto'
import { requireListerDb, stableUuid, type RunStatus } from '@/lib/lister-db'
import type { Json } from '@/lib/lister-db.types'
import type { SwatchFamily } from '@/lib/swatch-rank'

export const SWATCH_JOB = 'swatch-order'
export const SWATCH_SCHEDULE = '45 18 * * *'
export const SWATCH_SHEET = 'Swatch Order Timeline'
export const SWATCH_SHEET_GID = 1705135623
export const SWATCH_EVENT_PREFIX = 'swatch-order:'

export type SwatchMode = 'preview' | 'live'
export type SwatchStage = 'planned' | 'preview' | 'verified' | 'skipped' | 'failed' | 'conflict' | 'uncertain'
export type SwatchSummary = {
  day: string
  mode: SwatchMode
  products: number
  families: number
  changed: number
  planned: number
  retryOf?: string
  stockReadAt?: string
  needsReconcile?: boolean
  sheetStatus: 'pending' | 'synced' | 'failed'
}
export type SwatchEvent = {
  id: string
  family: string
  familyId: string
  href?: string
  status: SwatchStage
  at: string
  pages: number
  before: string[]
  after: string[]
  reason?: string
  stock: SwatchFamily['stock']
  updates?: SwatchFamily['updates']
}
export type SwatchRun = {
  id: string
  status: RunStatus
  started_at: string
  finished_at: string | null
  error: string | null
  summary: Json
}

const RUN_FIELDS = 'id,status,started_at,finished_at,error,summary'
const LEASE_MS = 7 * 60_000 // Longer than the function's 300-second execution limit.
const HISTORY_DAYS = 7
const PAGE_SIZE = 500

export function istTimestamp(date: Date): string {
  return new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 19) + '+05:30'
}

export function liveSwatchWritesEnabled(): boolean {
  return process.env.VERCEL_ENV === 'production' && process.env.SWATCH_ORDER_LIVE === '1'
}

/** Compare-and-set lease around the complete run and Sheet projection. */
export async function claimSwatchLease(now: Date) {
  const db = requireListerDb()
  const registered = await db.from('jobs').upsert({
    key: SWATCH_JOB, title: 'Swatch order', schedule: SWATCH_SCHEDULE,
  }, { onConflict: 'key', ignoreDuplicates: true })
  if (registered.error) throw registered.error
  const { data: job, error } = await db.from('jobs').select('state,enabled').eq('key', SWATCH_JOB).single()
  if (error || !job) throw error ?? new Error('Swatch job registration is unavailable')
  if (!job.enabled) return { status: 'paused' } as const
  const state = job.state && typeof job.state === 'object' && !Array.isArray(job.state) ? job.state : {}
  if (typeof state.leaseEndsAt === 'string' && state.leaseEndsAt > now.toISOString()) return { status: 'busy' } as const
  const leaseToken = randomUUID()
  const nextState = { ...state, leaseToken, leaseEndsAt: new Date(now.getTime() + LEASE_MS).toISOString() }
  const claim = db.from('jobs').update({ state: nextState }).eq('key', SWATCH_JOB).eq('enabled', true)
  const { data: won, error: claimError } = await (job.state === null
    ? claim.is('state', null) : claim.eq('state', JSON.stringify(job.state))).select('key').maybeSingle()
  if (claimError) throw claimError
  if (!won) return { status: 'busy' } as const
  return {
    status: 'claimed',
    async release() {
      const { error: releaseError } = await db.from('jobs').update({ state: state as Json })
        .eq('key', SWATCH_JOB).eq('state->>leaseToken', leaseToken)
      if (releaseError) throw releaseError
    },
  } as const
}

/** Allow one retry after a live run failed before recording a stock plan or changing any family. */
export async function startSwatchRun(now: Date, mode: SwatchMode) {
  const day = istTimestamp(now).slice(0, 10)
  const id = stableUuid(`${SWATCH_JOB}:${day}`)
  const summary: SwatchSummary = { day, mode, products: 0, families: 0, changed: 0, planned: 0, sheetStatus: 'pending' }
  const db = requireListerDb()
  async function insert(runId: string, state: SwatchSummary) {
    const { error } = await db.from('job_runs').insert({
      id: runId, job_key: SWATCH_JOB, trigger: state.retryOf ? 'retry' : 'cron', status: 'running',
      parent_run_id: state.retryOf, started_at: now.toISOString(), summary: state,
    })
    if (error?.code === '23505') return null
    if (error) throw error
    return { id: runId, summary: state }
  }

  const first = await insert(id, summary)
  if (first || mode !== 'live') return first

  // The caller holds the job lease. Preserve the first run and give the retry its own stable ID.
  const { data: previous, error } = await db.from('job_runs').select(RUN_FIELDS)
    .eq('job_key', SWATCH_JOB).eq('id', id).maybeSingle()
  if (error) throw error
  if (!previous || previous.status !== 'failed' || !previous.finished_at) return null
  const prior = runSummary(previous)
  if (prior.day !== day || prior.mode !== 'live' || prior.stockReadAt ||
      prior.products !== 0 || prior.families !== 0 || prior.planned !== 0 || prior.changed !== 0) return null

  const { data: events, error: eventError } = await db.from('change_events').select('id').eq('run_id', id).limit(1)
  if (eventError) throw eventError
  if (!events || events.length) return null

  return insert(stableUuid(`${SWATCH_JOB}:${day}:retry`), { ...summary, retryOf: id })
}

export async function saveSwatchRun(id: string, summary: SwatchSummary, finish?: {
  status: Exclude<RunStatus, 'running'>; error?: string | null
}) {
  const patch = finish ? {
    summary, status: finish.status, error: finish.error ?? null, finished_at: new Date().toISOString(),
  } : { summary }
  const { data, error } = await requireListerDb().from('job_runs').update(patch)
    .eq('job_key', SWATCH_JOB).eq('id', id).select('id').single()
  if (error || !data) throw error ?? new Error('Swatch run could not be saved')
}

export async function recordSwatchEvent(runId: string, family: SwatchFamily | SwatchEvent, status: SwatchStage, reason?: string) {
  const newPlan = 'label' in family
  const familyId = newPlan ? family.id : family.familyId
  const label = newPlan ? family.label : family.family
  const sourceKey = `${SWATCH_EVENT_PREFIX}${runId}:${familyId}:${status}`
  const payload: SwatchEvent = {
    id: sourceKey, familyId, family: label, href: family.href, status, at: new Date().toISOString(), pages: family.pages,
    before: family.before, after: family.after, stock: family.stock, reason,
    ...(status === 'planned' ? { updates: family.updates } : {}),
  }
  const { error } = await requireListerDb().from('change_events').upsert({
    id: stableUuid(sourceKey), source_key: sourceKey, run_id: runId,
    area: 'colors', action: `Swatch order ${status}`, op: 'update', actor_label: 'Swatch order cron',
    target_kind: 'family', target_id: familyId, target_label: label, summary: reason ?? status,
    before: family.before, after: payload as unknown as Json,
  }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw error
}

export async function readSwatchRuns(before?: string): Promise<{ runs: SwatchRun[]; hasMore: boolean }> {
  const query = requireListerDb().from('job_runs').select(RUN_FIELDS).eq('job_key', SWATCH_JOB)
  const { data, error } = await (before ? query.lt('started_at', before) : query)
    .order('started_at', { ascending: false }).limit(HISTORY_DAYS + 1)
  if (error) throw error
  const rows = data ?? []
  return { runs: rows.slice(0, HISTORY_DAYS), hasMore: rows.length > HISTORY_DAYS }
}

export async function outstandingSwatchRuns(): Promise<SwatchRun[]> {
  const { data, error } = await requireListerDb().from('job_runs').select(RUN_FIELDS).eq('job_key', SWATCH_JOB)
    .or('status.eq.running,summary->>needsReconcile.eq.true,summary->>sheetStatus.neq.synced')
    .order('started_at', { ascending: true }).limit(8)
  if (error) throw error
  return data ?? []
}

export async function readSwatchEvents(runIds: string[]): Promise<Map<string, SwatchEvent[]>> {
  const events = new Map<string, SwatchEvent[]>()
  if (!runIds.length) return events
  const db = requireListerDb()
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await db.from('change_events').select('run_id,after,source_key')
      .in('run_id', runIds).like('source_key', `${SWATCH_EVENT_PREFIX}%`)
      .order('occurred_at').order('id').range(start, start + PAGE_SIZE - 1)
    if (error) throw error
    for (const row of data ?? []) {
      if (!row.run_id || !row.after || typeof row.after !== 'object' || Array.isArray(row.after)) continue
      const payload = row.after as unknown as SwatchEvent
      if (payload.id !== row.source_key || !Array.isArray(payload.before) || !Array.isArray(payload.after)) continue
      const runEvents = events.get(row.run_id) ?? []
      runEvents.push(payload)
      events.set(row.run_id, runEvents)
    }
    if ((data?.length ?? 0) < PAGE_SIZE) return events
  }
}

export function runSummary(run: SwatchRun): SwatchSummary {
  return run.summary as unknown as SwatchSummary
}

export async function swatchTimeline(before?: string) {
  const { runs, hasMore } = await readSwatchRuns(before)
  const events = await readSwatchEvents(runs.map(run => run.id))
  return { hasMore, runs: runs.map(run => ({
    ...runSummary(run), id: run.id, status: run.status, startedAt: run.started_at,
    finishedAt: run.finished_at ?? undefined, error: run.error ?? undefined,
    events: (events.get(run.id) ?? []).map(({ updates: _updates, ...event }) => event),
  })) }
}
