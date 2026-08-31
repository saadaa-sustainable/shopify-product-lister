import {
  splitSettings, joinSettings, navSection, navTree, suggestTarget, insertItem, removeItem,
  parseDrafts, upsertDraft, removeDraft, isReady, labelFromCollection, itemBlock,
  type NavDraft, type NavSection,
} from '../nav-entries'

// Shaped like the real config/settings_data.json: banner comment, one flat block_order whose
// nesting is implied by position.
const SETTINGS = `/* auto-generated */
${JSON.stringify({
  current: {
    sections: {
      'mobile-app-nav': {
        block_order: ['pw', 'sw1', 'i1', 'i2', 'sw2', 'i3', 'pm', 'sm1', 'i4', 'sm2', 'other'],
        blocks: {
          pw: { type: 'category_parent', settings: { title: 'SHOP WOMEN' } },
          sw1: { type: 'category_sub', settings: { title: 'All Tops' } },
          i1: { type: 'category_item', settings: { title: 'Pure Linen Shirt', url: 'shopify://collections/a', image: 'shopify://shop_images/a.webp', badge_text: 'NEW' } },
          i2: { type: 'category_item', settings: { title: 'Cotton Camisole', url: 'shopify://collections/b', image: '', badge_text: '' } },
          sw2: { type: 'category_sub', settings: { title: 'All Bottoms' } },
          i3: { type: 'category_item', settings: { title: 'Wide Leg Pants', url: 'shopify://collections/c', image: 'shopify://shop_images/c.webp', badge_text: '' } },
          pm: { type: 'category_parent', settings: { title: 'SHOP MEN' } },
          sm1: { type: 'category_sub', settings: { title: 'All Tops' } },
          i4: { type: 'category_item', settings: { title: 'Polo T-Shirts', url: 'shopify://collections/d', image: 'shopify://shop_images/d.webp', badge_text: '' } },
          sm2: { type: 'category_sub', settings: { title: 'All Bottoms' } },
          other: { type: 'secondary_link', settings: { title: 'RETURN & EXCHANGE' } },
        },
      },
    },
  },
}, null, 2)}
`

const load = () => splitSettings(SETTINGS)
const section = (): NavSection => navSection(load().doc)!

const draft = (over: Partial<NavDraft> = {}): NavDraft => ({
  id: 'd1', code: 'SDCES', title: 'Better Cotton Everyday Shirt',
  handle: 'women-better-cotton-everyday-shirt', imageUrl: 'https://cdn/x.webp',
  imageRef: 'shopify://shop_images/x.webp', badge: 'NEW', target: 'sw1', ...over,
})

describe('splitSettings / joinSettings', () => {
  it('survives the banner comment round-trip', () => {
    const { banner, doc } = load()
    expect(banner).toContain('auto-generated')
    expect(splitSettings(joinSettings(banner, doc)).doc).toEqual(doc)
  })
})

describe('navTree', () => {
  it('rebuilds parent › sub › items from the flat order', () => {
    const tree = navTree(section())
    expect(tree.map(n => n.path)).toEqual([
      'SHOP WOMEN › All Tops', 'SHOP WOMEN › All Bottoms', 'SHOP MEN › All Tops', 'SHOP MEN › All Bottoms',
    ])
    expect(tree[0].items.map(i => i.title)).toEqual(['Pure Linen Shirt', 'Cotton Camisole'])
    expect(tree[3].items).toEqual([])
  })
  it('reports which items are missing an image, and ignores non-nav blocks', () => {
    const tops = navTree(section())[0]
    expect(tops.items.map(i => i.hasImage)).toEqual([true, false])
    expect(navTree(section()).some(n => n.label === 'RETURN & EXCHANGE')).toBe(false)
  })
})

describe('suggestTarget', () => {
  it('routes by gender and part', () => {
    const tree = navTree(section())
    expect(suggestTarget(tree, 'women', 'top')).toBe('sw1')
    expect(suggestTarget(tree, 'women', 'bottom')).toBe('sw2')
    expect(suggestTarget(tree, 'men', 'top')).toBe('sm1')
    expect(suggestTarget(tree, 'men', 'bottom')).toBe('sm2')
  })
})

