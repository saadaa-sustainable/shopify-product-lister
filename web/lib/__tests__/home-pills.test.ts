import {
  splitIndex, joinIndex, listPills, targetPills, entryFor, addCode, removeCode, classify, entryTag,
} from '../home-pills'

// Shaped like the real templates/index.json: leading banner comment, pill blocks with view flags.
const RAW = `/*
 * auto-generated
 */
${JSON.stringify({
  sections: {
    menu_a: {
      type: 'dynamic-pill-menu',
      block_order: ['p1', 'p2', 'p3', 'p4', 'p5'],
      blocks: {
        p1: { type: 'pill', settings: { title: 'Women Topwear', show_in_both: true, show_in_women: true, show_in_men: true, show_all: false, tags: 'SDAWC:NEW,SDLCT' } },
        p2: { type: 'pill', settings: { title: 'Men Bottomwear', show_in_women: true, show_in_men: true, show_all: false, tags: 'SMCP,SMCCP' } },
        p3: { type: 'pill', settings: { title: 'Top Wear', show_in_women: true, show_in_men: false, show_all: false, tags: 'SDAWC' } },
        p4: { type: 'pill', settings: { title: 'New Arrival', show_in_women: true, show_in_men: false, show_all: true, tags: 'women_home_new_arrival:NEW' } },
        p5: { type: 'pill', settings: { title: 'Best Sellers', show_in_women: true, show_in_men: false, show_all: true, tags: 'women_home_toggle_best_sellers' } },
      },
    },
    menu_off: {
      type: 'dynamic-pill-menu',
      disabled: true,
      block_order: ['p6'],
      blocks: { p6: { type: 'pill', settings: { title: 'Top Wear', show_in_women: true, show_in_men: false, show_all: false, tags: 'SDCES,SDOLD' } } },
    },
    not_a_menu: { type: 'rich-text', blocks: {} },
  },
}, null, 2)}
`

const load = () => splitIndex(RAW)

describe('splitIndex / joinIndex', () => {
  it('survives the leading banner comment round-trip', () => {
    const { banner, doc } = load()
    expect(banner).toContain('auto-generated')
    expect(splitIndex(joinIndex(banner, doc)).doc).toEqual(doc)
  })
})

describe('listPills', () => {
  it('reads pills out of pill sections only, with view-derived gender', () => {
    const pills = listPills(load().doc)
    expect(pills.map(p => p.title)).toEqual(
      ['Women Topwear', 'Men Bottomwear', 'Top Wear', 'New Arrival', 'Best Sellers', 'Top Wear'])
    expect(pills.find(p => p.title === 'Women Topwear')!.gender).toBe('both')
    expect(pills.find(p => p.title === 'Top Wear')!.gender).toBe('women')
    expect(pills.at(-1)!.sectionDisabled).toBe(true)
    expect(pills[0].codes).toEqual(['SDAWC', 'SDLCT'])
  })
})

describe('targetPills', () => {
  it('picks the explicit pill plus the matching-gender generic ones, never Best Sellers', () => {
    const titles = targetPills(listPills(load().doc), 'women', 'top').map(p => p.title)
    expect(titles).toEqual(['Women Topwear', 'Top Wear', 'New Arrival'])
  })
  it('skips pills belonging to the other gender or the other part', () => {
    const titles = targetPills(listPills(load().doc), 'men', 'bottom').map(p => p.title)
    expect(titles).toEqual(['Men Bottomwear'])   // Top Wear / New Arrival here are women-only
  })
  it('never targets a disabled section', () => {
    const hit = targetPills(listPills(load().doc), 'women', 'top')
    expect(hit.some(p => p.sectionDisabled)).toBe(false)
  })
})

describe('entryFor', () => {
  it('caps the code on a pill that expands every product per tag', () => {
    const pills = listPills(load().doc)
    expect(entryFor('SDCES', pills.find(p => p.title === 'New Arrival')!)).toBe('SDCES:NEW:::1')
    expect(entryFor('SDCES', pills.find(p => p.title === 'Top Wear')!)).toBe('SDCES:NEW')
  })
})

describe('addCode', () => {
  it('prepends to each target and leaves everything else alone', () => {
    const { doc } = load()
    const changed = addCode(doc, 'sdces', targetPills(listPills(doc), 'women', 'top'))
    expect(changed.map(p => p.title)).toEqual(['Women Topwear', 'Top Wear', 'New Arrival'])
    const after = listPills(doc)
    expect(after.find(p => p.title === 'Women Topwear')!.tags).toBe('SDCES:NEW,SDAWC:NEW,SDLCT')
    expect(after.find(p => p.title === 'New Arrival')!.tags).toBe('SDCES:NEW:::1,women_home_new_arrival:NEW')
    expect(after.find(p => p.title === 'Best Sellers')!.tags).toBe('women_home_toggle_best_sellers')
  })
  it('is idempotent — a code already present is not added twice', () => {
    const { doc } = load()
    addCode(doc, 'SDCES', targetPills(listPills(doc), 'women', 'top'))
    const second = addCode(doc, 'SDCES', targetPills(listPills(doc), 'women', 'top'))
    expect(second).toEqual([])
    expect(listPills(doc).find(p => p.title === 'Women Topwear')!.tags).toBe('SDCES:NEW,SDAWC:NEW,SDLCT')
  })
})

describe('removeCode', () => {
  it('strips the code everywhere, disabled sections included, keeping other entries intact', () => {
    const { doc } = load()
    addCode(doc, 'SDCES', targetPills(listPills(doc), 'women', 'top'))
    const changed = removeCode(doc, 'SDCES')
    expect(changed.map(p => p.title)).toEqual(['Women Topwear', 'Top Wear', 'New Arrival', 'Top Wear'])
    expect(listPills(doc).find(p => p.title === 'Women Topwear')!.tags).toBe('SDAWC:NEW,SDLCT')
    expect(listPills(doc).at(-1)!.codes).toEqual(['SDOLD'])   // the disabled section was cleaned too
  })
})

describe('entryTag / classify', () => {
  it('reads the tag out of a full entry', () => {
    expect(entryTag('SDCES:NEW:::1')).toBe('SDCES')
    expect(entryTag(' sdlp: NEW')).toBe('SDLP')
  })
  it('reads gender and part off product tags', () => {
    expect(classify(['2026', 'Women', 'Women Topwear', 'Shirts'])).toEqual({ gender: 'women', part: 'top' })
    expect(classify(['Men', 'Men Bottomwear'])).toEqual({ gender: 'men', part: 'bottom' })
    expect(classify(['Bottomwear'])).toEqual({ gender: null, part: 'bottom' })
    expect(classify(['Accessories'])).toEqual({ gender: null, part: null })
  })
})
