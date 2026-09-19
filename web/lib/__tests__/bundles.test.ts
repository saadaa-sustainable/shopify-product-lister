import {
  bundleReadiness,
  bundleTags,
  colourFromTitle,
  fieldsFromSlots,
  isSellable,
  offerFor,
  parseThemeOfferMap,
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
    source: 'combo_config',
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

describe('parseThemeOfferMap', () => {
  // Shape of the real template: the map lives in a JSON-escaped Liquid string.
  const TEMPLATE = String.raw`{"liquid": "  const offerIdMap = {\n    \"pick-any-5-women-cotton-pant\": \"FBT-565646\",\n    \"pick-any-3-women-viscose-pleated-top-1\": \"FBT-913798\"\n  };\n  const other = \"FBT-999999\";"}`

  it('pulls the handle to offer pairs out of the escaped liquid', () => {
    expect(parseThemeOfferMap(TEMPLATE)).toEqual({
      'pick-any-5-women-cotton-pant': 'FBT-565646',
      'pick-any-3-women-viscose-pleated-top-1': 'FBT-913798',
    })
  })

  it('stops at the end of the map so a later FBT reference cannot leak in', () => {
    expect(Object.values(parseThemeOfferMap(TEMPLATE))).not.toContain('FBT-999999')
  })

  it('returns nothing rather than throwing when the map is absent', () => {
    expect(parseThemeOfferMap('{"liquid":"no map here"}')).toEqual({})
    expect(parseThemeOfferMap('')).toEqual({})
  })
})

describe('offerFor / isSellable', () => {
  const parent = (offerId: string, themeOfferId: string) => ({
    id: 'gid://shopify/Product/1', handle: 'h', title: 't', status: 'ACTIVE',
    templateSuffix: 'pick-any-5-color-size', image: null, offerId, themeOfferId,
  })

  it('prefers the metafield over the theme map', () => {
    expect(offerFor(parent('FBT-NEW', 'FBT-OLD'))).toEqual({ id: 'FBT-NEW', source: 'metafield' })
  })

  it('falls back to the theme map — the 58 live bundles are configured there', () => {
    expect(offerFor(parent('', 'FBT-OLD'))).toEqual({ id: 'FBT-OLD', source: 'theme' })
  })

  it('reports none only when neither source has one', () => {
    expect(offerFor(parent('', ''))).toEqual({ id: '', source: 'none' })
  })

  it('counts a theme-mapped bundle as sellable', () => {
    const slots = [1, 2, 3].map(index => ({ index, choices: [{ color: 'Black', handle: 'black-pant' }] }))
    const bundle = { id: '1', handle: 'h', displayName: 'd', source: 'combo_config' as const, slots, slotCount: 3, handles: [], parents: [parent('', 'FBT-OLD')] }
    expect(isSellable(bundle)).toBe(true)
    expect(isSellable({ ...bundle, parents: [parent('', '')] })).toBe(false)
    expect(isSellable({ ...bundle, parents: [] })).toBe(false)
    expect(isSellable({ ...bundle, parents: [{ ...parent('', 'FBT-OLD'), status: 'DRAFT' }] })).toBe(false)
    expect(isSellable({ ...bundle, slotCount: 0 })).toBe(false)
    expect(isSellable({ ...bundle, slots: [slots[0], slots[2]], slotCount: 2 })).toBe(false)
    expect(isSellable({ ...bundle, parents: [{ ...parent('', 'FBT-OLD'), title: 'Pick Any 4 Pant' }] })).toBe(false)
  })

  it('does not require an offer ID for an active combo_family parent', () => {
    const bundle = { id: '2', handle: 'family', displayName: 'Family', slots: [], slotCount: 5, handles: [], parents: [parent('', '')], source: 'combo_family' as const, styleCode: 'SUOST' }
    expect(isSellable(bundle)).toBe(true)
    expect(isSellable({ ...bundle, parents: [{ ...parent('', ''), status: 'DRAFT' }] })).toBe(false)
    expect(isSellable({ ...bundle, parents: [] })).toBe(false)
    expect(isSellable({ ...bundle, styleCode: '' })).toBe(false)
    expect(isSellable({ ...bundle, slotCount: 0 })).toBe(false)
  })
})

describe('bundleReadiness', () => {
  const parent = (offerId: string, status = 'ACTIVE') => ({
    id: 'gid://shopify/Product/1', handle: 'h', title: 't', status,
    templateSuffix: 'pick-any-5-color-size', image: null, offerId, themeOfferId: '',
  })
  const legacy: Bundle = {
    id: '1', handle: 'h', displayName: 'Legacy', source: 'combo_config',
    slots: [1, 2, 3].map(index => ({ index, choices: [{ color: 'Black', handle: 'black-pant' }] })),
    slotCount: 3, handles: [], parents: [parent('')],
  }

  it('separates confirmed missing offer from unavailable theme map', () => {
    expect(bundleReadiness(legacy)).toBe('needs-attention')
    expect(bundleReadiness({ ...legacy, themeOfferMapComplete: false })).toBe('unknown')
    expect(bundleReadiness({ ...legacy, themeOfferMapComplete: false, parents: [parent('FBT-123')] })).toBe('ready')
  })

  it('does not count a draft legacy product as ready, even with an offer ID', () => {
    expect(bundleReadiness({ ...legacy, parents: [parent('FBT-123', 'DRAFT')] })).toBe('needs-attention')
  })

  it('does not claim there is no bundle product when parent links are truncated', () => {
    expect(bundleReadiness({ ...legacy, parents: [], parentLinksComplete: false })).toBe('unknown')
    expect(bundleReadiness({ ...legacy, parents: [parent('FBT-123')], parentLinksComplete: false })).toBe('unknown')
    expect(bundleReadiness({ ...legacy, parents: [] })).toBe('needs-attention')
  })

  it('checks family configuration without requiring a FlyBundles offer', () => {
    const family: Bundle = { ...legacy, source: 'combo_family', styleCode: 'SUOST', slotCount: 5, parents: [parent('')] }
    expect(bundleReadiness(family)).toBe('ready')
    expect(bundleReadiness({ ...family, styleCode: '' })).toBe('needs-attention')
    expect(bundleReadiness({ ...family, slotCount: 0 })).toBe('needs-attention')
  })
})
