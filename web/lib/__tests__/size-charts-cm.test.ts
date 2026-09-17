import { cmToInches, inchesToCm } from '@/lib/size-charts'

describe('cmToInches', () => {
  it('converts a vendor chart in centimetres to the inches the storefront stores', () => {
    expect(cmToInches('81')).toBe('31.9"')
    expect(cmToInches('81 - 86')).toBe('31.9" - 33.9"')
    expect(cmToInches('81cm')).toBe('31.9"')
  })
  it('leaves text without a number alone', () => {
    expect(cmToInches('Free size')).toBe('Free size')
    expect(cmToInches('')).toBe('')
  })
  it('round-trips close enough to be recognisable', () => {
    expect(inchesToCm(cmToInches('81'))).toBe('81.0')
  })
})
