/** Lister DB helpers against a fake Supabase client: kill switch, sha dedupe, never throwing. */

type Result = { data?: unknown; count?: number; error?: { message: string } | null }
const calls: { table: string; method: string; args: unknown[] }[] = []
const results: Record<string, Result | Result[]> = {}   // keyed "table.terminal", e.g. "snapshots.maybeSingle"; an array answers in turn
const upload = jest.fn()

function builder(table: string) {
  let last = ''
  const b: Record<string, unknown> = {}
  for (const m of ['insert', 'update', 'upsert', 'select', 'eq', 'in', 'gte', 'lte', 'order', 'limit', 'single', 'maybeSingle']) {
    b[m] = (...args: unknown[]) => { calls.push({ table, method: m, args }); last = m; return b }
  }
  b.then = (res: (r: Result) => unknown, rej: (e: unknown) => unknown) => {
    const v = results[`${table}.${last}`]
    const r = (Array.isArray(v) ? v.shift() : v) ?? { data: null, error: null }
    return r instanceof Error ? Promise.reject(r).then(res, rej) : Promise.resolve(r).then(res, rej)
  }
  return b
}

const rpc = jest.fn()
const createClient = jest.fn(() => ({ from: builder, rpc, storage: { from: () => ({ upload }) } }))
jest.mock('@supabase/supabase-js', () => ({ createClient: (...a: unknown[]) => (createClient as jest.Mock)(...a) }))

import {
  changeArea, changeOp, changeTarget, claimGiftCard, closeStaleRuns, finishRun, recordChange, runCounts, runStatus, saveSnapshot, sha256,
  stableUuid, startRun, syncMember, updateGiftCardOrder, upsertRun, upsertUploadRows,
} from '../lister-db'

