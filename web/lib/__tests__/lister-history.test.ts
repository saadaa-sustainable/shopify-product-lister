import {
  appendListerHistory, forSubject, imagesFromChangeLines, isHistoryArea, normalizeEntry, parseFileRefs, prependAndTrim,
  type ListerHistoryEntry,
} from '../lister-history'
import type { ShopifyClient } from '../shopify-client'

const entry = (i: number, subjectId?: string): ListerHistoryEntry =>
  ({ id: `e${i}`, at: new Date(2026, 8, 23, 10, i).toISOString(), by: 'Dev', role: 'admin', action: 'Saved', changes: [`change ${i}`], ...(subjectId ? { subjectId } : {}) })

describe('lister history', () => {
  it('knows its areas', () => {
    expect(isHistoryArea('collections')).toBe(true)
    expect(isHistoryArea('toString')).toBe(false)
    expect(isHistoryArea(undefined)).toBe(false)
  })

  it('puts the new entry first and drops the oldest past the byte budget', () => {
    const old = Array.from({ length: 50 }, (_, i) => entry(i))
    const out = prependAndTrim(old, entry(99), 2_000)
    expect(out[0].id).toBe('e99')
    expect(Buffer.byteLength(JSON.stringify(out), 'utf8')).toBeLessThanOrEqual(2_000)
    expect(out[out.length - 1].id).toBe(`e${out.length - 2}`)   // contiguous from the newest end
  })

  it('always keeps the new entry even if it alone exceeds the budget', () => {
    expect(prependAndTrim([entry(1)], entry(2), 10).map(e => e.id)).toEqual(['e2'])
  })

  it('filters to one subject', () => {
    const list = [entry(1, 'a'), entry(2, 'b'), entry(3, 'a')]
    expect(forSubject(list, 'a').map(e => e.id)).toEqual(['e1', 'e3'])
    expect(forSubject(list, null)).toHaveLength(3)
  })

  it('clamps long and numerous change lines', () => {
    const e = normalizeEntry({ by: '', role: '', action: 'Bulk', changes: [...Array.from({ length: 40 }, (_, i) => `line ${i}`), '', 'x'.repeat(900)] })
    expect(e.by).toBe('Unknown')
    expect(e.changes).toHaveLength(31)
    expect(e.changes[30]).toBe('…and 11 more')
    expect(e.id).toBeTruthy()
    expect(e.at).toMatch(/^\d{4}-/)
  })

  it('retries when someone else wrote in between, and keeps their entry', async () => {
    let stored: ListerHistoryEntry[] = [entry(1)]
    let digest = 'd1'
    let firstWrite = true
    const client = {
      graphql: jest.fn(async (q: string, v: Record<string, unknown>) => {
        if (q.includes('query ListerHistory')) return { shop: { id: 'gid://shopify/Shop/1', metafield: { value: JSON.stringify(stored), compareDigest: digest } } }
        const m = (v.m as { value: string; compareDigest: string }[])[0]
        if (firstWrite) {   // a colleague saves first
          firstWrite = false
          stored = [entry(2), ...stored]; digest = 'd2'
          return { metafieldsSet: { userErrors: [{ code: 'STALE_OBJECT', message: 'The metafield has been modified since it was loaded.' }] } }
        }
        expect(m.compareDigest).toBe('d2')
        stored = JSON.parse(m.value); digest = 'd3'
        return { metafieldsSet: { userErrors: [] } }
      }),
    } as unknown as ShopifyClient
    await appendListerHistory(client, 'collections', { by: 'Me', role: 'admin', action: 'Collection Updated', changes: ['title'] })
    expect(stored.map(e => e.action)).toEqual(['Collection Updated', 'Saved', 'Saved'])
    expect(stored.map(e => e.id).slice(1)).toEqual(['e2', 'e1'])
  })
})

describe('image history', () => {
  it('reads single and list file references', () => {
    expect(parseFileRefs('gid://shopify/MediaImage/1')).toEqual(['gid://shopify/MediaImage/1'])
    expect(parseFileRefs('["gid://shopify/MediaImage/1","gid://shopify/MediaImage/2"]')).toHaveLength(2)
    expect(parseFileRefs('')).toEqual([])
    expect(parseFileRefs('not json [')).toEqual([])
    expect(parseFileRefs('[1, "x"]')).toEqual([])
  })

  it('keeps before/after image URLs and drops empty or unsafe ones', () => {
    const e = normalizeEntry({
      by: 'Dev', role: 'admin', action: 'Collection Metafields Updated', changes: ['collection banner desktop: removed'],
      images: [
        { field: 'collection banner desktop', before: ['https://cdn.shopify.com/a.webp'], after: [] },
        { field: 'empty', before: [], after: [] },
        { field: 'bad', before: ['javascript:alert(1)'], after: [] },
      ],
    })
    expect(e.images).toEqual([{ field: 'collection banner desktop', before: ['https://cdn.shopify.com/a.webp'], after: [] }])
  })

  it('omits the images key when nothing image-related changed', () => {
    expect(normalizeEntry({ by: 'Dev', role: '', action: 'x', changes: ['y'] })).not.toHaveProperty('images')
  })
})

describe('imagesFromChangeLines', () => {
  it('lifts "field: cdn url" lines into image changes and keeps the rest as text', () => {
    const d = 'https://cdn.shopify.com/s/files/1/0450/files/Airy_desktop.webp?v=1790102627'
    const m1 = 'https://cdn.shopify.com/s/files/1/0450/files/a.webp?v=1'
    const m2 = 'https://cdn.shopify.com/s/files/1/0450/files/b.webp?v=2'
    const out = imagesFromChangeLines([`collection banner desktop: ${d}`, `gallery: 2 image(s): ${m1}, ${m2}`, 'FAQ2: Airy FAQ', 'hero: (removed)'])
    expect(out.images).toEqual([
      { field: 'collection banner desktop', before: [], after: [d] },
      { field: 'gallery', before: [], after: [m1, m2] },
    ])
    expect(out.rest).toEqual(['FAQ2: Airy FAQ', 'hero: (removed)'])
  })

  it('leaves a line alone when the url is not after a field label', () => {
    const line = 'https://cdn.shopify.com/s/files/x.webp'
    expect(imagesFromChangeLines([line])).toEqual({ images: [], rest: [line] })
  })
})
