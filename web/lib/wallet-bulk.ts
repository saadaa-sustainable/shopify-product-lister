import type { ShopifyClient } from '@/lib/shopify-client'
import { busyMessage, customerCard, findCustomer, getCustomer, postLine, syncAccount, walletDb } from '@/lib/wallet'
import { checkSheet, identify, money, type AdjustInput } from '@/lib/wallet-rules'

/** Bulk sheet: upload → every row checked (wallet_batch_rows) → confirm → rows run in chunks (one request each,
 *  the page calls again until done; one sheet runs at a time — unique index wallet_batches_one_running).
 *  A row's idempotency key is "<batch>:<row>", so a chunk that ran twice never adds twice. */

const fail = (what: string, e: { message: string } | null) => { if (e) throw new Error(`${what}: ${e.message}`) }

export interface BatchRow {
  id: string; code: string; file_name: string; rows_total: number; rows_ready: number; rows_to_fix: number; amount_total: number
  status: 'checked' | 'running' | 'done' | 'failed' | 'cancelled'; rows_done: number; rows_failed: number
  created_by: string; confirmed_by: string | null; started_at: string | null; finished_at: string | null; created_at: string
  mode?: 'rows' | 'job'; job_stage?: string | null; job_note?: string | null; job_done?: number | null; job_total?: number | null
}

export interface BatchSummary { customers: number; adds: number; add_amount: number; deducts: number; deduct_amount: number }

export async function createBatch(fileName: string, csv: string, actor: string): Promise<{ batch: BatchRow } | { error: string }> {
  const r = checkSheet(csv)
  if ('error' in r) return r
  const c = walletDb()
  const ready = r.rows.filter(x => x.check === 'ready')
  const total = money(ready.reduce((t, x) => t + (x.value!.direction === 'credit' ? x.value!.amount : -x.value!.amount), 0))
  const { data: code } = await c.rpc('wallet_next_batch_code')
  const { data: batch, error } = await c.from('wallet_batches').insert({
    code: code ?? `IMP-${Date.now()}`, file_name: fileName.slice(0, 200) || 'sheet.csv', rows_total: r.rows.length, rows_ready: ready.length,
    rows_to_fix: r.rows.length - ready.length, amount_total: total, created_by: actor,
  }).select().single()
  fail('wallet_batches insert', error)
  const rows = r.rows.map(x => ({
    batch_id: batch.id, row_no: x.rowNo, raw: x.raw, check_state: x.check, problem: x.problem,
    direction: x.value?.direction ?? null, kind: x.value?.kind ?? null, amount: x.value?.amount ?? null, reason: x.value?.reason ?? null,
    order_ref: x.value?.orderRef ?? null, expires_on: x.value?.expiresOn ?? null, customer_gid: x.who?.startsWith('gid://') ? x.who : null,
  }))
  for (let i = 0; i < rows.length; i += 5000) {
    const { error: e } = await c.from('wallet_batch_rows').insert(rows.slice(i, i + 5000))
    fail('wallet_batch_rows insert', e)
  }
  return { batch: batch as BatchRow }
}

export async function listBatches(): Promise<BatchRow[]> {
  // history of runs: a sheet that was only uploaded and checked never moved money, so it is not a run
  const { data, error } = await walletDb().from('wallet_batches').select('*').not('started_at', 'is', null).order('started_at', { ascending: false }).limit(50)
  fail('wallet_batches list', error)
  return (data ?? []) as BatchRow[]
}

/** Ready rows sent to the page so the team sees who gets what before confirming. */
export const ROWS_SHOWN = 200

