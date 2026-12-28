import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { listerDbEnabled } from '@/lib/lister-db'
import { gunzipSync } from 'node:zlib'
import { cancelBatch, createBatch, getBatch, hasRowAbove, listBatches, runBatch } from '@/lib/wallet-bulk'
import { JOB_MIN_ROWS, advanceJob, startJob } from '@/lib/wallet-job'
import { isWalletManager, limitError, MAX_LINE, walletLimit } from '@/lib/wallet-rules'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/** Wallet bulk sheets (lib/wallet-bulk): admins, and store credit leads for sheets whose every row is within
 *  their limit (rows above it are rows to fix; run and stop refuse someone else's sheet that holds one).
 *  GET → recent sheets; GET ?id= → one sheet + its rows to fix.
 *  POST { action: 'check', fileName, csv | csvGz (base64 gzip, for big sheets) } → reads and checks the sheet,
 *       writes nothing to Shopify.
 *  POST { action: 'run', id, confirm: true, job? } → WRITES store credit. Up to JOB_MIN_ROWS ready rows (and job not
 *       set): the next chunk of rows (~45 s). More, or job: true: a Shopify bulk job (lib/wallet-job), moved one
 *       step per call; the wallet-jobs cron also moves it. Call again while status is 'running'.
 *  POST { action: 'cancel', id } stops the rest (a Shopify bulk step already started still finishes; its lines
 *       stay pending for the nightly check). */

async function admin() {
  const user = await getSessionUser()
  if (!user) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!isWalletManager(user.role)) return { res: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  if (!listerDbEnabled()) return { res: NextResponse.json({ error: 'The Lister database is not configured' }, { status: 503 }) }
  return { user }
}
const err = (e: unknown, status = 500) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })

export async function GET(req: NextRequest) {
  const a = await admin()
  if (a.res) return a.res
  try {
    const id = req.nextUrl.searchParams.get('id')
    if (!id) return NextResponse.json({ batches: await listBatches() })
    const b = await getBatch(id)
    return b ? NextResponse.json(b) : err('No such sheet', 404)
  } catch (e) { return err(e) }
}

export async function POST(req: NextRequest) {
  const a = await admin()
  if (a.res) return a.res
  const user = a.user!
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return err('Invalid JSON', 400)
  try {
    if (body.action === 'check') {
      const csv = typeof body.csvGz === 'string' ? gunzipSync(Buffer.from(body.csvGz, 'base64'), { maxOutputLength: 30_000_000 }).toString('utf8') : String(body.csv ?? '')
      if (csv.length > 30_000_000) return err('The sheet is bigger than 30 MB', 400)
      const r = await createBatch(String(body.fileName ?? 'sheet.csv'), csv, user.email, user.role)
      if ('error' in r) return err(r.error, 400)
      return NextResponse.json(await getBatch(r.batch.id))
    }
    const id = String(body.id ?? '')
    if (!id) return err('Sheet id is missing', 400)
    const max = walletLimit(user.role)
    if (max < MAX_LINE && (body.action === 'run' || body.action === 'cancel') && await hasRowAbove(id, max)) {
      return err(`This sheet has a row above your limit. ${limitError(user.role, max + 1)!.split('. ')[1]}`, 403)
    }
    if (body.action === 'cancel') {
      const r = await cancelBatch(id)
      if ('error' in r) return err(r.error, 409)
      const b = r.batch
      if (b) await logChange(user.name, user.role, 'Wallet sheet cancelled', `${b.code} ${b.file_name}: ${b.rows_done} of ${b.rows_ready} rows had run`, { entryType: 'Change' })
      return NextResponse.json({ batch: b })
    }
    if (body.action !== 'run') return err('Unknown action', 400)
    if (body.confirm !== true) return err('Running a sheet needs confirming', 400)
    const before = await getBatch(id)
    if (!before) return err('No such sheet', 404)
    const { repeat } = before
    if (repeat && body.repeatOk !== true) return err(`${repeat.rows} row${repeat.rows === 1 ? '' : 's'} of this sheet already ran as ${repeat.code}. Running it moves that money again: confirm that on the review screen.`, 409)
    const asJob = before.batch.mode === 'job' || (before.batch.status === 'checked' && (body.job === true || before.batch.rows_ready > JOB_MIN_ROWS))
    let batch
    if (asJob) {
      if (before.batch.status === 'checked') await startJob(id, user.email)
      await advanceJob(clientFromEnv(), id, 30_000)
      batch = (await getBatch(id))!.batch
    } else batch = await runBatch(clientFromEnv(), id, user.email, 8_000) // short calls: the page's bar moves every few seconds
    if (before.batch.status === 'checked')
      await logChange(user.name, user.role, 'Wallet sheet started', `${batch.code} ${batch.file_name}: ${batch.rows_ready} rows, net ₹${batch.amount_total}`, { entryType: 'Change', db: { after: { id: batch.id, rows: batch.rows_ready, amount: batch.amount_total } } })
    if (batch.status === 'done' && before.batch.status !== 'done')
      await logChange(user.name, user.role, 'Wallet sheet finished', `${batch.code} ${batch.file_name}: ${batch.rows_done} done, ${batch.rows_failed} not done`, { entryType: 'Change' })
    return NextResponse.json(await getBatch(id))
  } catch (e) { return err(e) }
}
