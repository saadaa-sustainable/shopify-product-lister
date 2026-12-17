import type { ShopifyClient } from '@/lib/shopify-client'
import { classifyAction } from '@/lib/change-log'
import { isSiteChange, styleCodesOf, typeOf } from '@/lib/master-change-log'
import {
  DISCONTINUED_TAG, DISCONTINUE_EMAILS, applyDiscontinue, canDiscontinue, discontinueStatus, productTags, within, codeVerdict, discontinueByCode, familyProducts, fetchDiscontinuedIds, matchSheet,
  parseDiscontinueSheet, planDiscontinue, planLines, scopeProducts, sheetExtras, sheetTargets, taggedAmong, type WarehouseRow,
} from '@/lib/discontinue'

const gid = (n: number) => `gid://shopify/Product/${n}`
const row = (pid: number | null, base: string, colour: string, size: string, extra: Partial<WarehouseRow> = {}): WarehouseRow => ({
  shopify_product_id: pid == null ? null : gid(pid), base_sku: base, color_sku: colour, variant_sku: `${colour}_${size}`,
  product_title: `Title ${colour}`, color: null, shopify_status: 'ACTIVE', ...extra,
})

// SDCP: three colours (one with the size stuck on its colour code); SMCP: one; a set sold under two codes.
const ROWS: WarehouseRow[] = [
  row(1, 'SDCP', 'SDCPSG', 'S'), row(1, 'SDCP', 'SDCPSG', 'M'),
  row(2, 'SDCP', 'SDCPSP', 'S'),
  row(3, 'SDCP', 'SDCPBG_S', 'S'), row(3, 'SDCP', 'SDCPBG_M', 'M'),
  row(4, 'SMCP', 'SMCPBL', 'M', { shopify_status: 'ARCHIVED' }),
  row(9, 'SDCP', 'SDCP-SET', 'S'), row(9, 'SMCP', 'SDCP-SET', 'M'),
  row(null, 'SDCP', 'SDCPXX', 'S'),
]
const PRODUCTS = familyProducts(ROWS)
const ids = (list: { id: string }[]) => list.map(p => p.id).sort()

describe('familyProducts', () => {
  it('folds sizes into one entry per colour product and drops rows Shopify does not know', () => {
    expect(PRODUCTS.filter(p => p.code === 'SDCP')).toHaveLength(4)
    expect(PRODUCTS.find(p => p.id === gid(1))!.colorSkus).toEqual(['SDCPSG'])
    expect(PRODUCTS.some(p => p.colorSkus.includes('SDCPXX'))).toBe(false)
  })
  it('strips the size the warehouse leaves on some colour codes', () => {
    expect(PRODUCTS.find(p => p.id === gid(3))!.colorSkus).toEqual(['SDCPBG'])
  })
  it('lists a product sold under two codes under both', () => {
    expect(PRODUCTS.filter(p => p.id === gid(9)).map(p => p.code).sort()).toEqual(['SDCP', 'SMCP'])
  })
})

describe('code level vs colour level', () => {
  it('code level takes every colour of that code, and no other code', () => {
    expect(ids(scopeProducts(PRODUCTS, { level: 'code', code: 'SDCP' }))).toEqual([gid(1), gid(2), gid(3), gid(9)])
    expect(ids(scopeProducts(PRODUCTS, { level: 'code', code: 'smcp' }))).toEqual([gid(4), gid(9)])
  })
  it('colour level takes only that colour', () => {
    expect(ids(scopeProducts(PRODUCTS, { level: 'colour', code: 'SDCP', productId: gid(2) }))).toEqual([gid(2)])
  })
  it('colour level refuses a product that is not in the named code', () => {
    expect(scopeProducts(PRODUCTS, { level: 'colour', code: 'SDCP', productId: gid(4) })).toEqual([])
    expect(scopeProducts(PRODUCTS, { level: 'colour', code: 'SDCP', productId: gid(777) })).toEqual([])
  })
  it('an unknown code has nothing to tag', () => {
    expect(scopeProducts(PRODUCTS, { level: 'code', code: 'SDZZ' })).toEqual([])
  })
})

