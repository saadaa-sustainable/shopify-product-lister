import { colorAbbr, extractTagPrefix, generateSkus, type SkuGenerationResult } from '../sku-generator'

describe('colorAbbr', () => {
  it('single word uses first 2 letters uppercased', () => {
    expect(colorAbbr('Black')).toBe('BL')
  })
  it('two words use first letter of each', () => {
    expect(colorAbbr('Rose Taupe')).toBe('RT')
  })
  it('three+ words use first letter of each word', () => {
    expect(colorAbbr('Light Steel Blue')).toBe('LSB')
  })
  it('handles lowercase input', () => {
    expect(colorAbbr('navy blue')).toBe('NB')
  })
})

describe('extractTagPrefix', () => {
  it('extracts SD prefix from SDCP tag', () => {
    expect(extractTagPrefix('SDCP')).toBe('SDCP')
  })
  it('finds the right tag from comma-separated list', () => {
    expect(extractTagPrefix('summer, SMJT, casual')).toBe('SMJT')
  })
  it('returns null when no SD/SM/SU tag found', () => {
    expect(extractTagPrefix('summer, casual')).toBeNull()
  })
  it('handles SU prefix', () => {
    expect(extractTagPrefix('SUCP')).toBe('SUCP')
  })
  it('handles 3-letter category code like SUOST', () => {
    expect(extractTagPrefix('summer knitwear 2026,SUOST')).toBe('SUOST')
  })
})

describe('generateSkus', () => {
  it('generates correct SKUs for multi-size product', () => {
    const result = generateSkus({
      tags: 'SDCP',
      optionValues: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      colorName: 'Black',
    })
    expect(result.skus).toEqual({
      XS: 'SDCPBL_XS',
      S:  'SDCPBL_S',
      M:  'SDCPBL_M',
      L:  'SDCPBL_L',
      XL: 'SDCPBL_XL',
      '2XL': 'SDCPBL_2XL',
    })
    expect(result.error).toBeUndefined()
  })

  it('generates correct SKUs for two-word color', () => {
    const result = generateSkus({
      tags: 'SDCP',
      optionValues: ['S', 'M'],
      colorName: 'Rose Taupe',
    })
    expect(result.skus).toEqual({ S: 'SDCPRT_S', M: 'SDCPRT_M' })
  })

  it('returns error when no matching tag', () => {
    const result = generateSkus({
      tags: 'summer, casual',
      optionValues: ['S', 'M'],
      colorName: 'Black',
    })
    expect(result.error).toMatch(/no SD\/SM\/SU tag/)
  })

  it('returns error when color is empty', () => {
    const result = generateSkus({
      tags: 'SDCP',
      optionValues: ['S', 'M'],
      colorName: '',
    })
    expect(result.error).toMatch(/cannot determine color/)
  })
})
