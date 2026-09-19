import { GET } from '../route'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import { mainTheme, readThemeFiles } from '@/lib/theme-file'

jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, opts?: { status?: number }) => ({ ...(body as object), __status: opts?.status ?? 200 }) } }))
jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn() }))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn() }))
jest.mock('@/lib/theme-file', () => ({ mainTheme: jest.fn(), readThemeFiles: jest.fn() }))

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(getSessionUser).mockResolvedValue({ name: 'Merchandiser', role: 'uploader' } as Awaited<ReturnType<typeof getSessionUser>>)
})

it('rejects graphic role before reading Shopify bundles', async () => {
  jest.mocked(getSessionUser).mockResolvedValueOnce({ name: 'Designer', role: 'graphic' } as Awaited<ReturnType<typeof getSessionUser>>)
  const result = await GET() as unknown as { __status: number }
  expect(result.__status).toBe(403)
  expect(clientFromEnv).not.toHaveBeenCalled()
  expect(mainTheme).not.toHaveBeenCalled()
})

const parent = (id: string, handle: string) => ({
  referencer: {
    __typename: 'Product', id, handle, title: handle, status: 'ACTIVE',
    templateSuffix: 'pick-any-5-color-size', featuredImage: null, offer: null,
  },
})

const node = (id: string, handle: string, fields: { key: string; value: string }[]) => ({
  id, handle, displayName: handle, fields,
  referencedBy: { pageInfo: { hasNextPage: false }, nodes: [parent(`gid://shopify/Product/${id}`, handle)] },
})

it('lists legacy and family bundles without dropping legacy theme offer mapping', async () => {
  const graphql = jest.fn((_query: string, variables: { type: string }) => Promise.resolve({
    metaobjects: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: variables.type === 'combo_config'
        ? [node('1', 'pick-any-3-pant', [
          { key: 'color_size_1', value: 'Black | black-pant' },
          { key: 'color_size_2', value: 'Black | black-pant' },
          { key: 'color_size_3', value: 'Black | black-pant' },
        ])]
        : [node('2', 'pick-any-5-tee', [
          { key: 'pack_size', value: '5' },
          { key: 'style_code', value: 'SUOST' },
        ])],
    },
  }))
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  jest.mocked(mainTheme).mockResolvedValue({ id: 'gid://shopify/OnlineStoreTheme/1' } as Awaited<ReturnType<typeof mainTheme>>)
  jest.mocked(readThemeFiles).mockResolvedValue(new Map([[
    'templates/product.pick-any-5-color-size.json',
    String.raw`{"liquid":"const offerIdMap = {\"pick-any-3-pant\":\"FBT-123\"};"}`,
  ]]))

  const result = await GET() as unknown as { bundles: Array<{ source: string; slotCount: number; styleCode?: string; parents: Array<{ themeOfferId: string }> }> }
  expect(graphql.mock.calls.map(([, variables]) => variables.type)).toEqual(['combo_config', 'combo_family'])
  expect(result.bundles).toEqual(expect.arrayContaining([
    expect.objectContaining({ source: 'combo_config', slotCount: 3, themeOfferMapComplete: true, parentLinksComplete: true, parents: [expect.objectContaining({ themeOfferId: 'FBT-123' })] }),
    expect.objectContaining({ source: 'combo_family', slotCount: 5, styleCode: 'SUOST', parentLinksComplete: true, parents: [expect.objectContaining({ themeOfferId: '' })] }),
  ]))
})

it.each(['theme read fails', 'theme file missing', 'theme map cannot be parsed'])('keeps bundles but marks offer data incomplete when %s', async failure => {
  const graphql = jest.fn((_query: string, variables: { type: string }) => Promise.resolve({
    metaobjects: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: variables.type === 'combo_config' ? [node('1', 'legacy', [{ key: 'color_size_1', value: 'Black | black-pant' }])] : [],
    },
  }))
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  jest.mocked(mainTheme).mockResolvedValue({ id: 'gid://shopify/OnlineStoreTheme/1' } as Awaited<ReturnType<typeof mainTheme>>)
  if (failure === 'theme read fails') jest.mocked(readThemeFiles).mockRejectedValue(new Error('Theme unavailable'))
  else if (failure === 'theme map cannot be parsed') jest.mocked(readThemeFiles).mockResolvedValue(new Map([['templates/product.pick-any-5-color-size.json', 'const offerIdMap = {};']]))
  else jest.mocked(readThemeFiles).mockResolvedValue(new Map())

  const result = await GET() as unknown as { bundles: Array<{ themeOfferMapComplete: boolean; parents: Array<{ themeOfferId: string }> }> }
  expect(result.bundles).toHaveLength(1)
  expect(result.bundles[0]).toEqual(expect.objectContaining({ themeOfferMapComplete: false, parents: [expect.objectContaining({ themeOfferId: '' })] }))
})

it('marks parent links incomplete when Shopify has more references than the first page', async () => {
  const truncated = { ...node('1', 'legacy', []), referencedBy: { pageInfo: { hasNextPage: true }, nodes: [] } }
  const graphql = jest.fn((_query: string, variables: { type: string }) => Promise.resolve({
    metaobjects: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: variables.type === 'combo_config' ? [truncated] : [],
    },
  }))
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  jest.mocked(mainTheme).mockResolvedValue({ id: 'gid://shopify/OnlineStoreTheme/1' } as Awaited<ReturnType<typeof mainTheme>>)
  jest.mocked(readThemeFiles).mockResolvedValue(new Map([['templates/product.pick-any-5-color-size.json', '{}']]))

  const result = await GET() as unknown as { bundles: Array<{ parentLinksComplete: boolean; parents: unknown[] }> }
  expect(result.bundles[0]).toEqual(expect.objectContaining({ parentLinksComplete: false, parents: [] }))
  expect(graphql.mock.calls[0][0]).toMatch(/referencedBy\(first:\s*30\)\s*\{\s*pageInfo\s*\{\s*hasNextPage\s*\}/)
})
