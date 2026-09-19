import { POST } from '../route'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, opts?: { status?: number }) => ({ body, status: opts?.status ?? 200 }) } }))
jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn() }))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn() }))
jest.mock('@/lib/change-log', () => ({ logChange: jest.fn() }))

const req = (body: unknown) => ({ json: async () => body }) as Parameters<typeof POST>[0]
const result = (r: unknown) => r as { body: { error?: string }; status: number }

beforeEach(() => { jest.clearAllMocks() })

it('requires an authorized merchandising role before creating anything', async () => {
  jest.mocked(getSessionUser).mockResolvedValueOnce(null)
  expect(result(await POST(req({}))).status).toBe(401)
  jest.mocked(getSessionUser).mockResolvedValueOnce({ name: 'Viewer', role: 'graphic' } as Awaited<ReturnType<typeof getSessionUser>>)
  expect(result(await POST(req({}))).status).toBe(403)
  expect(clientFromEnv).not.toHaveBeenCalled()
})

it('rejects unsafe style tags and invalid compare-at prices before Shopify access', async () => {
  jest.mocked(getSessionUser).mockResolvedValue({ name: 'Merchant', role: 'uploader' } as Awaited<ReturnType<typeof getSessionUser>>)
  const base = { title: 'Pick Any 5 Kurta', slotCount: 5, styleCode: 'SDASK', price: '2999', compareAtPrice: '' }
  expect(result(await POST(req({ ...base, styleCode: 'SDASK" OR status:active' }))).status).toBe(400)
  expect(result(await POST(req({ ...base, compareAtPrice: '1000' }))).status).toBe(400)
  expect(result(await POST(req({ ...base, price: '0' }))).status).toBe(400)
  expect(clientFromEnv).not.toHaveBeenCalled()
})
