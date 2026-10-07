import { taskLine } from '../nightly-view'
import { AB_TAG, abHandle, abUrls, computeAbTags, isAbHidden, originalHandleOf, planStockCopy, productUrl } from '../ab-copy'

describe('isAbHidden', () => {
  it('spots the ab-hide tag, case and spaces ignored', () => {
    expect(isAbHidden(['Fly Bundles', 'ab-hide'])).toBe(true)
    expect(isAbHidden([' AB-Hide '])).toBe(true)
    expect(isAbHidden(['Fly Bundles', 'women bottomwear'])).toBe(false)
    expect(isAbHidden([])).toBe(false)
    expect(isAbHidden(undefined)).toBe(false)
  })
})

describe('computeAbTags', () => {
  it('keeps only KEEP tags, adds ab-hide, lists the rest as removed', () => {
    const r = computeAbTags(['SDCP', 'Fly Bundles', 'women', 'Women Bottomwear', 'Badges__BEST-SELLER'])
    expect(r.keep).toEqual(['Fly Bundles', 'women'])
    expect(r.remove).toEqual(['SDCP', 'Women Bottomwear', 'Badges__BEST-SELLER'])
    expect(r.final).toEqual(['Fly Bundles', 'women', AB_TAG])
  })

  it('is case-sensitive like Shopify tags, dedupes, and never lists ab-hide as removed', () => {
    const r = computeAbTags(['Men', 'MEN', 'Men', AB_TAG])
    expect(r.keep).toEqual(['Men'])
    expect(r.remove).toEqual(['MEN'])
    expect(r.final).toEqual(['Men', AB_TAG])
  })

  it('takes a custom keep set and handles no tags', () => {
    expect(computeAbTags(['a', 'b'], ['b']).final).toEqual(['b', AB_TAG])
    expect(computeAbTags([])).toEqual({ keep: [], remove: [], final: [AB_TAG] })
  })
})

describe('handles and urls', () => {
  it('builds the -2 handle and both storefront links', () => {
    expect(abHandle('men-white-cotton-pant')).toBe('men-white-cotton-pant-2')
    expect(productUrl('x')).toBe('https://saadaa.in/products/x')
    expect(abUrls('men-white-cotton-pant')).toEqual({
      handle: 'men-white-cotton-pant',
      originalUrl: 'https://saadaa.in/products/men-white-cotton-pant',
      copyUrl: 'https://saadaa.in/products/men-white-cotton-pant-2',
    })
  })

  it('maps a copy handle back to its original', () => {
    expect(originalHandleOf('men-white-cotton-pant-2')).toBe('men-white-cotton-pant')
    expect(originalHandleOf('pack-of-3')).toBeNull()
    expect(originalHandleOf('-2')).toBeNull()
  })
})

describe('planStockCopy', () => {
  const copy = (sku: string | null, title: string, available: number) => ({ sku, title, available, inventoryItemId: `item-${title}`, locationId: title === 'L' ? null : 'loc-1' })

  it('matches by SKU, falls back to title, defaults the location, clamps negatives', () => {
    const plan = planStockCopy(
      [{ sku: 'X_S', title: 'S', available: 5 }, { sku: null, title: 'M', available: -2 }, { sku: 'X_L', title: 'L', available: 9 }],
      [copy('X_S', 'S', 0), copy(null, 'M', 0), copy('X_L', 'L', 0), copy('X_XL', 'XL', 0)],
    )
    expect(plan.quantities).toEqual([
      { inventoryItemId: 'item-S', locationId: 'loc-1', quantity: 5 },
      { inventoryItemId: 'item-M', locationId: 'loc-1', quantity: 0 },
      { inventoryItemId: 'item-L', locationId: 'gid://shopify/Location/51959562389', quantity: 9 },
    ])
    expect(plan).toMatchObject({ matched: 3, total: 4 })
  })

  it('changedOnly skips variants that already match', () => {
    const plan = planStockCopy([{ sku: 'X_S', title: 'S', available: 5 }, { sku: 'X_M', title: 'M', available: 3 }], [copy('X_S', 'S', 5), copy('X_M', 'M', 1)], true)
    expect(plan.quantities.map(q => q.inventoryItemId)).toEqual(['item-M'])
  })
})

describe('nightly line', () => {
  it('summarises an ab-stock-sync run', () => {
    expect(taskLine('nightly.ab_stock_sync', { copies: 2, updated: 3 }, 'ok')).toBe('2 A/B copies · 3 sizes updated')
    expect(taskLine('nightly.ab-stock-sync', { copies: 1, updated: 0 }, 'ok')).toBe('1 A/B copy · 0 sizes updated')
  })
})
