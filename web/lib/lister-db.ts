import { createHash } from 'crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from '@/lib/lister-db.types'

/** The Lister's own Supabase database (project "shopify-product-lister"), Phase 2: dual write.
 *  Every existing write (shop metafields, the Google Sheet) stays; these helpers record runs,
 *  change events and file snapshots IN ADDITION. Server-only: the service-role key bypasses RLS.
 *
 *  Kill switch: missing SUPABASE_PRODUCT_LISTER_URL / PRODUCT_LISTER_SERVICE_ROLE_KEY, or
 *  LISTER_DB_WRITE=0, turns every helper into a silent no-op. Helpers never throw into callers —
 *  a database hiccup must not fail a theme write or the nightly job. */

export type RunStatus = Database['public']['Enums']['run_status']
export type RunTrigger = Database['public']['Enums']['run_trigger']
type Db = SupabaseClient<Database>

let cached: Db | null = null

function db(): Db | null {
  if (process.env.LISTER_DB_WRITE === '0') return null
  const url = process.env.SUPABASE_PRODUCT_LISTER_URL
  const key = process.env.PRODUCT_LISTER_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return cached ??= createClient<Database>(url, key, { auth: { persistSession: false } })
}

export function listerDbEnabled(): boolean {
  return db() !== null
}

/** Jobs that must persist an audit record before an external write use a strict client. */
export function requireListerDb(): Db {
  const client = db()
  if (!client) throw new Error('Lister audit storage is unavailable')
  return client
}

function report(what: string, e: unknown) {
  console.error(`[lister-db] ${what} failed:`, e instanceof Error ? e.message : e)
}

/** Opens a job_runs row; returns its id, or null when disabled or the insert failed.
 *  Registers the job key first (job_runs.job_key → jobs.key), so a new task never needs a seed
 *  migration: without the jobs row its runs were silently rejected. */
export async function startRun(jobKey: string, opts: { trigger: RunTrigger; parentId?: string | null; actorId?: string | null }): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const reg = await c.from('jobs').upsert({ key: jobKey, title: jobKey }, { onConflict: 'key', ignoreDuplicates: true })
    if (reg.error) report(`startRun(${jobKey}) register job`, reg.error)
    const { data, error } = await c.from('job_runs')
      .insert({ job_key: jobKey, trigger: opts.trigger, parent_run_id: opts.parentId ?? null, actor_id: opts.actorId ?? null })
      .select('id').single()
    if (error) throw error
    return data.id
  } catch (e) { report(`startRun(${jobKey})`, e); return null }
}

/** jobs.enabled for a key — the switch that turns a nightly task off without a deploy. Unknown key,
 *  DB off or a failed read → true (a task is never skipped by accident). */
export async function jobEnabled(jobKey: string): Promise<boolean> {
  const c = db()
  if (!c) return true
  try {
    const { data, error } = await c.from('jobs').select('enabled').eq('key', jobKey).maybeSingle()
    if (error) throw error
    return data?.enabled ?? true
  } catch (e) { report(`jobEnabled(${jobKey})`, e); return true }
}

/** Marks runs left 'running' for more than 15 min as failed (rpc close_stale_runs); returns how many,
 *  or null when disabled or the call failed. Called at the start of each nightly. */
export async function closeStaleRuns(): Promise<number | null> {
  const c = db()
  if (!c) return null
  try {
    const { data, error } = await c.rpc('close_stale_runs')
    if (error) throw error
    return data
  } catch (e) { report('closeStaleRuns', e); return null }
}

