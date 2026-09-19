import { POST } from '../route'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import { finalizeBundleEdit, recordBundleEdit } from '@/lib/bundle-history-store'

jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, opts?: { status?: number }) => ({ body, status: opts?.status ?? 200 }) } }))
jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn() }))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn() }))
jest.mock('@/lib/change-log', () => ({ logChange: jest.fn() }))
jest.mock('@/lib/bundle-history-store', () => ({ recordBundleEdit: jest.fn().mockResolvedValue(true), finalizeBundleEdit: jest.fn().mockResolvedValue(undefined) }))

const id = 'gid://shopify/Metaobject/1'
const parentId = 'gid://shopify/Product/2'
const user = { name: 'Merchandiser', role: 'uploader' }
const family = { source: 'combo_family', title: 'Pick Any 5 Women Kurta', slotCount: 5, styleCode: 'SDASK', price: '3999', compareAtPrice: '' }
const legacy = { source: 'combo_config', title: 'Pick Any 2 Men Pant', slotCount: 2, price: '1999', compareAtPrice: '', slots: [1, 2].map(index => ({ index, choices: [{ color: 'Black', handle: 'black-pant' }] })) }
const meta = (type = 'combo_family', count = 1) => ({
  id, type, fields: type === 'combo_family'
    ? [{ key: 'pack_size', value: '5' }, { key: 'style_code', value: 'SDASK' }]
    : [{ key: 'color_size_1', value: 'Black | black-pant' }, { key: 'color_size_2', value: 'Black | black-pant' }],
  referencedBy: { pageInfo: { hasNextPage: false }, nodes: Array.from({ length: count }, (_, i) => ({ referencer: {
    __typename: 'Product', id: i ? 'gid://shopify/Product/3' : parentId,
    title: type === 'combo_family' ? family.title : legacy.title, status: 'ACTIVE', templateSuffix: 'pick-any-5-color-size',
    family: type === 'combo_family' ? { value: id } : null,
    legacy: type === 'combo_config' ? { value: id } : null,
    variants: { nodes: [{ id: 'gid://shopify/ProductVariant/4', price: type === 'combo_family' ? family.price : legacy.price, compareAtPrice: null as string | null }] },
  } })) },
})
const req = (draft: unknown, extra = {}) => ({ json: async () => ({ id, parentId, draft, expected: (draft as { source?: string } | null)?.source === 'combo_config' ? legacy : family, ...extra }) }) as Parameters<typeof POST>[0]
const result = (r: unknown) => r as { body: { error?: string; changed?: string[] }; status: number }

beforeEach(() => { jest.clearAllMocks(); jest.mocked(getSessionUser).mockResolvedValue(user as Awaited<ReturnType<typeof getSessionUser>>) })

it('blocks anonymous and non-merchandising roles before Shopify access', async () => {
  jest.mocked(getSessionUser).mockResolvedValueOnce(null)
  expect(result(await POST(req(family))).status).toBe(401)
  jest.mocked(getSessionUser).mockResolvedValueOnce({ ...user, role: 'graphic' } as Awaited<ReturnType<typeof getSessionUser>>)
  expect(result(await POST(req(family))).status).toBe(403)
  expect(clientFromEnv).not.toHaveBeenCalled()
})

it('rejects malformed family tag before Shopify access', async () => {
  expect(result(await POST(req({ ...family, styleCode: 'SDASK" OR status:active' }))).status).toBe(400)
  expect(clientFromEnv).not.toHaveBeenCalled()
})

it('rejects wrong metaobject type and shared object without confirmation', async () => {
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: meta('combo_config') }).mockResolvedValueOnce({ metaobject: meta('combo_family', 2) })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  expect(result(await POST(req(family))).status).toBe(409)
  expect(result(await POST(req(family))).status).toBe(409)
  expect(graphql).toHaveBeenCalledTimes(2)
})

