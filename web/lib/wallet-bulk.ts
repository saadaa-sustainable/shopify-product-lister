import type { ShopifyClient } from '@/lib/shopify-client'
import { customerCard, findCustomer, postLine, walletDb } from '@/lib/wallet'
import { checkSheet, identify, money, type AdjustInput } from '@/lib/wallet-rules'

/** Bulk sheet: upload → every row checked (wallet_batch_rows) → confirm → rows run in chunks (one request each,
 *  the page calls again until done; one sheet runs at a time — unique index wallet_batches_one_running).
 *  A row's idempotency key is "<batch>:<row>", so a chunk that ran twice never adds twice. */

const fail = (what: string, e: { message: string } | null) => { if (e) throw new Error(`${what}: ${e.message}`) }

export interface BatchRow {
  id: string; code: string; file_name: string; rows_total: number; rows_ready: number; rows_to_fix: number; amount_total: number
  status: 'checked' | 'running' | 'done' | 'failed' | 'cancelled'; rows_done: number; rows_failed: number
  created_by: string; confirmed_by: string | null; started_at: string | null; finished_at: string | null; created_at: string
}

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
  for (let i = 0; i < rows.length; i += 500) {
    const { error: e } = await c.from('wallet_batch_rows').insert(rows.slice(i, i + 500))
    fail('wallet_batch_rows insert', e)
  }
  return { batch: batch as BatchRow }
}

export async function listBatches(): Promise<BatchRow[]> {
  const { data, error } = await walletDb().from('wallet_batches').select('*').order('created_at', { ascending: false }).limit(20)
  fail('wallet_batches list', error)
  return (data ?? []) as BatchRow[]
}

export async function getBatch(id: string) {
  const c = walletDb()
  const [{ data: batch, error }, { data: problems }] = await Promise.all([
    c.from('wallet_batches').select('*').eq('id', id).maybeSingle(),
    c.from('wallet_batch_rows').select('row_no,raw,problem,check_state,line_id').eq('batch_id', id).not('problem', 'is', null).order('row_no').limit(200),
  ])
  fail('wallet_batches read', error)
  return batch ? { batch: batch as BatchRow, problems: problems ?? [] } : null
}

/** Runs ready rows for up to `budgetMs`, then returns; call again until status is done. */
export async function runBatch(client: ShopifyClient, id: string, actor: string, budgetMs = 45_000): Promise<BatchRow> {
  const c = walletDb()
  const started = Date.now()
  const { data: b, error } = await c.from('wallet_batches').select('*').eq('id', id).single()
  fail('wallet_batches read', error)
  if (b.status === 'checked') {
    const { error: e } = await c.from('wallet_batches').update({ status: 'running', confirmed_by: actor, started_at: new Date().toISOString() }).eq('id', id).eq('status', 'checked')
    if (e?.code === '23505') throw new Error('Another sheet is running; wait for it to finish')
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
    for (const row of todo) {
      if (Date.now() - started > budgetMs) break
      const problem = await runRow(client, id, row, actor).catch(err => (err instanceof Error ? err.message : String(err)).slice(0, 300))
      if (problem) await c.from('wallet_batch_rows').update({ problem }).eq('batch_id', id).eq('row_no', row.row_no)
    }
    await recount(id)
  }
  const { data: now } = await c.from('wallet_batches').select('*').eq('id', id).single()
  return now as BatchRow
}

/** One row → one line. Returns a problem to show, or null. */
async function runRow(client: ShopifyClient, batchId: string, row: Record<string, unknown>, actor: string): Promise<string | null> {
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
  if (v.direction === 'debit' && v.amount > customerCard(found).balance) return `Deduct is more than the balance (₹${customerCard(found).balance})`
  const r = await postLine(client, { ...v, customer: found, key: `${batchId}:${row.row_no}`, actor, source: 'bulk', batchId })
  await walletDb().from('wallet_batch_rows').update({ line_id: r.line.id, customer_gid: found.id, display_name: customerCard(found).name }).eq('batch_id', batchId).eq('row_no', row.row_no)
  return r.line.status === 'failed' ? r.line.error ?? 'Shopify refused it' : null
}

async function recount(id: string) {
  const c = walletDb()
  const [{ count: done }, { count: failed }] = await Promise.all([
    c.from('wallet_batch_rows').select('row_no', { count: 'exact', head: true }).eq('batch_id', id).not('line_id', 'is', null).is('problem', null),
    c.from('wallet_batch_rows').select('row_no', { count: 'exact', head: true }).eq('batch_id', id).eq('check_state', 'ready').not('problem', 'is', null),
  ])
  await c.from('wallet_batches').update({ rows_done: done ?? 0, rows_failed: failed ?? 0 }).eq('id', id)
}

export async function cancelBatch(id: string): Promise<BatchRow | null> {
  const { data } = await walletDb().from('wallet_batches').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', id).in('status', ['checked', 'running']).select().maybeSingle()
  return data as BatchRow | null
}
