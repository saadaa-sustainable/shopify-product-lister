import { GET } from '../route'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, opts?: { status?: number }) => ({ ...(body as object), __status: opts?.status ?? 200 }) } }))
jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn() }))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn() }))

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(getSessionUser).mockResolvedValue({ name: 'Merchandiser', role: 'uploader' } as Awaited<ReturnType<typeof getSessionUser>>)
})

it('rejects graphic role before searching Shopify products', async () => {
  jest.mocked(getSessionUser).mockResolvedValueOnce({ name: 'Designer', role: 'graphic' } as Awaited<ReturnType<typeof getSessionUser>>)
  const result = await GET({ nextUrl: new URL('https://example.test/api/shopify/bundles/source?q=linen') } as Parameters<typeof GET>[0]) as unknown as { __status: number }
  expect(result.__status).toBe(403)
  expect(clientFromEnv).not.toHaveBeenCalled()
})

it('keeps search operators inside title text', async () => {
  const graphql = jest.fn().mockResolvedValue({ products: {
    pageInfo: { hasNextPage: false },
    nodes: [
      { handle: 'active-shirt', title: 'Women Active Shirt', status: 'ACTIVE', productType: 'Women Shirt', templateSuffix: null, totalInventory: 4, tags: ['SDABC'], featuredImage: null },
      { handle: 'draft-shirt', title: 'Women Draft Shirt', status: 'DRAFT', productType: 'Women Shirt', templateSuffix: null, totalInventory: 4, tags: ['SDABC'], featuredImage: null },
    ],
  } })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)

  const result = await GET({ nextUrl: new URL('https://example.test/api/shopify/bundles/source?q=linen%20OR%20status%3Adraft') } as Parameters<typeof GET>[0]) as unknown as { products: { handle: string }[] }
  const query = graphql.mock.calls[0][1].q as string
  const outsideQuotes = query.replace(/"(?:\\.|[^"\\])*"/g, '""')
  expect(outsideQuotes).not.toMatch(/\bOR\s+status:draft\b/i)
})

it('independently excludes draft products even if Shopify returns them', async () => {
  const graphql = jest.fn().mockResolvedValue({ products: {
    pageInfo: { hasNextPage: false },
    nodes: [
      { handle: 'active-shirt', title: 'Women Active Shirt', status: 'ACTIVE', productType: 'Women Shirt', templateSuffix: null, totalInventory: 4, tags: ['SDABC'], featuredImage: null },
      { handle: 'draft-shirt', title: 'Women Draft Shirt', status: 'DRAFT', productType: 'Women Shirt', templateSuffix: null, totalInventory: 4, tags: ['SDABC'], featuredImage: null },
    ],
  } })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)

  const result = await GET({ nextUrl: new URL('https://example.test/api/shopify/bundles/source?q=linen') } as Parameters<typeof GET>[0]) as unknown as { products: { handle: string }[] }
  expect(result.products.map(p => p.handle)).toEqual(['active-shirt'])
})

it('flags a capped product lookup as incomplete instead of presenting it as the whole family', async () => {
  const graphql = jest.fn().mockResolvedValue({
    products: {
      pageInfo: { hasNextPage: true },
      nodes: [{ handle: 'black-shirt', title: 'Women Black Shirt', status: 'ACTIVE', productType: 'Women Shirt', templateSuffix: null, totalInventory: 4, tags: ['SDABC'], featuredImage: null }],
    },
  })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  const result = await GET({ nextUrl: new URL('https://example.test/api/shopify/bundles/source?tag=SDABC') } as Parameters<typeof GET>[0]) as unknown as { products: unknown[]; incomplete: boolean }
  expect(result.products).toHaveLength(1)
  expect(result.incomplete).toBe(true)
  expect(graphql.mock.calls[0][0]).toMatch(/pageInfo\s*\{\s*hasNextPage\s*\}/)
})
