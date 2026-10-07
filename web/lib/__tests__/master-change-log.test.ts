import { isSiteChange, masterRow, typeOf, pageOf, styleCodesOf } from '../master-change-log'

describe('master change log mirror', () => {
  it('skips Lister-only actions and keeps site changes', () => {
    expect(isSiteChange('Signed in')).toBe(false)
    expect(isSiteChange('Image Uploaded')).toBe(false)
    expect(isSiteChange('Size chart 12 saved as draft')).toBe(false)
    expect(isSiteChange('Home Nav — drawer menu')).toBe(true)
    expect(isSiteChange('Upload Batch Activated')).toBe(true)
  })

  it('builds a full A–U row per the shared spec', () => {
    const row = masterRow({ at: new Date('2026-10-07T09:30:00Z'), by: 'Devesh', action: 'New Color Launch Activated', details: '21 product(s) SDASK SDASK SMFRT' })
    expect(row).toHaveLength(21)
    expect(row.slice(0, 3)).toEqual(['2026-10-07', '2026-10-07', '3:00 PM'])
    expect(row[7]).toBe('Devesh')
    expect(row[13]).toBe('new_page')
    expect(row[17]).toBe('SDASK, SMFRT')
    expect(row[19]).toBe('Product Lister')
    expect(row[3]).not.toMatch(/devesh/i)
  })

  it('maps actions to type and page', () => {
    expect(typeOf('Home Nav — drawer menu')).toBe('ui_home')
    expect(pageOf('Storefront Nav — drawer menu')).toBe('Drawer menu (all pages)')
    expect(styleCodesOf('no codes here')).toEqual([])
  })
})