it('blocks family/pack changes that would leave Shopify product setup stale', async () => {
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: meta() })
  const updateMetaobject = jest.fn().mockResolvedValue({ displayName: '', userErrors: [] })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql, updateMetaobject } as unknown as ReturnType<typeof clientFromEnv>)
  expect(result(await POST(req({ ...family, styleCode: 'SDAVSK' }))).status).toBe(400)
  expect(updateMetaobject).not.toHaveBeenCalled()
  expect(graphql).toHaveBeenCalledTimes(1)
})

it('rejects linked product without exact bundle metafield', async () => {
  const shared = meta('combo_family', 2)
  shared.referencedBy.nodes[1].referencer.family = { value: 'gid://shopify/Metaobject/999' }
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: shared })
  const updateMetaobject = jest.fn()
  jest.mocked(clientFromEnv).mockReturnValue({ graphql, updateMetaobject } as unknown as ReturnType<typeof clientFromEnv>)
  const response = result(await POST(req(family, { confirmShared: true })))
  expect(response.status).toBe(409)
  expect(updateMetaobject).not.toHaveBeenCalled()
})

it('rejects stale editor snapshot before any Shopify mutation', async () => {
  const current = meta()
  current.fields[1].value = 'SDANEW'
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: current })
  const updateMetaobject = jest.fn()
  jest.mocked(clientFromEnv).mockReturnValue({ graphql, updateMetaobject } as unknown as ReturnType<typeof clientFromEnv>)
  expect(result(await POST(req({ ...family, styleCode: 'SDAVSK' }))).status).toBe(409)
  expect(graphql).toHaveBeenCalledTimes(1)
  expect(updateMetaobject).not.toHaveBeenCalled()
})

it('updates only existing legacy colour labels; no offer ID write', async () => {
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: meta('combo_config') }).mockResolvedValueOnce({ products: { nodes: [{ handle: 'black-pant', status: 'ACTIVE', templateSuffix: '' }] } })
  const updateMetaobject = jest.fn().mockResolvedValue({ displayName: '', userErrors: [] })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql, updateMetaobject } as unknown as ReturnType<typeof clientFromEnv>)
  const changed = { ...legacy, slots: legacy.slots.map(s => ({ ...s, choices: [{ color: 'Charcoal', handle: 'black-pant' }] })) }
  const saved = meta('combo_config')
  saved.fields.forEach(field => { field.value = 'Charcoal | black-pant' })
  graphql.mockReset().mockResolvedValueOnce({ metaobject: meta('combo_config') })
    .mockResolvedValueOnce({ products: { nodes: [{ handle: 'black-pant', status: 'ACTIVE', templateSuffix: '' }] } })
    .mockResolvedValueOnce({ metaobject: saved })
  expect(result(await POST(req(changed))).body.changed).toEqual(['choices'])
  const fields = updateMetaobject.mock.calls[0][1] as { key: string; value: string }[]
  expect(fields.map(f => f.key)).toEqual(['color_size_1', 'color_size_2'])
  expect(fields.some(f => f.key === 'fly_offer_id')).toBe(false)
})

it('blocks new legacy members until FlyBundles offer eligibility is reviewed', async () => {
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: meta('combo_config') })
  const updateMetaobject = jest.fn()
  jest.mocked(clientFromEnv).mockReturnValue({ graphql, updateMetaobject } as unknown as ReturnType<typeof clientFromEnv>)
  const changed = { ...legacy, slots: legacy.slots.map(s => ({ ...s, choices: [...s.choices, { color: 'Grey', handle: 'grey-pant' }] })) }
  expect(result(await POST(req(changed))).status).toBe(400)
  expect(updateMetaobject).not.toHaveBeenCalled()
})

it('blocks legacy pack-size changes while keeping existing offer ID', async () => {
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: meta('combo_config') })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  const changed = { ...legacy, slotCount: 3, slots: [...legacy.slots, { index: 3, choices: [{ color: 'Black', handle: 'black-pant' }] }] }
  expect(result(await POST(req(changed))).status).toBe(400)
  expect(graphql).toHaveBeenCalledTimes(1)
})