export async function finishRun(id: string | null, opts: { status: Exclude<RunStatus, 'running'>; summary?: unknown; error?: string | null }): Promise<void> {
  const c = db()
  if (!c || !id) return
  try {
    const { error } = await c.from('job_runs').update({
      status: opts.status,
      finished_at: new Date().toISOString(),
      ...(opts.summary !== undefined ? { summary: opts.summary as Json } : {}),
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
    const n = Number((data?.summary as { nextOffset?: unknown } | null)?.nextOffset)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  } catch (e) { report(`lastNextOffset(${jobKey})`, e); return 0 }
}

export interface ChangeInput {
  area: string
  action: string
  /** Normalised operation (create, update, delete, …); derived from `action` by changeOp() when omitted. */
  op?: string
  target: { kind: string; id: string; label?: string }
  summary?: string
  before?: unknown
  after?: unknown
  /** No id: resolved from members by label (name or email), so actor_id fills for signed-in members. */
  actor?: { id?: string | null; label: string }
  runId?: string | null
  themeId?: string | null
  /** Optional unique idempotency key; when set, duplicate inserts on the same source_key are ignored. */
  sourceKey?: string | null
  /** Optional event timestamp (ISO string); defaults to now() in Postgres when omitted. */
  occurredAt?: string | null
}

/** Appends a change_events row (kept forever); returns its id so a snapshot can point at it. */
export async function recordChange(ch: ChangeInput): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const row: Database['public']['Tables']['change_events']['Insert'] = {
      area: ch.area,
      action: ch.action,
      op: ch.op ?? changeOp(ch.action, ch.area),
      target_kind: ch.target.kind,
      target_id: ch.target.id,
      target_label: ch.target.label ?? null,
      summary: ch.summary ?? `${ch.action} ${ch.target.kind} ${ch.target.label ?? ch.target.id}`,
      before: (ch.before ?? null) as Json,
      after: (ch.after ?? null) as Json,
      actor_id: ch.actor?.id ?? await memberId(ch.actor?.label),
      actor_label: ch.actor?.label ?? 'system',
      run_id: ch.runId ?? null,
      theme_id: ch.themeId ?? null,
      ...(ch.sourceKey ? { source_key: ch.sourceKey } : {}),
      ...(ch.occurredAt ? { occurred_at: ch.occurredAt } : {}),
    }
    if (ch.sourceKey) {
      const { data, error } = await c.from('change_events')
        .upsert(row, { onConflict: 'source_key', ignoreDuplicates: true })
        .select('id').maybeSingle()
      if (error) throw error
      return data?.id ?? null
    }
    const { data, error } = await c.from('change_events').insert(row).select('id').single()
    if (error) throw error
    return data.id
  } catch (e) { report(`recordChange(${ch.area}/${ch.action})`, e); return null }
}

export function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Stores a file version. The body goes to the private "snapshots" bucket under its sha256, so an
 *  unchanged file is uploaded once no matter how often it is snapshotted. A row is added per new
 *  version; when the body equals the newest row for that key nothing is added and that row's id is
 *  returned (writeThemeFile saves the replaced body, which is usually the last write's body). */
export async function saveSnapshot(s: { key: string; content: string; themeId?: string | null; runId?: string | null; changeId?: string | null }): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const hash = sha256(s.content)
    const { data: latest, error: latestErr } = await c.from('snapshots')
      .select('id,sha256').eq('key', s.key).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (latestErr) throw latestErr
    if (latest?.sha256 === hash) return latest.id
    const { data: existing, error: lookupErr } = await c.from('snapshots')
      .select('storage_path').eq('sha256', hash).limit(1).maybeSingle()
    if (lookupErr) throw lookupErr
    let path = existing?.storage_path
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
    return data.id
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
      memberCache = { at: Date.now(), rows: data ?? [] }
    }
    return memberCache.rows.find(m => m.email.toLowerCase() === l || m.name.trim().toLowerCase() === l)?.id ?? null
  } catch (e) { report('memberId', e); return null }
}

export interface MemberPatch {
  name?: string
  role?: Database['public']['Enums']['member_role']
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
    const row: Database['public']['Tables']['members']['Update'] = { ...fields }
    if (invited_by_email) row.invited_by = await memberId(invited_by_email)
    const key = email.trim().toLowerCase()
    const { error } = create
      // create callers always pass name + role (the Insert type requires them)
      ? await c.from('members').upsert({ email: key, ...row } as Database['public']['Tables']['members']['Insert'], { onConflict: 'email' })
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
      summary: (r.summary ?? {}) as Json, error: r.error ?? null, actor_id: await memberId(r.actor),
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
      rows.filter(r => !seen.has(r.row) && seen.add(r.row)).map(r => ({ run_id: runId, row_no: r.row, status: r.status, error: r.error ?? null, raw: r.raw as Json })),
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
  [/gift card program/, 'giftcards'],
  [/most loved|discover/, 'theme'],
]
export function changeArea(action: string): string {
  const a = action.toLowerCase()
  return AREAS.find(([re]) => re.test(a))?.[1] ?? 'lister'
}

