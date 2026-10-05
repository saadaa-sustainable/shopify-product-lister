import { createHash } from 'crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** The Lister's own Supabase database (project "shopify-product-lister"), Phase 2: dual write.
 *  Every existing write (shop metafields, the Google Sheet) stays; these helpers record runs,
 *  change events and file snapshots IN ADDITION. Server-only: the service-role key bypasses RLS.
 *
 *  Kill switch: missing SUPABASE_PRODUCT_LISTER_URL / PRODUCT_LISTER_SERVICE_ROLE_KEY, or
 *  LISTER_DB_WRITE=0, turns every helper into a silent no-op. Helpers never throw into callers —
 *  a database hiccup must not fail a theme write or the nightly job. */

export type RunStatus = 'running' | 'ok' | 'partial' | 'failed' | 'refused'
export type RunTrigger = 'cron' | 'manual' | 'retry'

let cached: SupabaseClient | null = null

function db(): SupabaseClient | null {
  if (process.env.LISTER_DB_WRITE === '0') return null
  const url = process.env.SUPABASE_PRODUCT_LISTER_URL
  const key = process.env.PRODUCT_LISTER_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return cached ??= createClient(url, key, { auth: { persistSession: false } })
}

export function listerDbEnabled(): boolean {
  return db() !== null
}

function report(what: string, e: unknown) {
  console.error(`[lister-db] ${what} failed:`, e instanceof Error ? e.message : e)
}

/** Opens a job_runs row; returns its id, or null when disabled or the insert failed. */
export async function startRun(jobKey: string, opts: { trigger: RunTrigger; parentId?: string | null; actorId?: string | null }): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const { data, error } = await c.from('job_runs')
      .insert({ job_key: jobKey, trigger: opts.trigger, parent_run_id: opts.parentId ?? null, actor_id: opts.actorId ?? null })
      .select('id').single()
    if (error) throw error
    return (data as { id: string }).id
  } catch (e) { report(`startRun(${jobKey})`, e); return null }
}

export async function finishRun(id: string | null, opts: { status: Exclude<RunStatus, 'running'>; summary?: unknown; error?: string | null }): Promise<void> {
  const c = db()
  if (!c || !id) return
  try {
    const { error } = await c.from('job_runs').update({
      status: opts.status,
      finished_at: new Date().toISOString(),
      ...(opts.summary !== undefined ? { summary: opts.summary } : {}),
      error: opts.error ?? null,
    }).eq('id', id)
    if (error) throw error
  } catch (e) { report(`finishRun(${id})`, e) }
}

export interface ChangeInput {
  area: string
  action: string
  target: { kind: string; id: string; label?: string }
  summary?: string
  before?: unknown
  after?: unknown
  actor?: { id?: string | null; label: string }
  runId?: string | null
  themeId?: string | null
}

/** Appends a change_events row (kept forever); returns its id so a snapshot can point at it. */
export async function recordChange(ch: ChangeInput): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const { data, error } = await c.from('change_events').insert({
      area: ch.area,
      action: ch.action,
      target_kind: ch.target.kind,
      target_id: ch.target.id,
      target_label: ch.target.label ?? null,
      summary: ch.summary ?? `${ch.action} ${ch.target.kind} ${ch.target.label ?? ch.target.id}`,
      before: ch.before ?? null,
      after: ch.after ?? null,
      actor_id: ch.actor?.id ?? null,
      actor_label: ch.actor?.label ?? 'system',
      run_id: ch.runId ?? null,
      theme_id: ch.themeId ?? null,
    }).select('id').single()
    if (error) throw error
    return (data as { id: string }).id
  } catch (e) { report(`recordChange(${ch.area}/${ch.action})`, e); return null }
}

export function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Stores a file version. The body goes to the private "snapshots" bucket under its sha256, so an
 *  unchanged file is uploaded once no matter how often it is snapshotted; every call still adds a
 *  row, which is the version history. Returns the row id. */
export async function saveSnapshot(s: { key: string; content: string; themeId?: string | null; runId?: string | null; changeId?: string | null }): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const hash = sha256(s.content)
    const { data: existing, error: lookupErr } = await c.from('snapshots')
      .select('storage_path').eq('sha256', hash).limit(1).maybeSingle()
    if (lookupErr) throw lookupErr
    let path = (existing as { storage_path: string } | null)?.storage_path
    if (!path) {
      path = `sha256/${hash.slice(0, 2)}/${hash}`
      const { error: upErr } = await c.storage.from('snapshots')
        .upload(path, s.content, { contentType: 'text/plain; charset=utf-8', upsert: false })
      // a concurrent save of the same body already put it there: same bytes, so that is fine
      if (upErr && !/exists|duplicate/i.test(upErr.message)) throw upErr
    }
    const { data, error } = await c.from('snapshots').insert({
      key: s.key,
      sha256: hash,
      bytes: Buffer.byteLength(s.content, 'utf8'),
      storage_path: path,
      theme_id: s.themeId ?? null,
      run_id: s.runId ?? null,
      change_id: s.changeId ?? null,
    }).select('id').single()
    if (error) throw error
    return (data as { id: string }).id
  } catch (e) { report(`saveSnapshot(${s.key})`, e); return null }
}
