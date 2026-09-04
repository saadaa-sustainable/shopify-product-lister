import {
  appendBlock, blockFor, insertBlockAt, moveBlock, navRows, removeBlockTree, spanAt,
  type NavSection,
} from '../nav-entries'

/** Mirrors the live menu's shape: parents with subs, an in-parent direct link,
 *  then the image-less top-level rows that close every accordion. */
function fixture(): NavSection {
  const mk = (type: string, title: string) => ({ type, settings: { title } })
  return {
    blocks: {
      p_women: mk('category_parent', 'SHOP WOMEN'),
      s_tops: mk('category_sub', 'All Tops'),
      i_a: mk('category_item', 'A'),
      i_b: mk('category_item', 'B'),
      s_bottoms: mk('category_sub', 'All Bottoms'),
      i_c: mk('category_item', 'C'),
      d_whites: mk('category_direct_link', 'All Whites'),
      p_men: mk('category_parent', 'SHOP MEN'),
      s_mtops: mk('category_sub', 'Men Tops'),
      i_d: mk('category_item', 'D'),
      sec_pure: mk('secondary_link', 'PURE LINEN'),
      txt_know: mk('text_accordion', 'KNOW US BETTER'),
    },
    block_order: [
      'p_women', 's_tops', 'i_a', 'i_b', 's_bottoms', 'i_c', 'd_whites',
      'p_men', 's_mtops', 'i_d', 'sec_pure', 'txt_know',
    ],
  }
}

const order = (s: NavSection) => s.block_order.join(',')

describe('navRows depth', () => {
  it('reads the depth the liquid actually renders', () => {
    const byId = Object.fromEntries(navRows(fixture()).map(r => [r.id, r.depth]))
    expect(byId).toEqual({
      p_women: 0, s_tops: 1, i_a: 2, i_b: 2, s_bottoms: 1, i_c: 2,
      d_whites: 1, p_men: 0, s_mtops: 1, i_d: 2, sec_pure: 0, txt_know: 0,
    })
  })
})

describe('spanAt ownership', () => {
  const s = fixture()
  it('a parent owns everything until the next parent or top-level row', () => {
    expect(spanAt(s, 0)).toBe(7)   // SHOP WOMEN .. All Whites
    expect(spanAt(s, 7)).toBe(3)   // SHOP MEN .. D  (stops at secondary_link)
  })
  it('a sub owns its items only', () => {
    expect(spanAt(s, 1)).toBe(3)   // All Tops + A + B
    expect(spanAt(s, 4)).toBe(2)   // All Bottoms + C
  })
  it('leaves own only themselves', () => {
    expect(spanAt(s, 6)).toBe(1)   // direct link
    expect(spanAt(s, 10)).toBe(1)  // secondary link
  })
})

describe('moveBlock', () => {
  it('swaps two items inside their sub', () => {
    const s = fixture()
    expect(moveBlock(s, 'i_b', 'up')).toBe(true)
    expect(order(s)).toBe(
      'p_women,s_tops,i_b,i_a,s_bottoms,i_c,d_whites,p_men,s_mtops,i_d,sec_pure,txt_know')
  })

  it('carries a sub’s items with it', () => {
    const s = fixture()
    expect(moveBlock(s, 's_bottoms', 'up')).toBe(true)
    expect(order(s)).toBe(
      'p_women,s_bottoms,i_c,s_tops,i_a,i_b,d_whites,p_men,s_mtops,i_d,sec_pure,txt_know')
  })

  it('carries a parent’s whole subtree', () => {
    const s = fixture()
    expect(moveBlock(s, 'p_men', 'up')).toBe(true)
    expect(order(s)).toBe(
      'p_men,s_mtops,i_d,p_women,s_tops,i_a,i_b,s_bottoms,i_c,d_whites,sec_pure,txt_know')
  })

  it('reorders the image-less top-level rows', () => {
    const s = fixture()
    expect(moveBlock(s, 'txt_know', 'up')).toBe(true)
    expect(s.block_order.slice(-2)).toEqual(['txt_know', 'sec_pure'])
  })

  it('will not let an item escape its group', () => {
    const s = fixture()
    // i_a is the first item under All Tops — nothing at its depth above it.
    expect(moveBlock(s, 'i_a', 'up')).toBe(false)
    expect(order(s)).toBe(order(fixture()))
  })

  it('refuses to move past the ends', () => {
    const s = fixture()
    expect(moveBlock(s, 'p_women', 'up')).toBe(false)
    expect(moveBlock(s, 'txt_know', 'down')).toBe(false)
  })
})