describe('insertItem', () => {
  it('lands at the top of its own group and nowhere else', () => {
    const sec = section()
    const id = insertItem(sec, draft())
    expect(sec.block_order.indexOf(id)).toBe(sec.block_order.indexOf('sw1') + 1)
    const tree = navTree(sec)
    expect(tree[0].items.map(i => i.title)).toEqual(['Better Cotton Everyday Shirt', 'Pure Linen Shirt', 'Cotton Camisole'])
    expect(tree[1].items.map(i => i.title)).toEqual(['Wide Leg Pants'])
  })
  it('writes the block shape the theme reads', () => {
    expect(itemBlock(draft())).toEqual({
      type: 'category_item',
      settings: {
        title: 'Better Cotton Everyday Shirt',
        url: 'shopify://collections/women-better-cotton-everyday-shirt',
        image: 'shopify://shop_images/x.webp',
        badge_text: 'NEW',
        badge_bg: '#06c167',
        badge_text_color: '#ffffff',
      },
    })
  })
  it('refuses a group that has since been deleted', () => {
    expect(() => insertItem(section(), draft({ target: 'gone' }))).toThrow(/no longer exists/)
  })
})

describe('removeItem', () => {
  it('takes the block out of both the order and the map', () => {
    const sec = section()
    const id = insertItem(sec, draft())
    expect(removeItem(sec, id)).toBe(true)
    expect(sec.block_order).not.toContain(id)
    expect(sec.blocks[id]).toBeUndefined()
    expect(navTree(sec)[0].items.map(i => i.title)).toEqual(['Pure Linen Shirt', 'Cotton Camisole'])
    expect(removeItem(sec, id)).toBe(false)
  })
})

describe('isReady', () => {
  it('needs a title, a link, an image and a group before it can be published', () => {
    expect(isReady(draft())).toBe(true)
    expect(isReady(draft({ imageRef: '' }))).toBe(false)
    expect(isReady(draft({ handle: '' }))).toBe(false)
    expect(isReady(draft({ title: '  ' }))).toBe(false)
    expect(isReady(draft({ target: '' }))).toBe(false)
  })
})

describe('parseDrafts', () => {
  it('reads drafts back and shrugs off junk', () => {
    expect(parseDrafts(JSON.stringify([draft()]))).toEqual([draft()])
    expect(parseDrafts(null)).toEqual([])
    expect(parseDrafts('{not json')).toEqual([])
    expect(parseDrafts('{"id":"x"}')).toEqual([])       // object, not a list
    expect(parseDrafts('[{"title":"no id"}]')).toEqual([])
  })
})

describe('upsertDraft / removeDraft', () => {
  it('replaces in place, appends new, removes by id', () => {
    const list = [draft(), draft({ id: 'd2', title: 'Casual Pant' })]
    const edited = upsertDraft(list, draft({ id: 'd2', title: 'Casual Pants' }))
    expect(edited).toHaveLength(2)
    expect(edited[1].title).toBe('Casual Pants')
    expect(upsertDraft(edited, draft({ id: 'd3' }))).toHaveLength(3)
    expect(removeDraft(edited, 'd1').map(d => d.id)).toEqual(['d2'])
  })
})

describe('labelFromCollection', () => {
  it('drops the gender the drawer group already implies', () => {
    expect(labelFromCollection('Women Better Cotton Everyday Shirt')).toBe('Better Cotton Everyday Shirt')
    expect(labelFromCollection("Men's Classic Cotton Chinos")).toBe('Classic Cotton Chinos')
    expect(labelFromCollection('Airy Linen Wide Leg Pant')).toBe('Airy Linen Wide Leg Pant')
  })
})

describe('shopImageUrl', () => {
  const { shopImageUrl } = jest.requireActual('../nav-entries') as typeof import('../nav-entries')
  it('maps a shop_images ref to the store CDN', () => {
    expect(shopImageUrl('shopify://shop_images/1_43.webp'))
      .toBe('https://cdn.shopify.com/s/files/1/0450/3476/6485/files/1_43.webp')
  })
  it('returns empty for anything else', () => {
    expect(shopImageUrl('')).toBe('')
    expect(shopImageUrl('https://cdn.shopify.com/x.webp')).toBe('')
  })
})
