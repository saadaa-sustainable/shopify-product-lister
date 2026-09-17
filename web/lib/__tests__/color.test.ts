import { colorGroup, rgbToHex, COLOR_GROUP_NAMES } from '../color'

describe('colorGroup', () => {
  it('files shades by name before hue', () => {
    // Rose Taupe is pinkish-beige; the name decides, and Pink is listed before Neutral.
    expect(colorGroup('Rose Taupe', 'rgb(202,148,148)')).toBe('Pink')
    expect(colorGroup('Taupe', 'rgb(204,180,152)')).toBe('Neutral')
    expect(colorGroup('Brinjal', 'rgb(79,60,66)')).toBe('Purple')
    expect(colorGroup('Jade', 'rgb(102,111,81)')).toBe('Green')
    expect(colorGroup('English Blue', 'rgb(125,137,151)')).toBe('Blue')
  })

  it('falls back to hue when the name says nothing', () => {
    expect(colorGroup('Zephyr', 'rgb(60,80,140)')).toBe('Blue')
    expect(colorGroup('Zephyr', 'rgb(12,12,12)')).toBe('Black')
    expect(colorGroup('Zephyr', 'rgb(238,238,235)')).toBe('White')
  })

  it('only ever returns a storefront group, or null for junk', () => {
    expect(colorGroup('Zephyr', 'not a colour')).toBeNull()
    for (const v of ['rgb(1,2,3)', 'rgb(250,250,250)', 'rgb(128,128,128)', 'rgb(200,120,40)']) {
      const g = colorGroup('Zephyr', v)
      expect(g && COLOR_GROUP_NAMES.has(g)).toBe(true)
    }
  })

  it('parses rgb into hex', () => {
    expect(rgbToHex('rgb(161,42,44)')).toBe('#A12A2C')
  })
})