describe('creating blocks', () => {
  it('a secondary_link carries no image — that is the point of it', () => {
    const b = blockFor({ kind: 'secondary_link', title: 'CAREER', url: 'work-with-us', imageRef: 'x' })
    expect(b.settings).not.toHaveProperty('image')
    expect(b.settings?.url).toBe('shopify://collections/work-with-us')
  })

  it('a direct link keeps its image', () => {
    const b = blockFor({ kind: 'category_direct_link', title: 'All Whites', url: 'all-whites', imageRef: 'shopify://shop_images/x.webp' })
    expect(b.settings?.image).toBe('shopify://shop_images/x.webp')
  })

  it('a sub is valid without an image, like All Dresses', () => {
    expect(blockFor({ kind: 'category_sub', title: 'All Dresses' }).settings).not.toHaveProperty('image')
  })

  it('leaves an absolute url alone', () => {
    const b = blockFor({ kind: 'secondary_link', title: 'RETURN', url: 'https://saadaa.in/apps/return_prime' })
    expect(b.settings?.url).toBe('https://saadaa.in/apps/return_prime')
  })

  it('appends as the last child of a sub', () => {
    const s = fixture()
    const id = appendBlock(s, { kind: 'category_item', title: 'New', url: 'x' }, 's_tops')
    expect(s.block_order.indexOf(id)).toBe(4)  // after i_a, i_b, before All Bottoms
  })

  it('appends a top-level row at the very end', () => {
    const s = fixture()
    const id = appendBlock(s, { kind: 'secondary_link', title: 'WASH CARE', url: 'wash-care' })
    expect(s.block_order[s.block_order.length - 1]).toBe(id)
  })

  it('inserts a new parent at an absolute position', () => {
    const s = fixture()
    const id = insertBlockAt(s, { kind: 'category_parent', title: 'NEW GROUP' }, 0)
    expect(s.block_order[0]).toBe(id)
    expect(navRows(s).find(r => r.id === id)?.depth).toBe(0)
  })
})

describe('removeBlockTree', () => {
  it('removes a sub and its items together', () => {
    const s = fixture()
    expect(removeBlockTree(s, 's_tops').sort()).toEqual(['i_a', 'i_b', 's_tops'])
    expect(order(s)).toBe('p_women,s_bottoms,i_c,d_whites,p_men,s_mtops,i_d,sec_pure,txt_know')
    expect(s.blocks.i_a).toBeUndefined()
  })

  it('removing a parent takes its whole group', () => {
    const s = fixture()
    expect(removeBlockTree(s, 'p_women')).toHaveLength(7)
    expect(order(s)).toBe('p_men,s_mtops,i_d,sec_pure,txt_know')
  })
})

import { applyOrder, moveSpanInOrder } from '../nav-entries'

describe('moveSpanInOrder', () => {
  const o = ['a', 'b', 'c', 'd', 'e']

  it('moves a single block later', () => {
    expect(moveSpanInOrder(o, 0, 1, 3)).toEqual(['b', 'c', 'a', 'd', 'e'])
  })

  it('moves a single block earlier', () => {
    expect(moveSpanInOrder(o, 3, 1, 1)).toEqual(['a', 'd', 'b', 'c', 'e'])
  })

  it('carries a whole run', () => {
    expect(moveSpanInOrder(o, 1, 2, 4)).toEqual(['a', 'd', 'b', 'c', 'e'])
  })

  it('is a no-op when dropped inside itself', () => {
    expect(moveSpanInOrder(o, 1, 3, 2)).toEqual(o)
  })

  it('never loses or duplicates a block', () => {
    for (let from = 0; from < o.length; from++) {
      for (let to = 0; to <= o.length; to++) {
        expect([...moveSpanInOrder(o, from, 1, to)].sort()).toEqual([...o].sort())
      }
    }
  })
})

describe('applyOrder', () => {
  it('accepts a permutation', () => {
    const s = fixture()
    const next = [...s.block_order].reverse()
    expect(applyOrder(s, next)).toBe(true)
    expect(s.block_order).toEqual(next)
  })

  it('rejects a dropped id, which would orphan a block', () => {
    const s = fixture()
    const before = [...s.block_order]
    expect(applyOrder(s, s.block_order.slice(1))).toBe(false)
    expect(s.block_order).toEqual(before)
  })

  it('rejects an invented id', () => {
    const s = fixture()
    const bogus = [...s.block_order.slice(1), 'nope']
    expect(applyOrder(s, bogus)).toBe(false)
  })
})