const ENV = { ...process.env }
beforeEach(() => {
  calls.length = 0
  for (const k of Object.keys(results)) delete results[k]
  upload.mockReset().mockResolvedValue({ error: null })
  rpc.mockReset().mockResolvedValue({ data: 2, error: null })
  process.env.SUPABASE_PRODUCT_LISTER_URL = 'https://x.supabase.co'
  process.env.PRODUCT_LISTER_SERVICE_ROLE_KEY = 'k'
  delete process.env.LISTER_DB_WRITE
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { process.env = { ...ENV }; jest.restoreAllMocks() })

describe('kill switch', () => {
  it('is a no-op when either env var is missing', async () => {
    delete process.env.PRODUCT_LISTER_SERVICE_ROLE_KEY
    expect(await startRun('nightly', { trigger: 'cron' })).toBeNull()
    expect(await recordChange({ area: 'a', action: 'b', target: { kind: 'k', id: 'i' } })).toBeNull()
    expect(await saveSnapshot({ key: 'k', content: 'x' })).toBeNull()
    await finishRun('id', { status: 'ok' })
    expect(calls).toHaveLength(0)
    expect(upload).not.toHaveBeenCalled()
  })

  it('is a no-op when LISTER_DB_WRITE=0', async () => {
    process.env.LISTER_DB_WRITE = '0'
    expect(await startRun('nightly', { trigger: 'cron' })).toBeNull()
    expect(calls).toHaveLength(0)
  })
})

describe('runs', () => {
  it('starts a child run and finishes it', async () => {
    results['job_runs.single'] = { data: { id: 'r1' }, error: null }
    expect(await startRun('size_charts', { trigger: 'cron', parentId: 'p1' })).toBe('r1')
    expect(calls[0]).toEqual({ table: 'jobs', method: 'upsert', args: [{ key: 'size_charts', title: 'size_charts' }, { onConflict: 'key', ignoreDuplicates: true }] })
    expect(calls.find(c => c.table === 'job_runs')).toEqual({ table: 'job_runs', method: 'insert', args: [expect.objectContaining({ job_key: 'size_charts', trigger: 'cron', parent_run_id: 'p1' })] })
    await finishRun('r1', { status: 'failed', error: 'boom', summary: { ok: false } })
    const upd = calls.find(c => c.method === 'update')!
    expect(upd.args[0]).toEqual(expect.objectContaining({ status: 'failed', error: 'boom', summary: { ok: false }, finished_at: expect.any(String) }))
  })

  it('still opens the run when registering the job key fails', async () => {
    results['jobs.upsert'] = { error: { message: 'permission denied' } }
    results['job_runs.single'] = { data: { id: 'r2' }, error: null }
    expect(await startRun('nightly.new_task', { trigger: 'cron' })).toBe('r2')
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('closeStaleRuns calls the rpc and never throws', async () => {
    expect(await closeStaleRuns()).toBe(2)
    expect(rpc).toHaveBeenCalledWith('close_stale_runs')
    rpc.mockRejectedValue(new Error('down'))
    expect(await closeStaleRuns()).toBeNull()
    delete process.env.SUPABASE_PRODUCT_LISTER_URL
    expect(await closeStaleRuns()).toBeNull()
  })

  it('finishRun with a null id does nothing', async () => {
    await finishRun(null, { status: 'ok' })
    expect(calls).toHaveLength(0)
  })
})

describe('saveSnapshot', () => {
  it('uploads a new body under its sha256 and inserts the row', async () => {
    results['snapshots.single'] = { data: { id: 's1' }, error: null }
    const id = await saveSnapshot({ key: 'theme:assets/a.json', content: 'hello', changeId: 'c1' })
    const h = sha256('hello')
    expect(id).toBe('s1')
    expect(upload).toHaveBeenCalledWith(`sha256/${h.slice(0, 2)}/${h}`, 'hello', expect.anything())
    const ins = calls.find(c => c.table === 'snapshots' && c.method === 'insert')!
    expect(ins.args[0]).toEqual(expect.objectContaining({ key: 'theme:assets/a.json', sha256: h, bytes: 5, change_id: 'c1' }))
  })

  it('skips the upload when that sha is already stored', async () => {
    results['snapshots.maybeSingle'] = { data: { storage_path: 'sha256/ab/old' }, error: null }
    results['snapshots.single'] = { data: { id: 's2' }, error: null }
    expect(await saveSnapshot({ key: 'k', content: 'hello' })).toBe('s2')
    expect(upload).not.toHaveBeenCalled()
    const ins = calls.find(c => c.table === 'snapshots' && c.method === 'insert')!
    expect(ins.args[0]).toEqual(expect.objectContaining({ storage_path: 'sha256/ab/old' }))
  })

  it('adds no row when the body equals the newest version of that key', async () => {
    results['snapshots.maybeSingle'] = { data: { id: 'latest', sha256: sha256('same') }, error: null }
    expect(await saveSnapshot({ key: 'theme:a', content: 'same' })).toBe('latest')
    expect(calls.find(c => c.method === 'eq')!.args).toEqual(['key', 'theme:a'])
    expect(calls.some(c => c.method === 'insert')).toBe(false)
    expect(upload).not.toHaveBeenCalled()
  })

  it('tolerates an "already exists" upload race', async () => {
    upload.mockResolvedValue({ error: { message: 'The resource already exists' } })
    results['snapshots.single'] = { data: { id: 's3' }, error: null }
    expect(await saveSnapshot({ key: 'k', content: 'x' })).toBe('s3')
  })
})

describe('never throws', () => {
  it('swallows returned errors and rejections', async () => {
    results['job_runs.single'] = { data: null, error: { message: 'db down' } }
    expect(await startRun('nightly', { trigger: 'cron' })).toBeNull()
    results['change_events.single'] = new Error('network') as unknown as Result
    expect(await recordChange({ area: 'theme', action: 'write', target: { kind: 'theme_file', id: 'f' } })).toBeNull()
    upload.mockRejectedValue(new Error('storage down'))
    expect(await saveSnapshot({ key: 'k', content: 'x' })).toBeNull()
    results['job_runs.eq'] = { error: { message: 'nope' } }
    await expect(finishRun('r', { status: 'ok' })).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledTimes(4)
  })
})

describe('phase 3 mapping', () => {
  it('stableUuid matches the backfill (Python uuid.uuid5) so live updates hit backfilled runs', () => {
    expect(stableUuid('upload:muc8j4i2smsm')).toBe('b98c383e-c89f-57ee-91f8-73cee622b298')
  })

  it('maps change_log actions to areas', () => {
    expect(changeArea('Image Uploaded')).toBe('images')
    expect(changeArea('Collection File Uploaded')).toBe('collections')
    expect(changeArea('Product Created')).toBe('upload')
    expect(changeArea('Product Duplicate')).toBe('duplicate')
    expect(changeArea('Home Nav — drawer menu')).toBe('home_nav')
    expect(changeArea('Pre-Launch Pricing Applied')).toBe('prelaunch')
    expect(changeArea('PDP Category Enabled')).toBe('pdp_categories')
    expect(changeArea('Colour family synced')).toBe('colors')
    expect(changeArea('New Color Launch')).toBe('color_launch')
    expect(changeArea('Role Changed')).toBe('users')
    expect(changeArea('Size chart 123 published')).toBe('size_charts')
    expect(changeArea('Bundle updated')).toBe('bundles')
    expect(changeArea('Customer Tags Applied')).toBe('customer_tags')
    expect(changeArea('Something new')).toBe('lister')
  })

  it('reads the target out of the details text', () => {
    expect(changeTarget('Image Uploaded', '"a.jpg" added to "Women Black Tee" — https://cdn')).toEqual({ kind: 'product', id: 'Women Black Tee', label: 'Women Black Tee' })
    expect(changeTarget('Image Deleted', 'Image 1 removed from product 935')).toEqual({ kind: 'product', id: 'gid://shopify/Product/935' })
    expect(changeTarget('Collection File Uploaded', '"b.webp" → gid://shopify/MediaImage/38')).toEqual({ kind: 'file', id: 'gid://shopify/MediaImage/38', label: 'b.webp' })
    expect(changeTarget('Role Changed', 'Tan (tan@saadaa.in): graphic → uploader')).toEqual({ kind: 'member', id: 'tan@saadaa.in' })
    expect(changeTarget('Pre-Launch Pricing Applied', 'tag "SMCHS" — 6 product(s)')).toEqual({ kind: 'tag', id: 'SMCHS', label: 'SMCHS' })
    expect(changeTarget('Size chart 89 duplicated', 'new draft 90')).toEqual({ kind: 'size_chart', id: '89' })
    expect(changeTarget('Colour family synced', 'SDAVSK: 8 products')).toEqual({ kind: 'family', id: 'SDAVSK' })
    expect(changeTarget('Sub-page snapshots rebuilt', 'nothing to parse')).toEqual({ kind: 'theme', id: 'Sub-page snapshots rebuilt' })
  })

  it('changeOp mirrors the phase-1 SQL backfill CASE', () => {
    const cases: [string, string, string?][] = [
      ['Image Deleted', 'delete'], ['Member removed', 'delete'], ['Size chart 4 unpublished', 'unpublish'], ['Size chart 4 published', 'publish'],
      ['live', 'publish'], ['LIVE', 'other'], ['Home Nav — drawer menu', 'push'], ['Prelaunch pushed', 'push'], ['A/B copies stock synced', 'sync'],
      ['Size charts re-applied', 'sync'], ['Pre-Launch Pricing Applied', 'apply'], ['Pre-launch prices cleared', 'clear'],
      ['Most Loved tabs rebuilt', 'rebuild'], ['write', 'write'], ['Sagun gift card issued', 'issue'], ['Sagun gift card revoked', 'revoke'],
      ['Signed in', 'sign_in'], ['Product Created', 'create'], ['Image Uploaded', 'create'], ['Product Duplicate', 'create'],
      ['New Color Launch Activated', 'create'], ['Member updated', 'update'], ['PDP Category Enabled', 'update'],
      ['Collection Metafields Saved', 'update'], ['Invite resent', 'other'],
      ['live', 'publish', 'website'], ['review', 'other', 'website'], ['Product Created', 'other', 'website'],
    ]
    for (const [action, op, area] of cases) expect([action, changeOp(action, area)]).toEqual([action, op])
  })

  it('runStatus', () => {
    expect(runStatus(3, 0)).toBe('ok')
    expect(runStatus(2, 1)).toBe('partial')
    expect(runStatus(0, 2)).toBe('failed')
  })
})

describe('phase 3 writes', () => {
  it('recordChange resolves actor_id from members by name or email', async () => {
    results['members.select'] = { data: [{ id: 'm1', email: 'dev@saadaa.in', name: 'Dev B' }], error: null }
    results['change_events.single'] = { data: { id: 'c1' }, error: null }
    await recordChange({ area: 'images', action: 'Image Uploaded', target: { kind: 'product', id: 'p' }, actor: { label: 'dev b' } })
    expect(calls.find(c => c.table === 'change_events' && c.method === 'insert')!.args[0]).toEqual(expect.objectContaining({ actor_id: 'm1', actor_label: 'dev b' }))
    await recordChange({ area: 'images', action: 'x', target: { kind: 'product', id: 'p' }, actor: { label: 'stranger' } })
    expect(calls.filter(c => c.table === 'change_events' && c.method === 'insert')[1].args[0]).toEqual(expect.objectContaining({ actor_id: null }))
  })

  it('recordChange writes op: given, else derived from the action', async () => {
    results['change_events.single'] = { data: { id: 'c1' }, error: null }
    await recordChange({ area: 'theme', action: 'write', op: 'write', target: { kind: 'theme_file', id: 'f' }, runId: 'r1' })
    await recordChange({ area: 'images', action: 'Image Deleted', target: { kind: 'product', id: 'p' } })
    const rows = calls.filter(c => c.table === 'change_events' && c.method === 'insert').map(c => c.args[0])
    expect(rows[0]).toEqual(expect.objectContaining({ op: 'write', run_id: 'r1' }))
    expect(rows[1]).toEqual(expect.objectContaining({ op: 'delete', run_id: null }))
  })

  it('syncMember upserts on create and patches otherwise, never with a password', async () => {
    await syncMember('New@Saadaa.in', { name: 'New', role: 'graphic', status: 'active' }, true)
    expect(calls.find(c => c.table === 'members' && c.method === 'upsert')!.args).toEqual([{ email: 'new@saadaa.in', name: 'New', role: 'graphic', status: 'active' }, { onConflict: 'email' }])
    await syncMember('new@saadaa.in', { status: 'deactivated' })
    const upd = calls.find(c => c.table === 'members' && c.method === 'update')!
    expect(upd.args[0]).toEqual({ status: 'deactivated' })
    expect(calls.find(c => c.table === 'members' && c.method === 'eq')!.args).toEqual(['email', 'new@saadaa.in'])
  })

  it('upsertRun uses the stable id; upsertUploadRows drops duplicate row numbers', async () => {
    const id = await upsertRun('upload', 'abc', { status: 'ok', startedAt: '2026-10-05T00:00:00Z' })
    expect(id).toBe(stableUuid('upload:abc'))
    expect(calls.find(c => c.table === 'job_runs' && c.method === 'upsert')!.args[0]).toEqual(expect.objectContaining({ id, job_key: 'upload', trigger: 'manual', status: 'ok' }))
    await upsertUploadRows(id, [{ row: 2, status: 'success', raw: {} }, { row: 2, status: 'error', raw: {} }, { row: 3, status: 'error', error: 'x', raw: {} }])
    const rows = calls.find(c => c.table === 'upload_rows')!.args[0] as { row_no: number }[]
    expect(rows.map(r => r.row_no)).toEqual([2, 3])
  })
})

describe('runCounts', () => {
  it('counts rows stamped with the run ids', async () => {
    results['change_events.in'] = [{ count: 5, error: null }, { data: [{ id: 'w1', target_id: 'assets/a.json' }, { id: 'w2', target_id: 'assets/a.json' }], error: null }]
    results['snapshots.in'] = { count: 3, error: null }
    expect(await runCounts(['n1', 'c1'], 'f', 't')).toEqual({ changes: 5, themeFiles: 1, snapshots: 3 })
    expect(calls.find(c => c.method === 'in')!.args).toEqual(['run_id', ['n1', 'c1']])
    expect(calls.some(c => c.method === 'gte')).toBe(false)
  })

  it('falls back to the time window for runs without stamped rows (older runs)', async () => {
    results['change_events.in'] = [{ count: 0, error: null }, { data: [], error: null }]
    results['change_events.lte'] = [{ count: 7, error: null }, { data: [], error: null }]
    expect(await runCounts(['old'], 'f', 't')).toEqual({ changes: 7, themeFiles: 0, snapshots: 0 })
    expect(calls.find(c => c.method === 'gte')!.args).toEqual(['occurred_at', 'f'])
  })
})

describe('gift card ledger', () => {
  const row = { program: 'saadaa_sagun', order_gid: 'gid://shopify/Order/1', order_name: '#1', amount: 500 }

  it('claims with insert … on conflict do nothing', async () => {
    results['gift_card_orders.select'] = { data: [{ id: 'g1' }], error: null }
    expect(await claimGiftCard(row)).toBe('claimed')
    expect(calls[0]).toEqual({ table: 'gift_card_orders', method: 'upsert', args: [{ ...row, status: 'issuing' }, { onConflict: 'program,order_gid', ignoreDuplicates: true }] })
    expect(calls.find(c => c.table === 'gift_card_events')?.args[0]).toEqual([expect.objectContaining({ event: 'claimed', gift_card_order_id: 'g1', amount: 500 })])
  })

  it('a taken order is skipped; a failed one is re-claimed', async () => {
    results['gift_card_orders.select'] = [{ data: [], error: null }, { data: [], error: null }]
    expect(await claimGiftCard(row)).toBe('taken')
    expect(calls.filter(c => c.method === 'eq').map(c => c.args)).toEqual([['program', 'saadaa_sagun'], ['order_gid', row.order_gid], ['status', 'failed']])
    results['gift_card_orders.select'] = [{ data: [], error: null }, { data: [{ id: 'g1' }], error: null }]
    expect(await claimGiftCard(row)).toBe('claimed')
  })

  it("tells 'off' from 'error'", async () => {
    results['gift_card_orders.select'] = { data: null, error: { message: 'db down' } }
    expect(await claimGiftCard(row)).toBe('error')
    process.env.LISTER_DB_WRITE = '0'
    expect(await claimGiftCard(row)).toBe('off')
    expect(await updateGiftCardOrder('saadaa_sagun', 'o', { status: 'issued' })).toBeNull()
  })
})
