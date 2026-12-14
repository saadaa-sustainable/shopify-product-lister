import { GET } from '@/app/api/swatch-order/route'
import { getSessionUser } from '@/lib/auth'
import { checkSwatchOrder } from '@/lib/swatch-job'
import { liveSwatchWritesEnabled, swatchTimeline } from '@/lib/swatch-timeline'

jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn() }))
jest.mock('@/lib/swatch-job', () => ({ checkSwatchOrder: jest.fn() }))
jest.mock('@/lib/swatch-sheet', () => ({ SWATCH_SHEET_URL: 'https://example.test/sheet' }))
jest.mock('@/lib/swatch-timeline', () => ({ liveSwatchWritesEnabled: jest.fn(), swatchTimeline: jest.fn() }))

const request = (query = '?check=1', headers: HeadersInit = {}) => new Request('https://lister.test/api/swatch-order' + query, { headers })
const session = (role: string) => ({ role }) as NonNullable<Awaited<ReturnType<typeof getSessionUser>>>

beforeEach(() => {
  jest.resetAllMocks()
  jest.mocked(getSessionUser).mockResolvedValue(session('admin'))
  jest.mocked(liveSwatchWritesEnabled).mockReturnValue(false)
  jest.mocked(checkSwatchOrder).mockResolvedValue({ status: 'checked', families: 7, planned: 4, skipped: 1 })
})

it('checks only with an admin session in Preview', async () => {
  const res = await GET(request())
  expect(res.status).toBe(200)
  expect(res.headers.get('cache-control')).toBe('private, no-store')
  expect(await res.json()).toEqual({ status: 'checked', families: 7, planned: 4, skipped: 1, liveEnabled: false })
  expect(checkSwatchOrder).toHaveBeenCalledTimes(1)
  expect(swatchTimeline).not.toHaveBeenCalled()
})

it('blocks missing sessions, uploader checks, cross-site requests, invalid flags, and Live mode', async () => {
  jest.mocked(getSessionUser).mockResolvedValueOnce(null)
  expect((await GET(request())).status).toBe(401)
  jest.mocked(getSessionUser).mockResolvedValueOnce(session('uploader'))
  expect((await GET(request())).status).toBe(403)
  expect((await GET(request('?check=1', { 'sec-fetch-site': 'cross-site' }))).status).toBe(403)
  expect((await GET(request('?check=0'))).status).toBe(400)
  jest.mocked(liveSwatchWritesEnabled).mockReturnValue(true)
  expect((await GET(request())).status).toBe(409)
  expect(checkSwatchOrder).not.toHaveBeenCalled()
})
