import { appendBundleHistory, describeBundleChange } from '../bundle-history'
import type { BundleDraft } from '../bundle-workspace'

const family = (): Extract<BundleDraft, { source: 'combo_family' }> => ({
  source: 'combo_family', title: 'Pick Any 6 Airy Linen Kurta', slotCount: 6,
  styleCode: 'SDASK', price: '3999', compareAtPrice: '5999',
})

const legacy = (): Extract<BundleDraft, { source: 'combo_config' }> => ({
  source: 'combo_config', title: 'Pick Any 3 Cotton Pant', slotCount: 3,
  price: '2499', compareAtPrice: '4999',
  slots: [1, 2, 3].map(index => ({ index, choices: [
    { color: 'Grey', handle: 'grey-cotton-pant' },
    { color: 'Black', handle: 'black-cotton-pant' },
  ] })),
})

describe('bundle edit history', () => {
  it('describes family name, price, and product tag edits with old and new values', () => {
    const before = family()
    const after: BundleDraft = { ...before, title: 'Pick Any 6 Linen Kurta', price: '3799', styleCode: 'SDAVSK' }

    expect(describeBundleChange(before, after)).toEqual(expect.arrayContaining([
      expect.stringContaining('Pick Any 6 Airy Linen Kurta'),
      expect.stringContaining('3999'),
      expect.stringContaining('SDASK'),
    ]))
    expect(describeBundleChange(before, after).join(' ')).toContain('Pick Any 6 Linen Kurta')
    expect(describeBundleChange(before, after).join(' ')).toContain('3799')
    expect(describeBundleChange(before, after).join(' ')).toContain('SDAVSK')
  })

  it('describes legacy slot colour addition and removal', () => {
    const before = legacy()
    const after = legacy()
    if (after.source !== 'combo_config') throw new Error('Expected legacy draft')
    after.slots[0].choices = [
      { color: 'Grey', handle: 'grey-cotton-pant' },
      { color: 'Navy Blue', handle: 'navy-cotton-pant' },
    ]

    const changes = describeBundleChange(before, after).join(' ')
    expect(changes).toContain('Black')
    expect(changes).toContain('Navy Blue')
    expect(changes).toMatch(/(?:slot|colour)/i)
  })

  it('tracks a legacy colour reorder even when membership is unchanged', () => {
    const before = legacy()
    const after = legacy()
    after.slots[0].choices.reverse()
    expect(describeBundleChange(before, after).join(' ')).toContain('colour order')
  })

  it('records authenticated editor, timestamp, parent product, and before/after snapshots newest first', () => {
    const before = family()
    const after: BundleDraft = { ...before, price: '3799' }
    const first = appendBundleHistory([], {
      by: 'Editor One', at: '2026-09-19T10:00:00.000Z', parentId: 'gid://shopify/Product/1', before, after,
    })
    const second = appendBundleHistory(first, {
      by: 'Editor Two', at: '2026-09-19T11:00:00.000Z', parentId: 'gid://shopify/Product/2',
      before: after, after: { ...after, price: '3599' },
    })

    expect(second).toHaveLength(2)
    expect(second.map(entry => [entry.by, entry.at, entry.parentId])).toEqual([
      ['Editor Two', '2026-09-19T11:00:00.000Z', 'gid://shopify/Product/2'],
      ['Editor One', '2026-09-19T10:00:00.000Z', 'gid://shopify/Product/1'],
    ])
    expect(second[1].before).toEqual(before)
    expect(second[1].after).toEqual(after)
    expect(second[1].changes.join(' ')).toContain('3999')
    expect(second[1].changes.join(' ')).toContain('3799')
  })

  it('does not add history for an unchanged draft, and never truncates old edits', () => {
    const before = family()
    expect(appendBundleHistory([], {
      by: 'Editor', at: '2026-09-19T10:00:00.000Z', parentId: 'gid://shopify/Product/1',
      before, after: { ...before },
    })).toEqual([])

    let entries = appendBundleHistory([], {
      by: 'Editor', at: '2026-09-19T10:00:00.000Z', parentId: 'gid://shopify/Product/1',
      before, after: { ...before, price: '3998' },
    })
    for (let n = 1; n <= 25; n++) {
      entries = appendBundleHistory(entries, {
        by: 'Editor', at: `2026-09-19T10:${String(n).padStart(2, '0')}:00.000Z`,
        parentId: 'gid://shopify/Product/1',
        before: { ...before, price: String(4000 - n) },
        after: { ...before, price: String(3999 - n) },
      })
    }
    expect(entries).toHaveLength(26)
    expect(entries[0].at).toBe('2026-09-19T10:25:00.000Z')
    expect(entries[25].at).toBe('2026-09-19T10:00:00.000Z')
  })
})