/** action text → change_events.op. Mirrors the backfill CASE in
 *  supabase/migrations/20261007120000_lister_db_phase1.sql (Postgres `~*` = case-insensitive regex);
 *  keep the two in step. Website rows carry the sheet status in `action`, hence the area branch. */
const OPS: [RegExp, string][] = [
  [/(delet|remov)/i, 'delete'], [/unpublish/i, 'unpublish'], [/publish/i, 'publish'], [/(pushed|drawer menu)/i, 'push'],
  [/(synced|re-applied)/i, 'sync'], [/applied/i, 'apply'], [/cleared/i, 'clear'], [/rebuilt/i, 'rebuild'], [/^write$/, 'write'],
  [/issued/i, 'issue'], [/revoked/i, 'revoke'], [/signed in/i, 'sign_in'], [/(creat|added|upload|duplicat|launch)/i, 'create'],
  [/(updat|changed|renam|reorder|enabled|disabled|saved|metafield)/i, 'update'],
]
export function changeOp(action: string, area?: string): string {
  if (area === 'website') return action === 'live' ? 'publish' : 'other'
  if (action === 'live') return 'publish'   // exact match, like the SQL (no earlier rule can match 'live')
  return OPS.find(([re]) => re.test(action))?.[1] ?? 'other'
}

