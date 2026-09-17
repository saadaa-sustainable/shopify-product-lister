import { appendEntry, describe as describeDiff } from '@/lib/size-chart-history'
import type { ChartTable } from '@/lib/size-charts'

const t = (waist: string): ChartTable => ({ headers: ['WAIST'], rows: { M: { WAIST: waist } } } as ChartTable)

describe('size-chart history', () => {
  it('keeps the products an apply touched, with their admin link', () => {
    const h = appendEntry({}, 'c1', { by: 'Dev', action: 'applied', changes: ['Applied to 1 product'],
      products: [{ id: 'gid://shopify/Product/9', title: 'Shorts', adminUrl: 'https://admin/9' }] })
    expect(h.c1[0].products).toEqual([{ id: 'gid://shopify/Product/9', title: 'Shorts', adminUrl: 'https://admin/9' }])
    expect(h.c1[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('omits the products key when nothing was touched', () => {
    const h = appendEntry({}, 'c1', { by: 'Dev', action: 'published', before: t('30'), after: t('31') })
    expect('products' in h.c1[0]).toBe(false)
    expect(h.c1[0].changes).toEqual(['M · WAIST: 30 → 31'])
  })

  it('describes a cell edit as before → after', () => {
    expect(describeDiff(t('30'), t('32'))).toEqual(['M · WAIST: 30 → 32'])
  })
})