describe('planDiscontinue', () => {
  const family = scopeProducts(PRODUCTS, { level: 'code', code: 'SDCP' })
  it('discontinue writes only to colours not tagged yet', () => {
    const plan = planDiscontinue('discontinue', family, new Set([gid(1)]))
    expect(plan.tag).toBe(DISCONTINUED_TAG)
    expect(plan.writes).toBe(3)
    expect(ids(plan.products.filter(p => p.write))).toEqual([gid(2), gid(3), gid(9)])
  })
  it('revert writes only to colours that carry the tag', () => {
    const plan = planDiscontinue('revert', family, new Set([gid(1), gid(4)]))
    expect(ids(plan.products.filter(p => p.write))).toEqual([gid(1)])
  })
  it('a colour-level revert leaves the rest of a discontinued code tagged', () => {
    const all = new Set(ids(family))
    const plan = planDiscontinue('revert', scopeProducts(PRODUCTS, { level: 'colour', code: 'SDCP', productId: gid(2) }), all)
    expect(ids(plan.products.filter(p => p.write))).toEqual([gid(2)])
  })
  it('lists a product once even when the targets repeat it', () => {
    expect(planDiscontinue('discontinue', [...family, ...family], new Set()).writes).toBe(4)
  })
  it('history lines name each code and its colours', () => {
    expect(planLines(planDiscontinue('discontinue', family.slice(0, 2), new Set()))).toEqual([`SDCP: ${family[0].title}, ${family[1].title}`])
  })
})

describe('card state', () => {
  it('counts discontinued colours per code', () => {
    const state = discontinueByCode(PRODUCTS, new Set([gid(1), gid(4), gid(9)]))
    expect(state.SDCP).toEqual({ total: 4, discontinued: 2 })
    expect(state.SMCP).toEqual({ total: 2, discontinued: 2 })
    expect(codeVerdict(state.SDCP)).toBe('some')
    expect(codeVerdict(state.SMCP)).toBe('all')
    expect(codeVerdict(undefined)).toBe('none')
    expect(codeVerdict({ total: 3, discontinued: 0 })).toBe('none')
  })
})

describe('Production Sheet', () => {
  const HEADER = ['Discontinue Type', 'DYED FABRIC SKU', 'PRODUCT CODE', 'Varient Code', 'PRODUCT NAME', 'COLOR', 'Sum of DOQ', 'CURRENT STOCK', 'INPROCESS STOCK', 'Primary Reason for Discontinue', 'Secondary Reason for Discontinue', 'Final Approval of AK / MT']
  const line = (type: string, code: string, variant: string, ok: string) => [type, 'x', code, variant, 'NAME', 'SAGE', '1', '2', '0', 'Low DOQ', '', ok]
  const VALUES = [
    HEADER,
    line('Color Discontinue', 'SDCP', 'SDCPSG', 'TRUE'),
    line('Color Discontinue', 'SDCP', 'SDCPSP', 'FALSE'),
    ['', '', '', '', '', '', '', '', '', '', '', 'FALSE'],
    [],
    line('Product Discontinue', 'SMCP', 'SMCPBL', 'TRUE'),
    line('Product Discontinue', 'SMCP', 'SMCPBL', 'TRUE'),
    line('Product Discontinue', 'SDCRP', 'SDCRPBE', 'TRUE'),
  ]
  const rows = parseDiscontinueSheet(VALUES)

  it('reads the lines, skipping blanks and repeats', () => {
    expect(rows.map(r => r.variantCode)).toEqual(['SDCPSG', 'SDCPSP', 'SMCPBL', 'SDCRPBE'])
    expect(rows[0]).toMatchObject({ row: 2, type: 'colour', code: 'SDCP', approved: true, reason: 'Low DOQ', colour: 'SAGE' })
    expect(rows[2]).toMatchObject({ row: 6, type: 'product', approved: true })
  })
  it('finds columns by header when the sheet is reordered', () => {
    const moved = VALUES.map(r => [r[11], ...r.slice(0, 11)])
    expect(parseDiscontinueSheet(moved)).toEqual(rows)
  })
  it('matches by colour code and never tags an unapproved or missing line', () => {
    const matches = matchSheet(rows, PRODUCTS, new Set([gid(4)]))
    expect(matches.map(m => m.state)).toEqual(['to-tag', 'not-approved', 'tagged', 'not-found'])
    expect(ids(sheetTargets(matches, PRODUCTS))).toEqual([gid(1)])
  })
  it('reports colours of a Product Discontinue code the sheet does not list', () => {
    const matches = matchSheet(rows, PRODUCTS, new Set())
    expect(Object.keys(sheetExtras(matches, PRODUCTS))).toEqual(['SMCP'])
    expect(ids(sheetExtras(matches, PRODUCTS).SMCP)).toEqual([gid(9)])
  })
})

