import { offerFor } from '../bundles'
import { isBundleDraftShape, validateBundleDraft } from '../bundle-workspace'

const legacy = () => ({
  source: 'combo_config' as const,
  title: 'Pick Any 3 Men Cotton Pant',
  slotCount: 3,
  price: '2499',
  compareAtPrice: '4999',
  slots: [1, 2, 3].map(index => ({
    index,
    choices: [
      { color: 'Grey', handle: 'men-grey-cotton-pant' },
      { color: 'Black', handle: 'men-black-cotton-pant' },
    ],
  })),
})

const family = () => ({
  source: 'combo_family' as const,
  title: 'Pick Any 6 Women Airy Linen Kurta',
  slotCount: 6,
  styleCode: ' sdask ',
  price: '3999',
  compareAtPrice: '',
})

describe('validateBundleDraft', () => {
  it('rejects malformed saved drafts before rendering nested choices', () => {
    expect(isBundleDraftShape(legacy())).toBe(true)
    expect(isBundleDraftShape({ ...legacy(), slots: [{ index: 1, choices: [null] }] })).toBe(false)
    expect(isBundleDraftShape({ ...legacy(), slots: 'broken' })).toBe(false)
  })
  it('accepts complete legacy slots without needing or changing existing offer mapping', () => {
    expect(validateBundleDraft(legacy())).toEqual({ valid: true, errors: {} })
    expect(offerFor({ offerId: '', themeOfferId: 'FBT-EXISTING' })).toEqual({
      id: 'FBT-EXISTING', source: 'theme',
    })
  })

  it('requires contiguous populated legacy slots matching pack size', () => {
    expect(validateBundleDraft({ ...legacy(), slots: legacy().slots.slice(0, 1) }).errors.slots).toBeTruthy()
    expect(validateBundleDraft({ ...legacy(), slots: [
      legacy().slots[0], { ...legacy().slots[1], index: 3 }, legacy().slots[2],
    ] }).errors.slots).toBeTruthy()
  })

  it('rejects blank and duplicate choices within one legacy slot', () => {
    const blank = legacy()
    blank.slots[0].choices[0].color = ' '
    expect(validateBundleDraft(blank).errors['slots.0.choices.0.color']).toBeTruthy()

    const missingHandle = legacy()
    missingHandle.slots[0].choices[0].handle = ' '
    expect(validateBundleDraft(missingHandle).errors['slots.0.choices.0.handle']).toBeTruthy()

    const duplicate = legacy()
    duplicate.slots[0].choices[1].handle = ' MEN-GREY-COTTON-PANT '
    expect(validateBundleDraft(duplicate).errors['slots.0.choices.1.handle']).toBeTruthy()
  })

  it('accepts family style codes and pack sizes 2 through 6 only', () => {
    expect(validateBundleDraft(family())).toEqual({ valid: true, errors: {} })
    expect(validateBundleDraft({ ...family(), slotCount: 2 }).valid).toBe(true)
    expect(validateBundleDraft({ ...family(), slotCount: 1 }).errors.slotCount).toBeTruthy()
    expect(validateBundleDraft({ ...family(), slotCount: 7 }).errors.slotCount).toBeTruthy()
    expect(validateBundleDraft({ ...family(), styleCode: ' ' }).errors.styleCode).toBeTruthy()
  })

  it('requires a name and a positive price, with compare-at not below price', () => {
    expect(validateBundleDraft({ ...family(), title: ' ' }).errors.title).toBeTruthy()
    expect(validateBundleDraft({ ...family(), price: '0' }).errors.price).toBeTruthy()
    expect(validateBundleDraft({ ...family(), price: '-1' }).errors.price).toBeTruthy()
    expect(validateBundleDraft({ ...family(), price: '12.345' }).errors.price).toBeTruthy()
    expect(validateBundleDraft({ ...family(), compareAtPrice: '3000' }).errors.compareAtPrice).toBeTruthy()
    expect(validateBundleDraft({ ...family(), compareAtPrice: '3999' }).valid).toBe(true)
  })
})
