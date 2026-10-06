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

/** `summary.nextOffset` of a job's latest finished run (0 when none / disabled) — lets a job that
 *  cannot cover everything in one run continue where the last one stopped. */
export async function lastNextOffset(jobKey: string): Promise<number> {
  const c = db()
  if (!c) return 0
  try {
    const { data, error } = await c.from('job_runs').select('summary')
      .eq('job_key', jobKey).not('finished_at', 'is', null)
      .order('started_at', { ascending: false }).limit(1).maybeSingle()
    if (error) throw error
    const n = Number((data as { summary?: { nextOffset?: unknown } } | null)?.summary?.nextOffset)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  } catch (e) { report(`lastNextOffset(${jobKey})`, e); return 0 }
}

export interface ChangeInput {
  area: string
  action: string
  target: { kind: string; id: string; label?: string }
  summary?: string
  before?: unknown
  after?: unknown
  /** No id: resolved from members by label (name or email), so actor_id fills for signed-in members. */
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
      actor_id: ch.actor?.id ?? await memberId(ch.actor?.label),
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

// ── Phase 3: members, mirrored runs, and the action → area/target mapping ─────────────────────

let memberCache: { at: number; rows: { id: string; email: string; name: string }[] } | null = null

/** members.id for a name or email (case-insensitive), cached 5 min; null when unknown or disabled. */
async function memberId(label: string | null | undefined): Promise<string | null> {
  const c = db()
  const l = label?.trim().toLowerCase()
  if (!c || !l) return null
  try {
    if (!memberCache || Date.now() - memberCache.at > 300_000) {
      const { data, error } = await c.from('members').select('id,email,name')
      if (error) throw error
      memberCache = { at: Date.now(), rows: (data ?? []) as { id: string; email: string; name: string }[] }
    }
    return memberCache.rows.find(m => m.email.toLowerCase() === l || m.name.trim().toLowerCase() === l)?.id ?? null
  } catch (e) { report('memberId', e); return null }
}

export interface MemberPatch {
  name?: string
  role?: 'admin' | 'uploader' | 'graphic'
  status?: 'active' | 'deactivated'
  notes?: string | null
  picture_url?: string | null
  last_login_at?: string
  invited_by_email?: string
}

/** Mirrors a User Panel change into members. `create` upserts the whole row (needs name + role);
 *  otherwise only the given fields are updated. Never takes a password. */
export async function syncMember(email: string, patch: MemberPatch, create = false): Promise<void> {
  const c = db()
  if (!c) return
  try {
    const { invited_by_email, ...fields } = patch
    const row: Record<string, unknown> = { ...fields }
    if (invited_by_email) row.invited_by = await memberId(invited_by_email)
    const key = email.trim().toLowerCase()
    const { error } = create
      ? await c.from('members').upsert({ email: key, ...row }, { onConflict: 'email' })
      : await c.from('members').update(row).eq('email', key)
    if (error) throw error
    memberCache = null
  } catch (e) { report(`syncMember(${email})`, e) }
}

/** Fixed namespace: the backfill derived job_runs ids the same way, so a live update of an old run
 *  (undo, re-save) lands on the backfilled row instead of a duplicate. */
const RUN_NS = '6f5dc179-d09d-4330-93ba-254f3f8a1599'

/** RFC 4122 v5 uuid of `name` under RUN_NS (identical to Python's uuid.uuid5). */
export function stableUuid(name: string): string {
  const ns = Buffer.from(RUN_NS.replace(/-/g, ''), 'hex')
  const h = createHash('sha1').update(Buffer.concat([ns, Buffer.from(name, 'utf8')])).digest()
  h[6] = (h[6] & 0x0f) | 0x50
  h[8] = (h[8] & 0x3f) | 0x80
  const x = h.subarray(0, 16).toString('hex')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
}

/** Upserts the job_runs row for a run the app keeps under its own id (upload, colour launch). */
export async function upsertRun(jobKey: string, sourceId: string, r: {
  status: Exclude<RunStatus, 'running'>; startedAt: string; finishedAt?: string; summary?: unknown; error?: string | null; actor?: string
}): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const id = stableUuid(`${jobKey}:${sourceId}`)
    const { error } = await c.from('job_runs').upsert({
      id, job_key: jobKey, trigger: 'manual', status: r.status, started_at: r.startedAt, finished_at: r.finishedAt ?? r.startedAt,
      summary: r.summary ?? {}, error: r.error ?? null, actor_id: await memberId(r.actor),
    }, { onConflict: 'id' })
    if (error) throw error
    return id
  } catch (e) { report(`upsertRun(${jobKey})`, e); return null }
}

export async function upsertUploadRows(runId: string | null, rows: { row: number; status: string; error?: string | null; raw: unknown }[]): Promise<void> {
  const c = db()
  if (!c || !runId || !rows.length) return
  try {
    const seen = new Set<number>()
    const { error } = await c.from('upload_rows').upsert(
      rows.filter(r => !seen.has(r.row) && seen.add(r.row)).map(r => ({ run_id: runId, row_no: r.row, status: r.status, error: r.error ?? null, raw: r.raw })),
      { onConflict: 'run_id,row_no' })
    if (error) throw error
  } catch (e) { report(`upsertUploadRows(${runId})`, e) }
}

export const runStatus = (ok: number, failed: number): Exclude<RunStatus, 'running'> =>
  ok === 0 && failed > 0 ? 'failed' : failed > 0 ? 'partial' : 'ok'

