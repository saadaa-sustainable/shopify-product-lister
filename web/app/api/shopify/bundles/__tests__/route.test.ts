import { GET } from '../route'
import { clientFromEnv } from '@/lib/shopify-client'
import { mainTheme, readThemeFiles } from '@/lib/theme-file'

jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown) => body } }))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn() }))
jest.mock('@/lib/theme-file', () => ({ mainTheme: jest.fn(), readThemeFiles: jest.fn() }))

const parent = (id: string, handle: string) => ({
  referencer: {
    __typename: 'Product', id, handle, title: handle, status: 'ACTIVE',
    templateSuffix: 'pick-any-5-color-size', featuredImage: null, offer: null,
  },
})

const node = (id: string, handle: string, fields: { key: string; value: string }[]) => ({
  id, handle, displayName: handle, fields,
  referencedBy: { nodes: [parent(`gid://shopify/Product/${id}`, handle)] },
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
    expect.objectContaining({ source: 'combo_config', slotCount: 3, parents: [expect.objectContaining({ themeOfferId: 'FBT-123' })] }),
    expect.objectContaining({ source: 'combo_family', slotCount: 5, styleCode: 'SUOST', parents: [expect.objectContaining({ themeOfferId: '' })] }),
  ]))
})
