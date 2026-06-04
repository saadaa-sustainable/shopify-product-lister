import { buildProductPayload } from '@/lib/product-payload'
import { getBrand } from '@/lib/brands'
import type { ProductRow } from '@/context/wizard'

const saadaa = getBrand('saadaa')
const weave  = getBrand('weave')

describe('buildProductPayload — saadaa single option (parity)', () => {
  it('builds one variant per size with the generated sku map', () => {
    const row: ProductRow = { product_name: 'Tee', option_name: 'Size', option_values: 'S,M', base_price: '999' }
    const p = buildProductPayload(row, 'Tops', ['tag'], saadaa, { S: 'SD_S', M: 'SD_M' })
    expect(p.options).toEqual([{ name: 'Size', values: ['S', 'M'] }])
    expect(p.variants.map(v => v.sku)).toEqual(['SD_S', 'SD_M'])
    expect(p.variants[0].option1).toBe('S')
    expect(p.variants[0].option2).toBeUndefined()
  })
})

describe('buildProductPayload — weave size+fabric, manual single sku', () => {
  const row: ProductRow = {
    product_name: 'Kaftan', option1_name: 'Size', option1_values: 'XS,S,M',
    option2_name: 'Fabric', option2_values: 'Cotton Flex',
    base_price: '1399', sku: 'WE-WB-007-WHITE', description: 'Simply cotton.',
  }
  const p = buildProductPayload(row, 'Dresses', ['kaftan'], weave, {})
  it('creates the Size × Fabric matrix', () => {
    expect(p.options).toEqual([
      { name: 'Size', values: ['XS', 'S', 'M'] },
      { name: 'Fabric', values: ['Cotton Flex'] },
    ])
    expect(p.variants).toHaveLength(3)
    expect(p.variants.map(v => [v.option1, v.option2])).toEqual([
      ['XS', 'Cotton Flex'], ['S', 'Cotton Flex'], ['M', 'Cotton Flex'],
    ])
  })
  it('applies the SAME manual sku to every variant (no size suffix)', () => {
    expect(p.variants.every(v => v.sku === 'WE-WB-007-WHITE')).toBe(true)
  })
  it('appends the weave description footer', () => {
    expect(p.body_html).toContain('Simply cotton.')
    expect(p.body_html).toContain('+91-9660120003')
    expect(p.body_html).toContain('weavebyshubhkari@gmail.com')
  })
})
