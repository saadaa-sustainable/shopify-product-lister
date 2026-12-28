import type { ShopifyClient } from '@/lib/shopify-client'
import { busyMessage, customerCard, findCustomer, getCustomer, postLine, syncAccount, walletDb, type LineRow } from '@/lib/wallet'
import { readAll } from '@/lib/wallet-job'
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

export async function createBatch(fileName: string, csv: string, actor: string, role: string): Promise<{ batch: BatchRow } | { error: string }> {
  const r = checkSheet(csv, undefined, role)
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

/** Whether a sheet would move more than `max` in any one row (who may run or stop it). */
export async function hasRowAbove(id: string, max: number): Promise<boolean> {
  const { data, error } = await walletDb().from('wallet_batch_rows').select('row_no').eq('batch_id', id).eq('check_state', 'ready').gt('amount', max).limit(1)
  fail('wallet_batch_rows read', error)
  return !!data?.length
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
  const { count: pending } = await c.from('wallet_lines').select('id', { count: 'exact', head: true }).eq('batch_id', id).eq('status', 'pending')
  // A finished sheet says what really moved: synced lines only (rows_done may be stale once a pending line is confirmed).
  let moved: { added: number; deducted: number; wallets: number } | null = null
  if (['done', 'cancelled', 'failed'].includes(batch.status)) {
    // ponytail: reads every synced line (1000 a call); a SQL sum if 1 lakh row sheets make this slow
    const lines = await readAll<{ customer_gid: string; direction: string; amount: number }>(c, 'wallet_lines', 'customer_gid,direction,amount', x => x.eq('batch_id', id).eq('status', 'synced'), 'id')
    const sum = (d: string) => money(lines.filter(l => l.direction === d).reduce((t, l) => t + Number(l.amount), 0))
    moved = { added: sum('credit'), deducted: sum('debit'), wallets: new Set(lines.map(l => l.customer_gid)).size }
    batch.rows_done = lines.length
  }
  // Same file already started (running or done) in the last 7 days: the review warns before it runs twice.
  const dup = batch.status === 'checked' ? (await c.from('wallet_batches').select('id,code,status').eq('file_name', batch.file_name).neq('id', id)
    .in('status', ['running', 'done']).gte('started_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('started_at', { ascending: false }).limit(1).maybeSingle()).data : null
  const repeat = batch.status === 'checked' ? await repeatOf(id) : null
  return { batch: batch as BatchRow, problems: problems ?? [], summary: (summary as BatchSummary | null) ?? null, rows: rows ?? [], dup: dup as { id: string; code: string; status: string } | null, repeat, pending: pending ?? 0, moved }
}

interface Target { row_no: number; raw: Record<string, string>; customer_gid: string | null; direction: string; amount: number }
const targets = (r: Target) => [identify(r.raw.phone_or_email ?? '')?.value, r.customer_gid].filter(Boolean).map(who => `${who}|${r.direction}|${Number(r.amount)}`)

/** The newest sheet started in the last 7 days (stopped and failed ones too) that already moved money for rows this
 *  one asks for again: same customer as typed (or customer ID), add or deduct, amount. null = none. */
export async function repeatOf(id: string): Promise<{ id: string; code: string; status: string; rows: number } | null> {
  const c = walletDb()
  const { data: recent, error } = await c.from('wallet_batches').select('id,code,status').neq('id', id).not('started_at', 'is', null)
    .gte('started_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('started_at', { ascending: false })
  fail('wallet_batches read', error)
  if (!recent?.length) return null
  // ponytail: compares in the app, 1000 rows a call; move to SQL if big sheets make the review slow
  const rowsOf = (batch: string) => readAll<Target>(c, 'wallet_batch_rows', 'row_no,raw,customer_gid,direction,amount', x => x.eq('batch_id', batch).eq('check_state', 'ready'), 'row_no')
  const mine = await rowsOf(id)
  for (const b of recent) {
    // by the line's key "<batch>:<row>": a cut-off run may have recorded a line without linking its row
    const ran = new Set((await readAll<{ idempotency_key: string }>(c, 'wallet_lines', 'idempotency_key', x => x.eq('batch_id', b.id).neq('status', 'failed'), 'id')).map(l => l.idempotency_key))
    if (!ran.size) continue
    const paid = new Set((await rowsOf(b.id)).filter(r => ran.has(`${b.id}:${r.row_no}`)).flatMap(targets))
    const rows = mine.filter(r => targets(r).some(k => paid.has(k))).length
    if (rows) return { id: b.id, code: b.code, status: b.status, rows }
  }
  return null
}

/** Runs ready rows for up to `budgetMs`, then returns; call again until status is done. */
export async function runBatch(client: ShopifyClient, id: string, actor: string, budgetMs = 45_000): Promise<BatchRow> {
  const c = walletDb()
  const started = Date.now()
  const { data: b, error } = await c.from('wallet_batches').select('*').eq('id', id).single()
  fail('wallet_batches read', error)
  if (b.mode === 'job') return b as BatchRow // its rows move in Shopify bulk operations (lib/wallet-job), never here too
  if (b.status === 'checked') {
    const { data: won, error: e } = await c.from('wallet_batches').update({ status: 'running', confirmed_by: actor, started_at: new Date().toISOString() }).eq('id', id).eq('status', 'checked').eq('mode', 'rows').select('id')
    if (e?.code === '23505') throw new Error(await busyMessage())
    fail('wallet_batches start', e)
    if (!won?.length) { // another tab moved it first: carry on only if it started it the same way
      const { data: now } = await c.from('wallet_batches').select('*').eq('id', id).single()
      if (now.mode === 'job' || now.status !== 'running') return now as BatchRow
    }
  } else if (b.status !== 'running') return b as BatchRow

  for (;;) {
    if (Date.now() - started > budgetMs) break
    const { data: state, error: e0 } = await c.from('wallet_batches').select('status').eq('id', id).single()
    fail('wallet_batches read', e0)
    if (state?.status !== 'running') break // Stop pressed
    const { data: todo, error: e } = await c.from('wallet_batch_rows').select('*').eq('batch_id', id).eq('check_state', 'ready').is('line_id', null).is('problem', null).order('row_no').limit(10)
    fail('wallet_batch_rows read', e)
    if (!todo?.length) {
      await c.from('wallet_batches').update({ status: 'done', finished_at: new Date().toISOString() }).eq('id', id).eq('status', 'running')
      break
    }
    // 5 rows side by side (Shopify's bucket is 1000 points, one credit costs 10); rows of the same customer wait for
    // each other in runRow, so a customer's balance check and history line never race.
    const touched = new Set<string>()
    // rows a cut-off run already recorded: looked up first, so their own effect on the balance never fails them
    const { data: had, error: e2 } = await c.from('wallet_lines').select('*').in('idempotency_key', todo.map(r => `${id}:${r.row_no}`))
    fail('wallet_lines read', e2)
    const recorded = new Map((had ?? []).map(l => [l.idempotency_key as string, l as LineRow]))
    let next = 0
    await Promise.all(Array.from({ length: Math.min(ROW_PARALLEL, todo.length) }, async () => {
      for (;;) {
        const row = todo[next++]
        if (!row || Date.now() - started > budgetMs) return
        const line = recorded.get(`${id}:${row.row_no}`)
        const problem = await (line ? link(id, row.row_no, line, touched) : runRow(client, id, row, actor, touched)).catch(err => (err instanceof Error ? err.message : String(err)).slice(0, 300))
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

/** Points a sheet row at its ledger line. Returns a problem to show (Shopify refused it), or null. */
async function link(batchId: string, rowNo: unknown, line: LineRow, touched: Set<string>, extra: Record<string, unknown> = {}): Promise<string | null> {
  touched.add(line.customer_gid)
  await walletDb().from('wallet_batch_rows').update({ line_id: line.id, customer_gid: line.customer_gid, ...extra }).eq('batch_id', batchId).eq('row_no', rowNo)
  return line.status === 'failed' ? line.error ?? 'Shopify refused it' : null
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
  if (v.direction === 'debit' && v.amount > customerCard(fresh).balance) {
    // another tab may have just run this very row
    const { data: line, error } = await walletDb().from('wallet_lines').select('*').eq('idempotency_key', `${batchId}:${row.row_no}`).maybeSingle()
    if (error) return null // unknown: leave the row to be looked at again
    return line ? link(batchId, row.row_no, line as LineRow, touched) : `Deduct is more than the balance (₹${customerCard(fresh).balance})`
  }
  const r = await postLine(client, { ...v, customer: fresh, key: `${batchId}:${row.row_no}`, actor, source: 'bulk', batchId, lean: true })
  return link(batchId, row.row_no, r.line, touched, { display_name: customerCard(found).name })
  })
}

async function recount(id: string) {
  const c = walletDb()
  const [{ count: done }, { count: failed }] = await Promise.all([
    c.from('wallet_lines').select('id', { count: 'exact', head: true }).eq('batch_id', id).eq('status', 'synced'), // pending is not done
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
  // close only lines of a direction Shopify never got: before the add step all of them, before the deduct step the deducts
  if (data.mode === 'job' && !['history', 'done'].includes(data.job_stage)) {
    let close = c.from('wallet_lines').update({ status: 'failed', error: 'Sheet stopped before Shopify got this line' }).eq('batch_id', id).eq('status', 'pending')
    if (data.job_stage === 'debit') close = close.eq('direction', 'debit')
    const { error } = await close
    fail('wallet_lines close', error)
  }
  return { batch: data as BatchRow }
}