const KINDS: Record<string, string> = {
  images: 'product', collections: 'collection', upload: 'product', duplicate: 'product', home_nav: 'menu', prelaunch: 'tag',
  pdp_categories: 'pdp_category', colors: 'family', color_launch: 'family', users: 'member', size_charts: 'size_chart',
  subpages: 'theme', bundles: 'bundle', customer_tags: 'customer', product_master: 'product', giftcards: 'gift_card_program',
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

async function read<T>(what: string, q: (c: Db) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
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

/** What a run wrote. Nightly tasks now stamp their child run id on change_events (x-run-id → logChange /
 *  writeThemeFile), so the run's rows are `run_id in runIds`. Older runs have no stamped rows: for those
 *  the rows in [from, to] count instead (edits people made in those minutes included).
 *  ponytail: a new run that wrote nothing also falls back to its window; harmless at 02:00 IST.
 *  theme files = distinct theme writes; snapshots = rows linked to those writes. */
export async function runCounts(runIds: string[], from: string, to: string): Promise<{ changes: number; themeFiles: number; snapshots: number } | null> {
  const c = db()
  if (!c) return null
  try {
    const count = async (byRun: boolean) => {
      const allQ = c.from('change_events').select('id', { count: 'exact', head: true })
      const writesQ = c.from('change_events').select('id,target_id').eq('area', 'theme').eq('action', 'write')
      const [all, writes] = await Promise.all(byRun
        ? [allQ.in('run_id', runIds), writesQ.in('run_id', runIds)]
        : [allQ.gte('occurred_at', from).lte('occurred_at', to), writesQ.gte('occurred_at', from).lte('occurred_at', to)])
      if (all.error) throw all.error
      if (writes.error) throw writes.error
      return { changes: all.count ?? 0, writes: writes.data ?? [] }
    }
    let r = runIds.length ? await count(true) : { changes: 0, writes: [] }
    if (!r.changes) r = await count(false)
    let snapshots = 0
    if (r.writes.length) {
      const s = await c.from('snapshots').select('id', { count: 'exact', head: true }).in('change_id', r.writes.map(w => w.id))
      if (s.error) throw s.error
      snapshots = s.count ?? 0
    }
    return { changes: r.changes, themeFiles: new Set(r.writes.map(w => w.target_id)).size, snapshots }
  } catch (e) { report('runCounts', e); return null }
}

// ── Gift card ledger (gift_card_orders): one row per order and program, the lock that stops a
// second card for the same order. Unlike the helpers above, claimGiftCard tells "DB off" from
// "DB failing", because the caller must not issue a card when the lock could not be taken.

type T = Database['public']['Tables']
export type GiftCardOrder = T['gift_card_orders']['Row']
export type GiftCardProgram = T['gift_card_programs']['Row']
export type GiftCardProgramInsert = T['gift_card_programs']['Insert']
export type GiftCardInsert = T['gift_cards']['Insert']
export type GiftCardEventInsert = T['gift_card_events']['Insert']

/** 'off' = DB not configured (issue as before) · 'claimed' = row taken, go ahead · 'taken' = another run
 *  already claimed this order (skip) · 'error' = DB on but the lock failed (do not issue). A 'failed' row
 *  (Shopify refused the card) is re-claimed, so a refused order is retried next night; an 'issuing' row
 *  (reply lost) never is — a human checks it in Shopify. A claim also writes its 'claimed' event. */
export async function claimGiftCard(row: T['gift_card_orders']['Insert'], actor = 'nightly'): Promise<'off' | 'claimed' | 'taken' | 'error'> {
  const c = db()
  if (!c) return 'off'
  try {
    // insert … on conflict (program, order_gid) do nothing returning id
    const ins = await c.from('gift_card_orders').upsert({ ...row, status: 'issuing' }, { onConflict: 'program,order_gid', ignoreDuplicates: true }).select('id')
    if (ins.error) throw ins.error
    let id = ins.data[0]?.id
    if (!id) {
      const retry = await c.from('gift_card_orders')
        .update({ status: 'issuing', claimed_at: new Date().toISOString(), run_id: row.run_id ?? null })
        .eq('program', row.program).eq('order_gid', row.order_gid).eq('status', 'failed').select('id')
      if (retry.error) throw retry.error
      id = retry.data[0]?.id
    }
    if (!id) return 'taken'
    await logGiftCardEvent({ event: 'claimed', program_id: row.program_id ?? null, gift_card_order_id: id, amount: row.amount ?? null, run_id: row.run_id ?? null, actor, meta: { order: row.order_name } })
    return 'claimed'
  } catch (e) { report(`claimGiftCard(${row.order_name})`, e); return 'error' }
}

/** Updates the ledger row of (program, order); never throws. Returns its id, or null when off, failed or no row. */
export async function updateGiftCardOrder(program: string, orderGid: string, patch: T['gift_card_orders']['Update']): Promise<string | null> {
  const c = db()
  if (!c) return null
  try {
    const { data, error } = await c.from('gift_card_orders').update(patch).eq('program', program).eq('order_gid', orderGid).select('id')
    if (error) throw error
    return data[0]?.id ?? null
  } catch (e) { report(`updateGiftCardOrder(${orderGid})`, e); return null }
}

/** Every ledger row of a program (null when off or failed) — /giftcards reads stages from it. */
export const listGiftCardOrders = (program: string) => read<GiftCardOrder[]>('listGiftCardOrders', c =>
  c.from('gift_card_orders').select('*').eq('program', program))

export type GiftCardEvent = T['gift_card_events']['Row']

/** One order's gift card history for the /giftcards drawer: its ledger rows and every gift_card_events row
 *  about it — by ledger row, by the order in meta (skipped / failed events carry no ledger row) or by its
 *  card (redeemed). Read-only; null when off or failed. */
export async function listGiftCardEvents(orderGid: string, orderName: string): Promise<{ ledger: GiftCardOrder[]; events: GiftCardEvent[] } | null> {
  const c = db()
  if (!c) return null
  try {
    const l = await c.from('gift_card_orders').select('*').eq('order_gid', orderGid)
    if (l.error) throw l.error
    const q = (v: string) => `"${v.replace(/["\\]/g, '')}"`
    const or = [`meta->>orderGid.eq.${q(orderGid)}`, `meta->>order.eq.${q(orderName)}`,
      ...l.data.map(r => `gift_card_order_id.eq.${r.id}`), ...l.data.flatMap(r => (r.gift_card_id ? [`gift_card_id.eq.${r.gift_card_id}`] : []))]
    const e = await c.from('gift_card_events').select('*').or(or.join(',')).order('created_at').order('id').limit(200)
    if (e.error) throw e.error
    return { ledger: l.data, events: e.data }
  } catch (e) { report(`listGiftCardEvents(${orderName})`, e); return null }
}

// ── Gift card programs, the card mirror and the event history ────────────────────────────────

/** Every program, oldest first (null when off or failed). */
export const listPrograms = () => read<GiftCardProgram[]>('listPrograms', c =>
  c.from('gift_card_programs').select('*').order('created_at'))

/** One program by slug (null when off, failed or missing). */
export const getProgram = (slug: string) => read<GiftCardProgram | null>(`getProgram(${slug})`, c =>
  c.from('gift_card_programs').select('*').eq('slug', slug).maybeSingle())

/** Creates or updates a program by slug; returns the saved row, or null when off or failed. */
export const upsertProgram = (row: GiftCardProgramInsert) => read<GiftCardProgram>(`upsertProgram(${row.slug})`, c =>
  c.from('gift_card_programs').upsert(row, { onConflict: 'slug' }).select('*').single())

/** The mirrored cards (null when off or failed) — the nightly sync compares balances against them. */
export const listGiftCards = () => read<Pick<T['gift_cards']['Row'], 'id' | 'shopify_gift_card_gid' | 'balance' | 'status' | 'program_id'>[]>('listGiftCards', c =>
  c.from('gift_cards').select('id,shopify_gift_card_gid,balance,status,program_id'))

/** Upserts cards by shopify_gift_card_gid (500 per call); returns gid → gift_cards.id, or null when off or
 *  failed. Rows carry the last characters only — never the full code. */
export async function upsertGiftCards(rows: GiftCardInsert[]): Promise<Map<string, string> | null> {
  const c = db()
  if (!c) return null
  try {
    const ids = new Map<string, string>()
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await c.from('gift_cards').upsert(rows.slice(i, i + 500), { onConflict: 'shopify_gift_card_gid' }).select('id,shopify_gift_card_gid')
      if (error) throw error
      for (const r of data) ids.set(r.shopify_gift_card_gid, r.id)
    }
    return ids
  } catch (e) { report(`upsertGiftCards(${rows.length})`, e); return null }
}

/** Appends gift_card_events rows; never throws. */
export async function logGiftCardEvent(...events: GiftCardEventInsert[]): Promise<void> {
  const c = db()
  if (!c || !events.length) return
  try {
    const { error } = await c.from('gift_card_events').insert(events)
    if (error) throw error
  } catch (e) { report(`logGiftCardEvent(${events[0].event})`, e) }
}

// ── Gift card grants (gift_card_grants): one row per program + customer, the lock that stops a second
// card for the same customer in a one-off batch program ("₹5,000+ customers"). Like claimGiftCard, but
// there is no "issue anyway" mode: DB off counts as 'error', since a batch send must never run unlocked.

export type GiftCardGrant = T['gift_card_grants']['Row']

/** 'claimed' = row taken, go ahead · 'taken' = this customer already has one (issued, or in flight / lost
 *  reply: skip) · 'error' = DB off or the lock failed (do not issue). A 'failed' row (Shopify refused the
 *  card, so none exists) is re-claimed for the new batch. */
export async function claimGrant(row: T['gift_card_grants']['Insert']): Promise<'claimed' | 'taken' | 'error'> {
  const c = db()
  if (!c) return 'error'
  try {
    // insert … on conflict (program_id, customer_gid) do nothing returning id
    const ins = await c.from('gift_card_grants').upsert({ ...row, status: 'issuing' }, { onConflict: 'program_id,customer_gid', ignoreDuplicates: true }).select('id')
    if (ins.error) throw ins.error
    if (ins.data[0]) return 'claimed'
    const retry = await c.from('gift_card_grants')
      .update({ status: 'issuing', batch_id: row.batch_id, actor: row.actor ?? null, run_id: row.run_id ?? null })
      .eq('program_id', row.program_id).eq('customer_gid', row.customer_gid).eq('status', 'failed').select('id')
    if (retry.error) throw retry.error
    return retry.data[0] ? 'claimed' : 'taken'
  } catch (e) { report(`claimGrant(${row.customer_gid})`, e); return 'error' }
}

/** Updates the grant of (program, customer); never throws. Returns false when off or failed. */
export async function updateGrant(programId: string, customerGid: string, patch: T['gift_card_grants']['Update']): Promise<boolean> {
  const c = db()
  if (!c) return false
  try {
    const { error } = await c.from('gift_card_grants').update(patch).eq('program_id', programId).eq('customer_gid', customerGid)
    if (error) throw error
    return true
  } catch (e) { report(`updateGrant(${customerGid})`, e); return false }
}

/** customer gid → grant status for the given customers (null when off or failed). */
export async function listGrantedCustomers(programId: string, customerGids: string[]): Promise<Map<string, string> | null> {
  if (!customerGids.length) return new Map()
  const rows = await read<Pick<GiftCardGrant, 'customer_gid' | 'status'>[]>('listGrantedCustomers', c =>
    c.from('gift_card_grants').select('customer_gid,status').eq('program_id', programId).in('customer_gid', customerGids))
  return rows && new Map(rows.map(r => [r.customer_gid, r.status]))
}

/** Cards a program has sent or has in flight ('issued' + 'issuing'), all time or in one batch; null when off or failed. */
export async function countGrants(programId: string, batchId?: string): Promise<number | null> {
  const c = db()
  if (!c) return null
  try {
    let q = c.from('gift_card_grants').select('id', { count: 'exact', head: true }).eq('program_id', programId).in('status', ['issued', 'issuing'])
    if (batchId) q = q.eq('batch_id', batchId)
    const { count, error } = await q
    if (error) throw error
    return count ?? 0
  } catch (e) { report(`countGrants(${programId})`, e); return null }
}

// ── "₹5,000+ customers" tables (gift_card_customers + gift_card_customer_orders, migration 20261008150000):
// filled by scripts/load-gift-card-customers.mjs, kept fresh by the nightly, read by the /giftcards tab.

type GiftCustomerInsert = T['gift_card_customers']['Insert']
type GiftCustomerOrderInsert = T['gift_card_customer_orders']['Insert']
export type GiftCustomer = T['gift_card_customers']['Row']
export type GiftCustomerOrder = T['gift_card_customer_orders']['Row']
export type GiftCustomerListArgs = Database['public']['Functions']['gift_card_customer_list_range']['Args']
export interface GiftCustomerListRow {
  customer_gid: string; display_name: string; city: string | null; orders_count: number; counted_orders: number
  counted_spent: number; shopify_spent: number | null; last_order_at: string | null; grant_status: string | null
  /** Range rows only: what counts in the period. */
  period_spent?: number; period_orders?: number
}

/** Upserts customers (their name / city / Shopify total), then orders (500 per call), then recomputes the given
 *  customers' totals. false when off or anything failed (the caller does not move its cursor past them). */
export async function storeGiftCustomers(customers: GiftCustomerInsert[], orders: GiftCustomerOrderInsert[], recompute: string[]): Promise<boolean> {
  const c = db()
  if (!c) return false
  try {
    for (let i = 0; i < customers.length; i += 500) {
      const { error } = await c.from('gift_card_customers').upsert(customers.slice(i, i + 500), { onConflict: 'customer_gid' })
      if (error) throw error
    }
    for (let i = 0; i < orders.length; i += 500) {
      const { error } = await c.from('gift_card_customer_orders').upsert(orders.slice(i, i + 500), { onConflict: 'order_gid' })
      if (error) throw error
    }
    for (let i = 0; i < recompute.length; i += 1000) {
      const { error } = await c.rpc('recompute_gift_card_customers', { p_customers: recompute.slice(i, i + 1000) })
      if (error) throw error
    }
    return true
  } catch (e) { report(`storeGiftCustomers(${customers.length}/${orders.length})`, e); return false }
}

/** customer gid → counted_spent for the given customers that are in the table (null when off or failed). */
export async function giftCustomerSpend(gids: string[]): Promise<Map<string, number> | null> {
  const out = new Map<string, number>()
  for (let i = 0; i < gids.length; i += 100) {
    const rows = await read<Pick<GiftCustomer, 'customer_gid' | 'counted_spent'>[]>('giftCustomerSpend', c =>
      c.from('gift_card_customers').select('customer_gid,counted_spent').in('customer_gid', gids.slice(i, i + 100)))
    if (!rows) return null
    for (const r of rows) out.set(r.customer_gid, Number(r.counted_spent))
  }
  return out
}

/** When the table was last synced: null when it is empty (load not run yet), off or failed. */
export async function giftCustomersSyncedAt(): Promise<string | null> {
  const r = await read<{ last_synced_at: string | null } | null>('giftCustomersSyncedAt', c =>
    c.from('gift_card_customers').select('last_synced_at').not('last_synced_at', 'is', null).order('last_synced_at', { ascending: false }).limit(1).maybeSingle())
  return r?.last_synced_at ?? null
}

/** One page of the ₹5,000+ tab with the exact count; null when off or failed. With p_from / p_to: rpc
 *  gift_card_customer_list_range (spend and orders of that period), else gift_card_customer_list (lifetime). */
export const listGiftCustomers = (args: GiftCustomerListArgs) => read<{ total: number; rows: GiftCustomerListRow[] }>('listGiftCustomers', c =>
  args.p_from || args.p_to ? c.rpc('gift_card_customer_list_range', args) : c.rpc('gift_card_customer_list', args))

/** One customer and every stored order, newest first; null when off, failed or not in the table. */
export async function getGiftCustomer(gid: string): Promise<{ customer: GiftCustomer; orders: GiftCustomerOrder[] } | null> {
  const customer = await read<GiftCustomer | null>('getGiftCustomer', c => c.from('gift_card_customers').select('*').eq('customer_gid', gid).maybeSingle())
  if (!customer) return null
  const orders = await read<GiftCustomerOrder[]>('getGiftCustomer orders', c =>
    c.from('gift_card_customer_orders').select('*').eq('customer_gid', gid).order('created_at_shop', { ascending: false }).limit(1000))
  return orders && { customer, orders }
}

/** jobs.state of a job (null when off, failed or no row) — where a task that spans nights keeps its cursor. */
export async function jobState(jobKey: string): Promise<Record<string, unknown> | null> {
  const r = await read<{ state: Json } | null>(`jobState(${jobKey})`, c => c.from('jobs').select('state').eq('key', jobKey).maybeSingle())
  return r?.state && typeof r.state === 'object' && !Array.isArray(r.state) ? r.state as Record<string, unknown> : null
}

export async function saveJobState(jobKey: string, state: Record<string, unknown>): Promise<boolean> {
  const c = db()
  if (!c) return false
  try {
    const { error } = await c.from('jobs').update({ state: state as Json }).eq('key', jobKey)
    if (error) throw error
    return true
  } catch (e) { report(`saveJobState(${jobKey})`, e); return false }
}

export interface RecentThemeWriteRow {
  target_id: string
  theme_id: string | null
  occurred_at: string
  actor_label: string
  after: Json | null
}

/** Recent theme_file change_events since `sinceIso` — lets shopify-theme-sync skip writes that
 *  Product Lister already recorded itself (e.g. nightly snapshots via writeThemeFile). */
export async function recentThemeWrites(sinceIso: string, themeId?: string): Promise<RecentThemeWriteRow[]> {
  const rows = await read<RecentThemeWriteRow[]>('recentThemeWrites', c => {
    let q = c.from('change_events')
      .select('target_id,theme_id,occurred_at,actor_label,after')
      .eq('area', 'theme')
      .eq('target_kind', 'theme_file')
      .gte('occurred_at', sinceIso)
    if (themeId) q = q.eq('theme_id', themeId)
    return q.order('occurred_at', { ascending: false }).limit(500)
  })
  return rows ?? []
}