/** change_log action text → change_events.area. Same table the backfill used for the sheet rows. */
const AREAS: [RegExp, string][] = [
  [/size chart/, 'size_charts'], [/^image /, 'images'], [/collection|metaobject/, 'collections'], [/product (created|upload)|upload/, 'upload'],
  [/duplicat/, 'duplicate'], [/nav/, 'home_nav'], [/pre-launch|countdown/, 'prelaunch'], [/pdp categor/, 'pdp_categories'],
  [/colou?r family/, 'colors'], [/new colou?r launch|colou?r launch/, 'color_launch'], [/member|role|password|signed in/, 'users'],
  [/sub-page/, 'subpages'], [/bundle/, 'bundles'], [/customer/, 'customer_tags'],
  [/most loved|discover/, 'theme'],
]
export function changeArea(action: string): string {
  const a = action.toLowerCase()
  return AREAS.find(([re]) => re.test(a))?.[1] ?? 'lister'
}

const KINDS: Record<string, string> = {
  images: 'product', collections: 'collection', upload: 'product', duplicate: 'product', home_nav: 'menu', prelaunch: 'tag',
  pdp_categories: 'pdp_category', colors: 'family', color_launch: 'family', users: 'member', size_charts: 'size_chart',
  subpages: 'theme', bundles: 'bundle', customer_tags: 'customer', product_master: 'product',
}

/** Best target for a change_log row, read from its action + details text. */
export function changeTarget(action: string, details: string, area = changeArea(action)): { kind: string; id: string; label?: string } {
  const m = (re: RegExp) => re.exec(details)
  const chart = /^Size chart (\d+)/.exec(action)?.[1]
  const pid = m(/from product (\d+)|— id (\d+)/)
  const added = m(/added to "([^"]+)"/)?.[1]
  const gid = m(/gid:\/\/shopify\/\w+\/\d+/)?.[0]
  const email = m(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0]
  const tag = m(/tag "([^"]+)"/)?.[1]
  const quoted = m(/"([^"]+)"/)?.[1]
  const code = /^([A-Z][A-Z0-9]{2,}):/.exec(details)?.[1]
  const id = chart ?? (pid ? `gid://shopify/Product/${pid[1] ?? pid[2]}` : undefined) ?? added ?? gid ?? email ?? tag ?? quoted ?? code ?? action
  const label = added ?? tag ?? quoted
  return { kind: id.startsWith('gid://shopify/MediaImage/') ? 'file' : KINDS[area] ?? 'item', id, ...(label ? { label } : {}) }
}

// ── Reads for the Nightly jobs page (/nightly) and the Home "Tonight" panel ──────────────────
// Each returns null when the database is off or the read failed, so a page can tell "no data
// source" from "no runs yet" ([]); like the writes above, they never throw.

export interface JobRunRow {
  id: string
  job_key: string
  trigger: RunTrigger
  status: RunStatus
  started_at: string
  finished_at: string | null
  error: string | null
  parent_run_id: string | null
  summary?: unknown
}

const RUN_COLS = 'id,job_key,trigger,status,started_at,finished_at,error,parent_run_id'

async function read<T>(what: string, q: (c: SupabaseClient) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
  const c = db()
  if (!c) return null
  try {
    const { data, error } = await q(c)
    if (error) throw error
    return data as T
  } catch (e) { report(what, e); return null }
}

/** jobs rows whose key starts with "nightly." — a task added there shows up by itself. */
export const listNightlyJobs = () => read<{ key: string; title: string | null }[]>('listNightlyJobs', c =>
  c.from('jobs').select('key,title').like('key', 'nightly.%'))

/** The latest umbrella runs (job_key 'nightly'), newest first. */
export const listNightlyRuns = (limit = 10) => read<JobRunRow[]>('listNightlyRuns', c =>
  c.from('job_runs').select(`${RUN_COLS},summary`).eq('job_key', 'nightly').order('started_at', { ascending: false }).limit(limit))

/** Task runs under the given umbrella runs, without their (large) summaries. */
export async function childRuns(parentIds: string[]): Promise<JobRunRow[] | null> {
  if (!parentIds.length) return []
  return read<JobRunRow[]>('childRuns', c => c.from('job_runs').select(RUN_COLS).in('parent_run_id', parentIds))
}

/** Each task's latest run, with its summary. One small query per key. */
export async function latestTaskRuns(keys: string[]): Promise<JobRunRow[] | null> {
  if (!db()) return null
  const rows = await Promise.all(keys.map(k => read<JobRunRow | null>(`latestTaskRuns(${k})`, c =>
    c.from('job_runs').select(`${RUN_COLS},summary`).eq('job_key', k).order('started_at', { ascending: false }).limit(1).maybeSingle())))
  return rows.filter((r): r is JobRunRow => !!r)
}

/** What a run wrote, counted by time window: task routes record changes without a run id, so
 *  change_events in [from, to] are the run's; theme files = distinct theme writes; snapshots =
 *  rows linked to those writes. Edits people make inside the same minutes are counted too. */
export async function runWindowCounts(from: string, to: string): Promise<{ changes: number; themeFiles: number; snapshots: number } | null> {
  const c = db()
  if (!c) return null
  try {
    const [all, writes] = await Promise.all([
      c.from('change_events').select('id', { count: 'exact', head: true }).gte('occurred_at', from).lte('occurred_at', to),
      c.from('change_events').select('id,target_id').eq('area', 'theme').eq('action', 'write').gte('occurred_at', from).lte('occurred_at', to),
    ])
    if (all.error) throw all.error
    if (writes.error) throw writes.error
    const rows = (writes.data ?? []) as { id: string; target_id: string }[]
    let snapshots = 0
    if (rows.length) {
      const s = await c.from('snapshots').select('id', { count: 'exact', head: true }).in('change_id', rows.map(r => r.id))
      if (s.error) throw s.error
      snapshots = s.count ?? 0
    }
    return { changes: all.count ?? 0, themeFiles: new Set(rows.map(r => r.target_id)).size, snapshots }
  } catch (e) { report('runWindowCounts', e); return null }
}
