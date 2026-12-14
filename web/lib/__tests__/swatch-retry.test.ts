import { requireListerDb } from '@/lib/lister-db'
import { startSwatchRun, type SwatchSummary } from '@/lib/swatch-timeline'

jest.mock('@/lib/lister-db', () => ({
  requireListerDb: jest.fn(),
  stableUuid: (key: string) => key,
}))

const now = new Date('2026-12-14T06:00:00Z')
const original = 'swatch-order:2026-12-14'
const retry = `${original}:retry`
const duplicate = { error: { code: '23505' } }
const summary: SwatchSummary = {
  day: '2026-12-14', mode: 'live', products: 0, families: 0, planned: 0, changed: 0, sheetStatus: 'synced',
}

function prepare(options: {
  originalExists?: boolean
  originalStatus?: string
  originalSummary?: Partial<SwatchSummary>
  events?: { id: string }[]
  retryExists?: boolean
} = {}) {
  const insert = jest.fn()
    .mockResolvedValueOnce(options.originalExists === false ? { error: null } : duplicate)
    .mockResolvedValueOnce(options.retryExists ? duplicate : { error: null })
  const firstRun = {
    id: original, status: options.originalStatus ?? 'failed', finished_at: '2026-12-13T18:30:41Z',
    summary: { ...summary, ...options.originalSummary },
  }
  const maybeSingle = jest.fn().mockResolvedValue({ data: firstRun, error: null })
  const selectRun = jest.fn().mockReturnValue({ eq: jest.fn().mockReturnThis(), maybeSingle })
  const limit = jest.fn().mockResolvedValue({ data: options.events ?? [], error: null })
  const selectEvents = jest.fn().mockReturnValue({ eq: jest.fn().mockReturnThis(), limit })
  const from = jest.fn((table: string) => table === 'job_runs'
    ? { insert, select: selectRun } : { select: selectEvents })
  jest.mocked(requireListerDb).mockReturnValue({ from } as unknown as ReturnType<typeof requireListerDb>)
  return { insert, selectRun, selectEvents }
}

test('starts the first run with the daily ID', async () => {
  const db = prepare({ originalExists: false })
  expect(await startSwatchRun(now, 'live')).toMatchObject({ id: original })
  expect(db.insert).toHaveBeenCalledTimes(1)
  expect(db.selectRun).not.toHaveBeenCalled()
})

test('links one retry to the intact failed run', async () => {
  const db = prepare()
  expect(await startSwatchRun(now, 'live')).toMatchObject({ id: retry, summary: { retryOf: original } })
  expect(db.insert).toHaveBeenNthCalledWith(2, expect.objectContaining({
    id: retry, parent_run_id: original, trigger: 'retry', started_at: now.toISOString(),
  }))
})

test.each([
  { originalStatus: 'ok' },
  { originalStatus: 'running' },
  { originalSummary: { changed: 1 } },
  { originalSummary: { stockReadAt: '2026-12-13T18:30:26Z' } },
  { originalSummary: { planned: 1 } },
  { events: [{ id: 'recorded-event' }] },
])('blocks retry when the first run has activity or did not fail (%p)', async options => {
  const db = prepare(options)
  expect(await startSwatchRun(now, 'live')).toBeNull()
  expect(db.insert).toHaveBeenCalledTimes(1)
})

test('retains the daily guard in preview mode', async () => {
  const db = prepare()
  expect(await startSwatchRun(now, 'preview')).toBeNull()
  expect(db.selectRun).not.toHaveBeenCalled()
})

test('does not run if the stable retry ID already exists', async () => {
  const db = prepare({ retryExists: true })
  expect(await startSwatchRun(now, 'live')).toBeNull()
  expect(db.insert).toHaveBeenCalledTimes(2)
})
