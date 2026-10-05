import { buildShopifyQuery, validateProductSearchFilters } from '@/lib/product-search-query'

const tagEquals = (value: string) => ({
  field: 'tag' as const,
  operator: 'equals' as const,
  value,
})

describe('buildShopifyQuery', () => {
  it('represents all and any filter matching', () => {
    const filters = [tagEquals('SMCP'), tagEquals('Core range')]

    expect(buildShopifyQuery(filters, false)).toBe('tag:"SMCP" AND tag:"Core range"')
    expect(buildShopifyQuery(filters, true)).toBe('(tag:"SMCP" OR tag:"Core range")')
  })

  it('escapes Shopify search syntax characters in user values', () => {
    expect(buildShopifyQuery([tagEquals('cotton:"men"\\(core)')], false))
      .toBe(String.raw`tag:"cotton\:\"men\"\\\(core\)"`)
  })

  it('rejects invalid or oversized filter input', () => {
    expect(validateProductSearchFilters([tagEquals('SMCP')])).toBeNull()
    expect(validateProductSearchFilters([{ field: 'handle', operator: 'equals', value: 'x' }])).toMatch(/field/i)
    expect(validateProductSearchFilters([tagEquals('x'.repeat(201))])).toMatch(/200/)
    expect(validateProductSearchFilters(Array.from({ length: 11 }, () => tagEquals('x')))).toMatch(/10/)
  })
})
