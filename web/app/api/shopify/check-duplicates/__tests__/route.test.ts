import { findConflicts } from '../conflict-checker'

describe('findConflicts', () => {
  it('returns empty array when no existing products match', () => {
    const existing: Array<{ sku: string; productTitle: string }> = []
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: ['SDCPBL_XS', 'SDCPBL_S'] }],
      existing,
      [],
    )
    expect(conflicts).toEqual([])
  })

  it('detects conflict when title AND sku both match', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'Black Cotton Pant' }]
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: ['SDCPBL_XS', 'SDCPBL_S'] }],
      existing,
      ['Black Cotton Pant'],
    )
    expect(conflicts).toEqual([
      { title: 'Black Cotton Pant', conflictingSku: 'SDCPBL_XS', reason: 'sku_and_title' },
    ])
  })

  it('flags title-only match when sku not found in variants', () => {
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: ['SDCPBL_XS'] }],
      [],
      ['Black Cotton Pant'],
    )
    expect(conflicts).toEqual([
      { title: 'Black Cotton Pant', conflictingSku: '', reason: 'title_only' },
    ])
  })

  it('does NOT flag when title matches but sku differs and no title-only list', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'Different Product' }]
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: ['SDCPBL_XS'] }],
      existing,
      [],
    )
    expect(conflicts).toEqual([])
  })

  it('does NOT flag when sku matches but title differs (no title in existingTitles)', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'Black Cotton Pant' }]
    const conflicts = findConflicts(
      [{ title: 'White Cotton Pant', skus: ['SDCPBL_XS'] }],
      existing,
      [],
    )
    expect(conflicts).toEqual([])
  })

  it('handles multiple products with multiple skus', () => {
    const existing = [
      { sku: 'SDCPBL_XS', productTitle: 'Black Cotton Pant' },
      { sku: 'SDCWHT_M', productTitle: 'White Shirt' },
    ]
    const conflicts = findConflicts(
      [
        { title: 'Black Cotton Pant', skus: ['SDCPBL_XS', 'SDCPBL_S'] },
        { title: 'White Shirt', skus: ['SDCWHT_M', 'SDCWHT_L'] },
      ],
      existing,
      ['Black Cotton Pant', 'White Shirt'],
    )
    expect(conflicts).toEqual([
      { title: 'Black Cotton Pant', conflictingSku: 'SDCPBL_XS', reason: 'sku_and_title' },
      { title: 'White Shirt', conflictingSku: 'SDCWHT_M', reason: 'sku_and_title' },
    ])
  })

  it('is case-insensitive for title matching', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'BLACK COTTON PANT' }]
    const conflicts = findConflicts(
      [{ title: 'black cotton pant', skus: ['SDCPBL_XS'] }],
      existing,
      ['BLACK COTTON PANT'],
    )
    expect(conflicts).toEqual([
      { title: 'black cotton pant', conflictingSku: 'SDCPBL_XS', reason: 'sku_and_title' },
    ])
  })

  it('handles empty skus array — falls through to title-only check', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'Black Cotton Pant' }]
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: [] }],
      existing,
      ['Black Cotton Pant'],
    )
    expect(conflicts).toEqual([
      { title: 'Black Cotton Pant', conflictingSku: '', reason: 'title_only' },
    ])
  })
})