describe('Shopify calls', () => {
  function fakeClient(reply: (q: string, v: Record<string, unknown>) => unknown) {
    const calls: string[] = []
    const client = { graphql: async (q: string, v: Record<string, unknown> = {}) => { calls.push(q); return reply(q, v) } } as unknown as ShopifyClient
    return { client, calls }
  }

  it('reads the tagged set, keeping exact carriers of the tag only', async () => {
    const { client } = fakeClient(() => ({ products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [
      { id: gid(1), tags: ['SDCP', 'Discontinued'] }, { id: gid(2), tags: ['discontinued-old'] },
    ] } }))
    expect([...await fetchDiscontinuedIds(client)]).toEqual([gid(1)])
  })
  it('reads tags by id for the products a write is about to touch', async () => {
    const { client } = fakeClient((_q, v) => ({ nodes: (v.ids as string[]).map(id => (id === gid(2) ? { id, tags: ['discontinued'] } : id === gid(3) ? null : { id, tags: [] })) }))
    expect([...await taggedAmong(client, [gid(1), gid(2), gid(3), gid(2)])]).toEqual([gid(2)])
  })
  it('discontinue adds the tag, revert removes it, and neither touches a no-op product', async () => {
    const family = scopeProducts(PRODUCTS, { level: 'code', code: 'SDCP' })
    const ok = () => Object.fromEntries(Array.from({ length: 20 }, (_, j) => [`m${j}`, { userErrors: [] }]))
    const add = fakeClient(ok)
    expect(await applyDiscontinue(add.client, planDiscontinue('discontinue', family, new Set([gid(1)])))).toEqual([])
    expect(add.calls).toHaveLength(1)
    expect(add.calls[0]).toContain('tagsAdd')
    expect(add.calls[0]).toContain(`tags: ["${DISCONTINUED_TAG}"]`)
    expect(add.calls[0]).not.toContain(JSON.stringify(gid(1)))
    expect(add.calls[0]).toContain(JSON.stringify(gid(2)))

    const remove = fakeClient(ok)
    await applyDiscontinue(remove.client, planDiscontinue('revert', family, new Set([gid(1)])))
    expect(remove.calls[0]).toContain('tagsRemove')
    expect(remove.calls[0]).toContain(JSON.stringify(gid(1)))
    expect(remove.calls[0]).not.toContain(JSON.stringify(gid(2)))

    const nothing = fakeClient(ok)
    await applyDiscontinue(nothing.client, planDiscontinue('discontinue', family, new Set(ids(family))))
    expect(nothing.calls).toHaveLength(0)
  })
  it('hands back Shopify error lines', async () => {
    const { client } = fakeClient(() => ({ m0: { userErrors: [{ message: 'Product does not exist' }] } }))
    const plan = planDiscontinue('discontinue', scopeProducts(PRODUCTS, { level: 'colour', code: 'SDCP', productId: gid(2) }), new Set())
    expect(await applyDiscontinue(client, plan)).toEqual([`tagsAdd ${gid(2)}: Product does not exist`])
  })
})