it('ignores harmless legacy field whitespace when checking stale edits', async () => {
  const current = meta('combo_config')
  current.fields[0].value = ' Black  | black-pant \n\n'
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: current })
    .mockResolvedValueOnce({ products: { nodes: [{ handle: 'black-pant', status: 'ACTIVE', templateSuffix: '' }] } })
  const updateMetaobject = jest.fn()
  jest.mocked(clientFromEnv).mockReturnValue({ graphql, updateMetaobject } as unknown as ReturnType<typeof clientFromEnv>)
  expect(result(await POST(req(legacy))).status).toBe(200)
  expect(updateMetaobject).not.toHaveBeenCalled()
})

it('does not write or require history for compare-at price formatting only', async () => {
  const current = meta()
  current.referencedBy.nodes[0].referencer.variants.nodes[0].compareAtPrice = '4999.00'
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: current })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  const response = result(await POST(req({ ...family, compareAtPrice: '4999' },
    { expected: { ...family, compareAtPrice: '4999.00' } })))
  expect(response.status).toBe(200)
  expect(recordBundleEdit).not.toHaveBeenCalled()
  expect(graphql).toHaveBeenCalledTimes(1)
})

it('records live pack-size drift as partial rather than a saved snapshot', async () => {
  const saved = meta()
  saved.fields[0].value = '4'
  saved.referencedBy.nodes[0].referencer.title = 'Pick Any 5 Women New Kurta'
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: meta() })
    .mockResolvedValueOnce({ productUpdate: { userErrors: [] } })
    .mockResolvedValueOnce({ metaobject: saved })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  const response = result(await POST(req({ ...family, title: 'Pick Any 5 Women New Kurta' })))
  expect(response.status).toBe(502)
  expect(finalizeBundleEdit).toHaveBeenCalledWith(expect.anything(), id, expect.any(String),
    expect.objectContaining({ slotCount: 4 }), 'partial')
})

it('reports partial product writes and does not continue to config update after price failure', async () => {
  const saved = meta()
  saved.referencedBy.nodes[0].referencer.title = 'Pick Any 5 Women New Kurta'
  const graphql = jest.fn()
    .mockResolvedValueOnce({ metaobject: meta() })
    .mockResolvedValueOnce({ productUpdate: { userErrors: [] } })
    .mockResolvedValueOnce({ productVariantsBulkUpdate: { userErrors: [{ message: 'Rejected' }] } })
    .mockResolvedValueOnce({ metaobject: saved })
  const updateMetaobject = jest.fn()
  jest.mocked(clientFromEnv).mockReturnValue({ graphql, updateMetaobject } as unknown as ReturnType<typeof clientFromEnv>)
  const response = result(await POST(req({ ...family, title: 'Pick Any 5 Women New Kurta', price: '3799' })))
  expect(response.status).toBe(502)
  expect(updateMetaobject).not.toHaveBeenCalled()
})

it('does not mutate Shopify when pending history cannot be written first', async () => {
  const graphql = jest.fn().mockResolvedValueOnce({ metaobject: meta() })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  jest.mocked(recordBundleEdit).mockRejectedValueOnce(new Error('History unavailable'))
  const response = result(await POST(req({ ...family, title: 'Pick Any 5 Women New Kurta' })))
  expect(response.status).toBe(502)
  expect(graphql).toHaveBeenCalledTimes(1)
})

it('finalizes actual partial changes after a later Shopify mutation throws', async () => {
  const saved = meta()
  saved.referencedBy.nodes[0].referencer.title = 'Pick Any 5 Women New Kurta'
  const graphql = jest.fn()
    .mockResolvedValueOnce({ metaobject: meta() })
    .mockResolvedValueOnce({ productUpdate: { userErrors: [] } })
    .mockRejectedValueOnce(new Error('Network interrupted'))
    .mockResolvedValueOnce({ metaobject: saved })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql } as unknown as ReturnType<typeof clientFromEnv>)
  const response = result(await POST(req({ ...family, title: 'Pick Any 5 Women New Kurta', price: '3799' })))
  expect(response.status).toBe(502)
  expect(finalizeBundleEdit).toHaveBeenCalledWith(expect.anything(), id, expect.any(String),
    expect.objectContaining({ title: 'Pick Any 5 Women New Kurta', price: family.price }), 'partial')
})
