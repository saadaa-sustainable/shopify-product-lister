import {
  bundleTags,
  colourFromTitle,
  fieldsFromSlots,
  handlesOf,
  parseChoices,
  serialiseChoices,
  slotCountTabs,
  slotsFromFields,
  type Bundle,
} from '../bundles'

// Shapes taken from real combo_config metaobjects in the store, including the
// "Coffe Brown" typo — merchandising edits these by hand, so the parser has to
// survive whatever is actually in there.
const REAL_FIELD = [
  'White | white-solid-regular-fit-cotton-trouser',
  'Black | black-solid-regular-fit-cotton-trouser',
  'Coffe Brown | coffee-brown-solid-regular-fit-cotton-trouser',
].join('\n')

describe('parseChoices', () => {
  it('splits colour from handle on the pipe', () => {
    expect(parseChoices(REAL_FIELD)).toEqual([
      { color: 'White', handle: 'white-solid-regular-fit-cotton-trouser' },
      { color: 'Black', handle: 'black-solid-regular-fit-cotton-trouser' },
      { color: 'Coffe Brown', handle: 'coffee-brown-solid-regular-fit-cotton-trouser' },
    ])
  })

  it('treats empty, null and whitespace-only input as no choices', () => {
    expect(parseChoices('')).toEqual([])
    expect(parseChoices(null)).toEqual([])
    expect(parseChoices('   \n  \n')).toEqual([])
  })

  it('survives hand-editing: blank lines, padding, and a missing pipe', () => {
    expect(parseChoices('  White |  white-pant  \n\n\nbare-handle\n')).toEqual([
      { color: 'White', handle: 'white-pant' },
      { color: '', handle: 'bare-handle' },
    ])
  })

  it('drops a line whose handle side is empty', () => {
    expect(parseChoices('Orphan |')).toEqual([])
  })
})

describe('slotsFromFields', () => {
  it('counts only populated slots, so slot count is the N in Pick Any N', () => {
    const slots = slotsFromFields({
      color_size_1: REAL_FIELD,
      color_size_2: REAL_FIELD,
      color_size_3: '',
      color_size_4: null,
      color_size_5: '',
      color_size_6: '',
    })
    expect(slots).toHaveLength(2)
    expect(slots.map(s => s.index)).toEqual([1, 2])
  })

  it('reads the sixth slot, so Pick Any 6 is representable', () => {
    const fields: Record<string, string> = {}
    for (let i = 1; i <= 6; i++) fields[`color_size_${i}`] = REAL_FIELD
    expect(slotsFromFields(fields)).toHaveLength(6)
  })

  it('keeps a gap honest — a filled slot 5 with empty 3 and 4 still counts 3', () => {
    const slots = slotsFromFields({
      color_size_1: REAL_FIELD,
      color_size_2: REAL_FIELD,
      color_size_3: '',
      color_size_4: '',
      color_size_5: REAL_FIELD,
    })
    expect(slots.map(s => s.index)).toEqual([1, 2, 5])
  })
})

describe('handlesOf', () => {
  it('de-duplicates handles shared across slots', () => {
    const slots = slotsFromFields({ color_size_1: REAL_FIELD, color_size_2: REAL_FIELD })
    expect(handlesOf(slots)).toHaveLength(3)
  })
})

describe('slotCountTabs', () => {
  const bundle = (slotCount: number): Bundle => ({
    id: 'gid://shopify/Metaobject/1',
    handle: 'x',
    displayName: 'x',
    slots: [],
    slotCount,
    handles: [],
    parents: [],
  })

  it('always offers 2, 3, 5 and 6 even when nothing uses them', () => {
    expect(slotCountTabs([])).toEqual([2, 3, 5, 6])
  })

  it('surfaces a legacy count so old packs stay auditable', () => {
    expect(slotCountTabs([bundle(4)])).toEqual([2, 3, 4, 5, 6])
  })
})

describe('serialise round-trip', () => {
  it('re-encodes to the same text the store holds', () => {
    expect(serialiseChoices(parseChoices(REAL_FIELD))).toBe(REAL_FIELD)
  })

  it('blanks every unused slot so removing one actually clears it', () => {
    const fields = fieldsFromSlots(slotsFromFields({ color_size_1: REAL_FIELD }))
    expect(fields).toHaveLength(6)
    expect(fields[0]).toEqual({ key: 'color_size_1', value: REAL_FIELD })
    expect(fields.slice(1).every(f => f.value === '')).toBe(true)
  })
})

describe('colourFromTitle', () => {
  // Verified against the live store before being relied on.
  it('subtracts the product type from the title', () => {
    expect(colourFromTitle('Women Maroon Airy Linen V-Neck Short Kurta', 'Women Airy Linen V-Neck Short Kurta')).toBe('Maroon')
    expect(colourFromTitle('Women Olive Green Airy Linen Puff Sleeve Short Kurta', 'Women Airy Linen Puff Sleeve Short Kurta')).toBe('Olive Green')
  })

  it('collapses the double space a removed word leaves behind', () => {
    expect(colourFromTitle('Women German Grey  Airy Linen Shorts', 'Women Airy Linen Shorts')).toBe('German Grey')
  })

  it('handles Men and Unisex prefixes', () => {
    expect(colourFromTitle('Men Navy Cotton Polo', 'Men Cotton Polo')).toBe('Navy')
  })

  it('falls back to the title rather than going blank', () => {
    expect(colourFromTitle('Women Maroon Kurta', null)).toBe('Maroon Kurta')
    expect(colourFromTitle('Women Maroon Kurta', 'Completely Different Type')).toBe('Maroon Kurta')
  })

  it('never returns empty when title and type are identical', () => {
    expect(colourFromTitle('Women Airy Linen Shorts', 'Women Airy Linen Shorts')).toBe('Airy Linen Shorts')
  })
})

describe('bundleTags', () => {
  it('mirrors the tags an existing Pick Any parent carries', () => {
    expect(bundleTags(5, 'cotton pant')).toEqual([
      'BYOB',
      'pick any 5 color size combo',
      'pick any 5 cotton pant combo',
    ])
  })

  it('omits the family tag when no family is given', () => {
    expect(bundleTags(3, '  ')).toEqual(['BYOB', 'pick any 3 color size combo'])
  })
})
