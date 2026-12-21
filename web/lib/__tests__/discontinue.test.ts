import type { ShopifyClient } from '@/lib/shopify-client'
import { classifyAction } from '@/lib/change-log'
import { isSiteChange, styleCodesOf, typeOf } from '@/lib/master-change-log'
import {
  DISCONTINUED_TAG, DISCONTINUE_EMAILS, applyDiscontinue, canDiscontinue, discontinueStatus, productTags, within, codeVerdict, discontinueByCode, familyProducts, fetchDiscontinuedIds, matchSheet,
  parseDiscontinueSheet, planDiscontinue, planLines, planSheetSync, productFacts, scopeProducts, sheetExtras, sheetTargets, syncExclusion, syncStop, taggedAmong,
  SYNC_MAX_TAG, SYNC_MAX_UNTAG, type FamilyProduct, type ShopifyFacts, type SheetRow, type WarehouseRow,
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
  it('marks an unapproved line whose product is tagged, unless an approved line names the same product', () => {
    expect(matchSheet(rows, PRODUCTS, new Set([gid(2)])).map(m => m.state)).toEqual(['to-tag', 'to-untag', 'to-tag', 'not-found'])
    // gid(9) sells as SDCP-SET under two codes: one approved line is enough to keep its tag.
    const two = parseDiscontinueSheet([HEADER, line('Color Discontinue', 'SDCP', 'SDCP-SET', 'TRUE'), line('Color Discontinue', 'SMCP', 'SDCP-SET', '')])
    expect(two).toHaveLength(1)
    const shared: FamilyProduct[] = [{ id: gid(9), code: 'SDCP', colorSkus: ['SDCPSG', 'SDCPSP'], title: 'Two', color: null, status: 'ACTIVE' }]
    expect(matchSheet(rows, shared, new Set([gid(9)])).map(m => m.state).slice(0, 2)).toEqual(['tagged', 'not-approved'])
  })
  it('reports colours of a Product Discontinue code the sheet does not list', () => {
    const matches = matchSheet(rows, PRODUCTS, new Set())
    expect(Object.keys(sheetExtras(matches, PRODUCTS))).toEqual(['SMCP'])
    expect(ids(sheetExtras(matches, PRODUCTS).SMCP)).toEqual([gid(9)])
  })
})