describe('change log', () => {
  it('both actions reach the Master Change Log as catalogue changes, with the style code picked up', () => {
    for (const action of ['Product discontinued', 'Product discontinue reverted']) {
      expect(isSiteChange(action)).toBe(true)
      expect(typeOf(action)).toBe('catalog')
      expect(classifyAction(action)).toBe('Change')
    }
    expect(styleCodesOf('Product discontinued SDCP, all colours: tag "discontinued" added to 18 products')).toEqual(['SDCP'])
  })
})

describe('who can discontinue', () => {
  it('only Sohan, Devesh and the founders, by signed-in email, whatever the role', () => {
    for (const email of ['fabricwarehouse@saadaa.in', 'devesh@saadaa.in', 'mahesh@saadaa.in', 'akshay@saadaa.in']) {
      expect(canDiscontinue({ email }, '')).toBe(true)
    }
    expect(canDiscontinue({ email: ' Devesh@SAADAA.in ' }, '')).toBe(true)
    expect(DISCONTINUE_EMAILS).toHaveLength(4)
  })
  it('refuses other admins, uploaders and anyone without an email', () => {
    expect(canDiscontinue({ email: 'website@saadaa.in' }, '')).toBe(false)
    expect(canDiscontinue({ email: 'prakash@saadaa.in' }, '')).toBe(false)
    expect(canDiscontinue({ email: '' }, '')).toBe(false)
    expect(canDiscontinue(null, '')).toBe(false)
  })
  it('DISCONTINUE_EMAILS replaces the list when set', () => {
    expect(canDiscontinue({ email: 'website@saadaa.in' }, 'website@saadaa.in, devesh@saadaa.in')).toBe(true)
    expect(canDiscontinue({ email: 'mahesh@saadaa.in' }, 'website@saadaa.in')).toBe(false)
  })
})

describe('product_master.discontinue_status', () => {
  it('matches the DAM column rule: the tag in any case or spacing, never a longer tag', () => {
    expect(discontinueStatus(['SDCP', ' Discontinued '])).toBe('discontinued')
    expect(discontinueStatus(['discontinued-old', 'goodbye_edition'])).toBe('continuing')
    expect(discontinueStatus([])).toBe('continuing')
  })
  it('reads the full tag list by id, which is what gets copied into product_master.tags', async () => {
    const client = { graphql: async (_q: string, v: { ids: string[] }) => ({ nodes: v.ids.map(id => (id === gid(3) ? null : { id, tags: ['SDCP', id === gid(1) ? 'discontinued' : 'women'] })) }) } as unknown as ShopifyClient
    const tags = await productTags(client, [gid(1), gid(2), gid(3)])
    expect([...tags.keys()]).toEqual([gid(1), gid(2)])
    expect(tags.get(gid(1))).toEqual(['SDCP', 'discontinued'])
  })
})

describe('within', () => {
  it('hands back the answer of a step that finishes in time', async () => {
    await expect(within('Shopify', 1000, Promise.resolve(7))).resolves.toBe(7)
  })
  it('fails a stalled step with a sentence instead of waiting for the platform to kill the request', async () => {
    const never = new Promise<number>(() => {})
    await expect(within('The Production Sheet', 20, never)).rejects.toThrow('The Production Sheet did not answer in 0 seconds. Check again: anything already done is skipped.')
  })
  it('passes the step\'s own error through', async () => {
    await expect(within('Shopify', 1000, Promise.reject(new Error('GraphQL HTTP 502')))).rejects.toThrow('GraphQL HTTP 502')
  })
})
