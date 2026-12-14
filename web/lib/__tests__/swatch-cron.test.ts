import { GET } from '@/app/api/cron/swatch-order/route'
import { checkSwatchOrder, runSwatchOrder } from '@/lib/swatch-job'
import { istTimestamp, liveSwatchWritesEnabled } from '@/lib/swatch-timeline'

jest.mock('@/lib/swatch-job', () => ({ checkSwatchOrder: jest.fn(), runSwatchOrder: jest.fn() }))

const run = jest.mocked(runSwatchOrder)
const check = jest.mocked(checkSwatchOrder)
const original = { secret: process.env.CRON_SECRET, live: process.env.SWATCH_ORDER_LIVE, vercel: process.env.VERCEL_ENV }
const req = (headers: HeadersInit = {}) => new Request('https://lister.test/api/cron/swatch-order', { headers })

function env(name: string, value?: string) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

beforeEach(() => {
  run.mockReset()
  check.mockReset()
  process.env.CRON_SECRET = 'isolated-test-secret'
  run.mockResolvedValue({ status: 'already-recorded' })
})

afterAll(() => {
  env('CRON_SECRET', original.secret)
  env('SWATCH_ORDER_LIVE', original.live)
  env('VERCEL_ENV', original.vercel)
})

it('requires a real cron bearer even when the Vercel user agent is present', async () => {
  const response = await GET(req({ 'user-agent': 'vercel-cron/1.0', 'x-cron-key': 'isolated-test-secret' }))
  expect(response.status).toBe(401)
  expect(run).not.toHaveBeenCalled()
})

it('fails closed if the cron secret is absent', async () => {
  delete process.env.CRON_SECRET
  expect((await GET(req({ authorization: 'Bearer undefined' }))).status).toBe(401)
  expect(run).not.toHaveBeenCalled()
})

it('accepts the authorized midnight trigger', async () => {
  const response = await GET(req({ authorization: 'Bearer isolated-test-secret' }))
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'already-recorded' })
  expect(run).toHaveBeenCalledTimes(1)
})

it('normalizes the daily run key at midnight in India', () => {
  expect(istTimestamp(new Date('2026-12-12T18:29:59Z'))).toBe('2026-12-12T23:59:59+05:30')
  expect(istTimestamp(new Date('2026-12-12T18:30:00Z'))).toBe('2026-12-13T00:00:00+05:30')
})

it('enables live Shopify writes only on an explicitly enabled production deployment', () => {
  env('SWATCH_ORDER_LIVE', '1')
  env('VERCEL_ENV', 'preview')
  expect(liveSwatchWritesEnabled()).toBe(false)
  env('VERCEL_ENV', 'production')
  expect(liveSwatchWritesEnabled()).toBe(true)
  env('SWATCH_ORDER_LIVE')
  expect(liveSwatchWritesEnabled()).toBe(false)
})

it('invokes only the read-only check when explicitly selected', async () => {
  check.mockResolvedValue({ status: 'checked', families: 4, planned: 3, skipped: 1 })
  const response = await GET(new Request('https://lister.test/api/cron/swatch-order?check=1', {
    headers: { authorization: 'Bearer isolated-test-secret' },
  }))
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'checked', families: 4, planned: 3, skipped: 1 })
  expect(check).toHaveBeenCalledTimes(1)
  expect(run).not.toHaveBeenCalled()
})

it('rejects an invalid check flag rather than running the live job', async () => {
  const response = await GET(new Request('https://lister.test/api/cron/swatch-order?check=0', {
    headers: { authorization: 'Bearer isolated-test-secret' },
  }))
  expect(response.status).toBe(400)
  expect(check).not.toHaveBeenCalled()
  expect(run).not.toHaveBeenCalled()
})