describe('sheet sync: Shopify follows the approved lines, both ways', () => {
  const sheetRow = (variantCode: string, approval: 'TRUE' | 'FALSE' | '', code = variantCode.slice(0, -2)): SheetRow =>
    ({ row: 2, type: 'product', code, variantCode, name: 'NAME', colour: 'C', reason: '', approved: approval === 'TRUE' })
  const fact = (n: number, skus: string[], tags: string[] = [], extra: Partial<ShopifyFacts> = {}): ShopifyFacts =>
    ({ id: gid(n), title: `Title ${n}`, handle: `h-${n}`, status: 'ACTIVE', productType: 'Women Cotton Pant', tags, options: ['Size'], skus, ...extra })
  const facts = (...list: ShopifyFacts[]) => new Map(list.map(f => [f.id, f]))
  const TAG = ['SDCP', 'discontinued']
  // Sheet: SG approved, SP blank, BG FALSE. SMCPBL is not on the sheet.
  const ROWS_SYNC = [sheetRow('SDCPSG', 'TRUE'), sheetRow('SDCPSP', ''), sheetRow('SDCPBG', 'FALSE')]

  it('approved: tags the product of an approved line, and leaves it alone once tagged', () => {
    const open = planSheetSync(ROWS_SYNC, PRODUCTS, facts(fact(1, ['SDCPSG_S'])))
    expect(ids(open.tag)).toEqual([gid(1)])
    expect(open.untag).toEqual([])
    const done = planSheetSync(ROWS_SYNC, PRODUCTS, facts(fact(1, ['SDCPSG_S'], TAG)))
    expect(done.tag).toEqual([])
    expect(done.untag).toEqual([])
  })
  it('blank approval: never tagged, and a tagged one loses the tag', () => {
    const sync = planSheetSync(ROWS_SYNC, PRODUCTS, facts(fact(1, ['SDCPSG_S'], TAG), fact(2, ['SDCPSP_S'], TAG)))
    expect(sync.tag).toEqual([])
    expect(sync.untag.map(p => [p.id, p.why])).toEqual([[gid(2), 'not-approved']])
    expect(planSheetSync(ROWS_SYNC, PRODUCTS, facts(fact(2, ['SDCPSP_S']))).tag).toEqual([])
  })
  it('FALSE approval: never tagged, and a tagged one loses the tag', () => {
    const sync = planSheetSync(ROWS_SYNC, PRODUCTS, facts(fact(3, ['SDCPBG_S'], TAG)))
    expect(sync.tag).toEqual([])
    expect(sync.untag.map(p => [p.id, p.code, p.why])).toEqual([[gid(3), 'SDCP', 'not-approved']])
  })
  it('not on the sheet: a tagged product loses the tag, warehouse row or not', () => {
    const sync = planSheetSync(ROWS_SYNC, PRODUCTS, facts(fact(4, ['SMCPBL_M'], TAG), fact(50, ['SUPFHBL_S', 'SUPFHBL_M'], TAG, { title: 'Unisex Black Hoodie' })))
    expect(sync.untag.map(p => [p.id, p.code, p.title, p.why])).toEqual([
      [gid(4), 'SMCP', 'Title SMCPBL', 'not-on-sheet'],
      [gid(50), 'SUPFH', 'Unisex Black Hoodie', 'not-on-sheet'],
    ])
  })
  it('a tagged product the warehouse has not listed yet keeps its tag when its own Shopify SKU is on an approved line', () => {
    const sync = planSheetSync([sheetRow('SDXXBL', 'TRUE', 'SDXX')], PRODUCTS, facts(fact(60, ['SDXXBL_S'], TAG)))
    expect(sync.untag).toEqual([])
    expect(sync.notFound).toEqual([])
    expect(sync.matches[0].state).toBe('tagged')
  })
  it('bundle: a Pick Any / pack product is never tagged and never untagged, only reported', () => {
    const bundle = { options: ['Color', 'Size'], productType: 'Parent Pick any 3 Combo', tags: ['COMBOPICKANY'] }
    expect(syncExclusion(bundle)).toBe('bundle')
    expect(syncExclusion({ options: ['Size'], productType: 'pack of 3 color size combo', tags: [] })).toBe('bundle')
    expect(syncExclusion({ options: ['Size'], productType: 'Your Token SDCP pick any 2', tags: [] })).toBe('bundle')
    expect(syncExclusion({ options: ['Size'], productType: 'Women Cotton Pant', tags: ['pick any 3 sdcp'] })).toBeNull()
    // The warehouse lists a bundle under an approved colour (gid 70) and another bundle carries the tag (gid 71).
    const withBundle = [...PRODUCTS, { id: gid(70), code: 'SDCP', colorSkus: ['SDCPSG', 'SDCPSP'], title: 'Pick Any 3', color: null, status: 'ACTIVE' }]
    const sync = planSheetSync(ROWS_SYNC, withBundle, facts(
      fact(1, ['SDCPSG_S'], TAG), fact(70, ['SDCPSG_S', 'SDCPSP_S'], [], bundle), fact(71, ['SMCPBL_M'], [], { ...bundle, tags: ['discontinued', 'COMBOPICKANY'], title: 'Pick Any 2' })))
    expect(sync.tag).toEqual([])
    expect(sync.untag).toEqual([])
    expect(sync.excluded.map(e => [e.id, e.why, e.tagged])).toEqual([[gid(70), 'bundle', false], [gid(71), 'bundle', true]])
  })
  it('A/B copy: an ab-hide product is never tagged and never untagged, only reported', () => {
    expect(syncExclusion({ options: ['Size'], productType: 'Women Cotton Pant AB', tags: ['AB-Hide'] })).toBe('ab-copy')
    const withCopy = [...PRODUCTS, { id: gid(80), code: 'SDCP', colorSkus: ['SDCPSG'], title: 'Copy', color: null, status: 'ACTIVE' }]
    const sync = planSheetSync(ROWS_SYNC, withCopy, facts(fact(1, ['SDCPSG_S']), fact(80, ['SDCPSG_S'], ['ab-hide']), fact(81, ['SDCPSP_S'], ['ab-hide', 'discontinued'])))
    expect(ids(sync.tag)).toEqual([gid(1)])
    expect(sync.untag).toEqual([])
    expect(sync.excluded.map(e => [e.id, e.why, e.tagged])).toEqual([[gid(80), 'ab-copy', false], [gid(81), 'ab-copy', true]])
  })
  it('reports an approved line with no Shopify product, and one whose warehouse product Shopify no longer has', () => {
    const sync = planSheetSync([sheetRow('SDCRPBE', 'TRUE', 'SDCRP'), sheetRow('SDCPSG', 'TRUE'), sheetRow('SDCPZZ', '')], PRODUCTS, facts())
    expect(sync.notFound.map(r => r.variantCode)).toEqual(['SDCRPBE', 'SDCPSG'])
    expect(sync.tag).toEqual([])
  })

  describe('safety stops', () => {
    const many = (n: number): FamilyProduct[] => Array.from({ length: n }, (_, i) => ({ id: gid(1000 + i), code: 'SDXX', colorSkus: ['SDXXBL'], title: `T${i}`, color: null, status: 'ACTIVE' }))
    const ok = [sheetRow('SDCPSG', 'TRUE')]
    it('an empty sheet writes nothing, even though every tagged product would otherwise lose its tag', () => {
      const sync = planSheetSync([], PRODUCTS, facts(fact(1, ['SDCPSG_S'], TAG)))
      expect(sync.untag).toHaveLength(1)
      expect(syncStop([], sync)).toMatch(/no lines/)
    })
    it('a sheet with no approved line writes nothing (the approval column moved)', () => {
      expect(syncStop([sheetRow('SDCPSG', ''), sheetRow('SDCPSP', 'FALSE')], { tag: [], untag: [] })).toMatch(/approved/)
    })
    it(`more than ${SYNC_MAX_UNTAG} to untag writes nothing; exactly ${SYNC_MAX_UNTAG} may run`, () => {
      const untag = (n: number) => many(n).map(p => ({ ...p, why: 'not-on-sheet' as const }))
      expect(syncStop(ok, { tag: [], untag: untag(SYNC_MAX_UNTAG + 1) })).toMatch(/151 products, more than the limit of 150/)
      expect(syncStop(ok, { tag: [], untag: untag(SYNC_MAX_UNTAG) })).toBeNull()
    })
    it(`more than ${SYNC_MAX_TAG} to tag writes nothing; exactly ${SYNC_MAX_TAG} may run`, () => {
      expect(syncStop(ok, { tag: many(SYNC_MAX_TAG + 1), untag: [] })).toMatch(/301 products, more than the limit of 300/)
      expect(syncStop(ok, { tag: many(SYNC_MAX_TAG), untag: [] })).toBeNull()
    })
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
  it('reads what the sync judges a product by: tags, type, options and SKUs, skipping products Shopify no longer has', async () => {
    const { client, calls } = fakeClient((_q, v) => ({ nodes: (v.ids as string[]).map(id => (id === gid(3) ? null
      : { id, title: 'T', handle: 'h', status: 'ACTIVE', productType: 'Parent Pick any 2 Combo', tags: ['discontinued'], options: [{ name: 'Color' }, { name: 'Size' }], variants: { nodes: [{ sku: 'SDCPSG_S' }, { sku: null }] } })) }))
    const read = await productFacts(client, [gid(1), gid(3), gid(1)])
    expect(calls).toHaveLength(1)
    expect([...read.keys()]).toEqual([gid(1)])
    expect(read.get(gid(1))).toMatchObject({ productType: 'Parent Pick any 2 Combo', options: ['Color', 'Size'], skus: ['SDCPSG_S'], tags: ['discontinued'] })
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
