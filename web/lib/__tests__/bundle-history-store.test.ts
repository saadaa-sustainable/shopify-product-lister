import { finalizeBundleEdit, readBundleHistory, recordBundleEdit } from '../bundle-history-store'
import type { ShopifyClient } from '../shopify-client'
import type { BundleDraft } from '../bundle-workspace'

const id = 'gid://shopify/Metaobject/123'
const before: BundleDraft = { source: 'combo_family', title: 'Pick Any 5 Kurta', slotCount: 5,
  styleCode: 'SDASK', price: '3999', compareAtPrice: '' }
const after: BundleDraft = { ...before, price: '3799' }
const edit = { by: 'Merchandiser', email: 'merchant@example.com', parentId: 'gid://shopify/Product/456', before, after }
const read = (value: string | null, compareDigest: string | null = null) => ({ shop: {
  id: 'gid://shopify/Shop/1', metafield: value === null ? null : { value, compareDigest },
} })

it('creates per-bundle history with compare-and-set, actor and exact before/after', async () => {
  const graphql = jest.fn().mockResolvedValueOnce(read(null)).mockResolvedValueOnce({ metafieldsSet: { userErrors: [] } })
  expect(await recordBundleEdit({ graphql } as unknown as ShopifyClient, id, edit)).toBe(true)
  const input = graphql.mock.calls[1][1].metafields[0]
  expect(input).toMatchObject({ ownerId: 'gid://shopify/Shop/1', namespace: 'custom', key: 'bundle_history_123', compareDigest: null })
  expect(JSON.parse(input.value)[0]).toMatchObject({ by: edit.by, email: edit.email, parentId: edit.parentId, before, after })
})

it('rereads and retries a concurrent history edit instead of losing it', async () => {
  const older = [{ at: '2026-09-19T10:00:00Z', by: 'First', parentId: edit.parentId,
    changes: ['Name changed'], before, after: { ...before, title: 'Earlier title' } }]
  const graphql = jest.fn()
    .mockResolvedValueOnce(read(null))
    .mockResolvedValueOnce({ metafieldsSet: { userErrors: [{ code: 'STALE_OBJECT', message: 'Changed' }] } })
    .mockResolvedValueOnce(read(JSON.stringify(older), 'fresh-digest'))
    .mockResolvedValueOnce({ metafieldsSet: { userErrors: [] } })
  expect(await recordBundleEdit({ graphql } as unknown as ShopifyClient, id, edit)).toBe(true)
  const input = graphql.mock.calls[3][1].metafields[0]
  expect(input.compareDigest).toBe('fresh-digest')
  expect(JSON.parse(input.value)).toHaveLength(2)
})

it('refuses to overwrite damaged history or hide a permanent Shopify error', async () => {
  const graphql = jest.fn().mockResolvedValueOnce(read('{bad json'))
  await expect(readBundleHistory({ graphql } as unknown as ShopifyClient, id)).rejects.toThrow()
  const write = jest.fn().mockResolvedValueOnce(read(null)).mockResolvedValueOnce({ metafieldsSet: {
    userErrors: [{ code: 'INVALID_VALUE', message: 'Too long' }],
  } })
  await expect(recordBundleEdit({ graphql: write } as unknown as ShopifyClient, id, edit)).rejects.toThrow('Too long')
})

it('finalizes a pending audit with verified Shopify state', async () => {
  const pending = [{ auditId: 'edit-1', status: 'pending', at: '2026-09-19T10:00:00Z',
    by: edit.by, parentId: edit.parentId, changes: ['Selling price: ₹3999 → ₹3799'], before, after }]
  const graphql = jest.fn().mockResolvedValueOnce(read(JSON.stringify(pending), 'old-digest'))
    .mockResolvedValueOnce({ metafieldsSet: { userErrors: [] } })
  await finalizeBundleEdit({ graphql } as unknown as ShopifyClient, id, 'edit-1',
    { ...before, price: '3899' }, 'partial')
  const input = graphql.mock.calls[1][1].metafields[0]
  expect(input.compareDigest).toBe('old-digest')
  expect(JSON.parse(input.value)[0]).toMatchObject({ status: 'partial', partial: true,
    after: { price: '3899' }, changes: ['Selling price: ₹3999 → ₹3899'] })
})

it('blocks a second edit while a recent pending audit exists', async () => {
  const pending = [{ auditId: 'edit-1', status: 'pending', at: new Date().toISOString(),
    by: edit.by, parentId: edit.parentId, changes: ['Selling price changed'], before, after }]
  const graphql = jest.fn().mockResolvedValueOnce(read(JSON.stringify(pending), 'old-digest'))
  await expect(recordBundleEdit({ graphql } as unknown as ShopifyClient, id,
    { ...edit, status: 'pending' })).rejects.toThrow('Another bundle edit is in progress')
  expect(graphql).toHaveBeenCalledTimes(1)
})

it('stops safely at Shopify metafield limit without dropping any audit', async () => {
  const large = { ...before, title: 'Archived '.repeat(700) }
  const older = Array.from({ length: 12 }, (_, i) => ({ auditId: `old-${i}`,
    status: i === 0 ? 'pending' : 'saved', at: '2020-01-01T10:00:00Z', by: edit.by,
    parentId: edit.parentId, changes: ['Name changed'], before: large, after: large }))
  const graphql = jest.fn().mockResolvedValueOnce(read(JSON.stringify(older), 'old-digest'))
  await expect(recordBundleEdit({ graphql } as unknown as ShopifyClient, id,
    { ...edit, status: 'pending' })).rejects.toThrow('Bundle history is full')
  expect(graphql).toHaveBeenCalledTimes(1)
})
