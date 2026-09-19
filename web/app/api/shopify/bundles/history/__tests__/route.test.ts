import { GET } from '../route'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import { readBundleHistory } from '@/lib/bundle-history-store'

jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, opts?: { status?: number }) => ({ body, status: opts?.status ?? 200 }) } }))
jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn() }))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn() }))
jest.mock('@/lib/bundle-history-store', () => ({ readBundleHistory: jest.fn() }))

const request = (id: string) => ({ nextUrl: new URL(`https://lister.example/api/shopify/bundles/history?id=${encodeURIComponent(id)}`) }) as Parameters<typeof GET>[0]
const result = (response: unknown) => response as { status: number; body: { error?: string; entries?: unknown[] } }

beforeEach(() => jest.clearAllMocks())

it('requires merchandising session before reading Shopify', async () => {
  jest.mocked(getSessionUser).mockResolvedValueOnce(null).mockResolvedValueOnce({ name: 'Viewer', email: 'viewer@example.com', role: 'graphic' })
  expect(result(await GET(request('gid://shopify/Metaobject/1'))).status).toBe(401)
  expect(result(await GET(request('gid://shopify/Metaobject/1'))).status).toBe(403)
  expect(clientFromEnv).not.toHaveBeenCalled()
})

it('rejects invalid ID and returns records for authorised user', async () => {
  jest.mocked(getSessionUser).mockResolvedValue({ name: 'Editor', email: 'editor@example.com', role: 'uploader' })
  expect(result(await GET(request('bad-id'))).status).toBe(400)
  const client = {} as ReturnType<typeof clientFromEnv>
  jest.mocked(clientFromEnv).mockReturnValue(client)
  jest.mocked(readBundleHistory).mockResolvedValue([])
  expect(result(await GET(request('gid://shopify/Metaobject/1'))).body.entries).toEqual([])
  expect(readBundleHistory).toHaveBeenCalledWith(client, 'gid://shopify/Metaobject/1')
})