export async function getBatch(id: string) {
  const c = walletDb()
  const [{ data: batch, error }, { data: problems }, { data: summary }, { data: rows }] = await Promise.all([
    c.from('wallet_batches').select('*').eq('id', id).maybeSingle(),
    c.from('wallet_batch_rows').select('row_no,raw,problem,check_state,line_id').eq('batch_id', id).not('problem', 'is', null).order('row_no').limit(200),
    c.rpc('wallet_batch_summary', { p_batch: id }), // null before the migration: the page falls back to row counts
    c.from('wallet_batch_rows').select('row_no,raw,direction,amount,reason,expires_on,display_name').eq('batch_id', id).eq('check_state', 'ready').order('row_no').limit(ROWS_SHOWN),
  ])
  fail('wallet_batches read', error)
  if (!batch) return null
  // Same file already started (running or done) in the last 7 days: the review warns before it runs twice.
  const dup = batch.status === 'checked' ? (await c.from('wallet_batches').select('id,code,status').eq('file_name', batch.file_name).neq('id', id)
    .in('status', ['running', 'done']).gte('started_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('started_at', { ascending: false }).limit(1).maybeSingle()).data : null
  return { batch: batch as BatchRow, problems: problems ?? [], summary: (summary as BatchSummary | null) ?? null, rows: rows ?? [], dup: dup as { id: string; code: string; status: string } | null }
}

/** Runs ready rows for up to `budgetMs`, then returns; call again until status is done. */
export async function runBatch(client: ShopifyClient, id: string, actor: string, budgetMs = 45_000): Promise<BatchRow> {
  const c = walletDb()
  const started = Date.now()
  const { data: b, error } = await c.from('wallet_batches').select('*').eq('id', id).single()
  fail('wallet_batches read', error)
  if (b.status === 'checked') {
    const { error: e } = await c.from('wallet_batches').update({ status: 'running', confirmed_by: actor, started_at: new Date().toISOString() }).eq('id', id).eq('status', 'checked')
    if (e?.code === '23505') throw new Error(await busyMessage())
    fail('wallet_batches start', e)
  } else if (b.status !== 'running') return b as BatchRow

  for (;;) {
    if (Date.now() - started > budgetMs) break
    const { data: todo, error: e } = await c.from('wallet_batch_rows').select('*').eq('batch_id', id).eq('check_state', 'ready').is('line_id', null).is('problem', null).order('row_no').limit(10)
    fail('wallet_batch_rows read', e)
    if (!todo?.length) {
      const { data: done } = await c.from('wallet_batches').update({ status: 'done', finished_at: new Date().toISOString() }).eq('id', id).select().single()
      return done as BatchRow
    }
    // 5 rows side by side (Shopify's bucket is 1000 points, one credit costs 10); rows of the same customer wait for
    // each other in runRow, so a customer's balance check and history line never race.
    const touched = new Set<string>()
    let next = 0
    await Promise.all(Array.from({ length: Math.min(ROW_PARALLEL, todo.length) }, async () => {
      for (;;) {
        const row = todo[next++]
        if (!row || Date.now() - started > budgetMs) return
        const problem = await runRow(client, id, row, actor, touched).catch(err => (err instanceof Error ? err.message : String(err)).slice(0, 300))
        if (problem) await c.from('wallet_batch_rows').update({ problem }).eq('batch_id', id).eq('row_no', row.row_no)
      }
    }))
    // one refresh per customer for the whole chunk (balance, expiry, Shopify-side history)
    const gids = [...touched]; let nx = 0
    await Promise.all(Array.from({ length: Math.min(ROW_PARALLEL, gids.length) }, async () => {
      for (let g = gids[nx++]; g; g = gids[nx++]) await syncAccount(client, g).catch(() => null)
    }))
    await recount(id)
  }
  const { data: now } = await c.from('wallet_batches').select('*').eq('id', id).single()
  return now as BatchRow
}

/** One row → one line. Returns a problem to show, or null. */
const ROW_PARALLEL = 5
const customerQueue = new Map<string, Promise<unknown>>()
/** Runs fn after every earlier job for the same customer finished (in this server process). */
export function perCustomer<T>(gid: string, fn: () => Promise<T>): Promise<T> {
  const run = (customerQueue.get(gid) ?? Promise.resolve()).then(fn, fn)
  const tail = run.catch(() => {})
  customerQueue.set(gid, tail)
  void tail.then(() => { if (customerQueue.get(gid) === tail) customerQueue.delete(gid) })
  return run
}

async function runRow(client: ShopifyClient, batchId: string, row: Record<string, unknown>, actor: string, touched: Set<string>): Promise<string | null> {
  const raw = row.raw as Record<string, string>
  const who = (row.customer_gid as string | null) ?? identify(raw.phone_or_email ?? '')?.value
  if (!who) return 'Not a phone, email or Shopify customer ID'
  const found = await findCustomer(client, who)
  if (found === 'none') return 'No customer with this phone or email'
  if (found === 'many') return 'More than one customer has this phone or email: use the Shopify customer ID'
  const v: AdjustInput = {
    direction: row.direction as AdjustInput['direction'], kind: row.kind as AdjustInput['kind'], amount: Number(row.amount),
    reason: String(row.reason ?? ''), orderRef: (row.order_ref as string | null) ?? null, teamNote: null, expiresOn: (row.expires_on as string | null) ?? null,
  }
  return perCustomer(found.id, async () => {
  // re-read inside the queue: an earlier row of this customer may have changed the balance
  const fresh = (await getCustomer(client, found.id)) ?? found
  if (v.direction === 'debit' && v.amount > customerCard(fresh).balance) return `Deduct is more than the balance (₹${customerCard(fresh).balance})`
  const r = await postLine(client, { ...v, customer: fresh, key: `${batchId}:${row.row_no}`, actor, source: 'bulk', batchId, lean: true })
  touched.add(found.id)
  await walletDb().from('wallet_batch_rows').update({ line_id: r.line.id, customer_gid: found.id, display_name: customerCard(found).name }).eq('batch_id', batchId).eq('row_no', row.row_no)
  return r.line.status === 'failed' ? r.line.error ?? 'Shopify refused it' : null
  })
}

async function recount(id: string) {
  const c = walletDb()
  const [{ count: done }, { count: failed }] = await Promise.all([
    c.from('wallet_batch_rows').select('row_no', { count: 'exact', head: true }).eq('batch_id', id).not('line_id', 'is', null).is('problem', null),
    c.from('wallet_batch_rows').select('row_no', { count: 'exact', head: true }).eq('batch_id', id).eq('check_state', 'ready').not('problem', 'is', null),
  ])
  await c.from('wallet_batches').update({ rows_done: done ?? 0, rows_failed: failed ?? 0 }).eq('id', id)
}

/** Stops a sheet. A bulk job mid add/deduct (or starting one) cannot stop: Shopify finishes that step whatever we do,
 *  and its results must reach the ledger. Lines a stopped job never sent are closed, so no retry sends them later. */
export async function cancelBatch(id: string): Promise<{ batch: BatchRow | null } | { error: string }> {
  const c = walletDb()
  const { data } = await c.from('wallet_batches').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', id).in('status', ['checked', 'running'])
    .or('mode.eq.rows,job_op.is.null,job_stage.not.in.(credit,debit)').select().maybeSingle()
  if (!data) {
    const { data: b } = await c.from('wallet_batches').select('status,mode,job_stage').eq('id', id).maybeSingle()
    if (b?.status === 'running' && b.mode === 'job') return { error: `Shopify is already ${b.job_stage === 'credit' ? 'adding' : 'deducting'} this step. It finishes on its own; Stop works again once the step is through.` }
    return { batch: null }
  }
  if (data.mode === 'job') {
    const { error } = await c.from('wallet_lines').update({ status: 'failed', error: 'Sheet stopped before Shopify got this line' }).eq('batch_id', id).eq('status', 'pending')
    fail('wallet_lines close', error)
  }
  return { batch: data as BatchRow }
}
