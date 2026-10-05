/** Lister DB helpers against a fake Supabase client: kill switch, sha dedupe, never throwing. */

type Result = { data?: unknown; error?: { message: string } | null }
const calls: { table: string; method: string; args: unknown[] }[] = []
const results: Record<string, Result> = {}   // keyed "table.terminal", e.g. "snapshots.maybeSingle"
const upload = jest.fn()

function builder(table: string) {
  let last = ''
  const b: Record<string, unknown> = {}
  for (const m of ['insert', 'update', 'select', 'eq', 'limit', 'single', 'maybeSingle']) {
    b[m] = (...args: unknown[]) => { calls.push({ table, method: m, args }); last = m; return b }
  }
  b.then = (res: (r: Result) => unknown, rej: (e: unknown) => unknown) => {
    const r = results[`${table}.${last}`] ?? { data: null, error: null }
    return r instanceof Error ? Promise.reject(r).then(res, rej) : Promise.resolve(r).then(res, rej)
  }
  return b
}

const createClient = jest.fn(() => ({ from: builder, storage: { from: () => ({ upload }) } }))
jest.mock('@supabase/supabase-js', () => ({ createClient: (...a: unknown[]) => (createClient as jest.Mock)(...a) }))

import { finishRun, recordChange, saveSnapshot, sha256, startRun } from '../lister-db'

const ENV = { ...process.env }
beforeEach(() => {
  calls.length = 0
  for (const k of Object.keys(results)) delete results[k]
  upload.mockReset().mockResolvedValue({ error: null })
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
    expect(calls[0]).toEqual({ table: 'job_runs', method: 'insert', args: [expect.objectContaining({ job_key: 'size_charts', trigger: 'cron', parent_run_id: 'p1' })] })
    await finishRun('r1', { status: 'failed', error: 'boom', summary: { ok: false } })
    const upd = calls.find(c => c.method === 'update')!
    expect(upd.args[0]).toEqual(expect.objectContaining({ status: 'failed', error: 'boom', summary: { ok: false }, finished_at: expect.any(String) }))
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
