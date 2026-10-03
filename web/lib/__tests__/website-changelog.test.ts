import {
  agoLabel, countBy, dayLabel, filterEntries, hyperlinkOf, monthStats, normaliseRows, pageHue, parseDay, parseTime,
  clip, dailyCounts, pageLabel, smoothPath, rangeStart, sheetUrl, splitCode, splitIds, splitTitle, weeklyCounts,
} from '../website-changelog'

const HEADER = ['Issue Reported On', 'Issue Resolved On', 'Time', 'Page / Module', 'Impact Area', 'Change Description',
  'Code change (files)', 'Changed By', 'Status', 'Stage', 'Before', 'After', 'Changelog Doc']

// 2026-10-03 18:00 IST
const NOW = Date.UTC(2026, 9, 3, 12, 30)

const row = (o: Partial<Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l' | 'm', string>>) =>
  [o.a ?? '', o.b ?? '', o.c ?? '', o.d ?? '', o.e ?? '', o.f ?? '', o.g ?? '', o.h ?? '', o.i ?? '', o.j ?? '', o.k ?? '', o.l ?? '', o.m ?? '']

describe('parseDay / parseTime / hyperlinkOf', () => {
  it('reads the date shapes the sheet uses', () => {
    expect(parseDay('2026-10-03')).toBe('2026-10-03')
    expect(parseDay(' 3/10/2026 ')).toBe('2026-10-03')
    expect(parseDay('3 October 2026')).toBe('2026-10-03')
    expect(parseDay('Oct 3, 2026')).toBe('2026-10-03')
    expect(parseDay('2026-02-30')).toBe('')
    expect(parseDay('')).toBe('')
    expect(parseDay('soon')).toBe('')
  })

  it('reads 12- and 24-hour times', () => {
    expect(parseTime('2:46 PM')).toEqual({ minutes: 14 * 60 + 46, label: '2:46 PM' })
    expect(parseTime('12:05 am')).toEqual({ minutes: 5, label: '12:05 AM' })
    expect(parseTime('14:46')).toEqual({ minutes: 14 * 60 + 46, label: '2:46 PM' })
    expect(parseTime('2:46:00 PM')?.label).toBe('2:46 PM')
    expect(parseTime('')).toBeNull()
    expect(parseTime('25:00')).toBeNull()
  })

  it('pulls url and label out of HYPERLINK formulas and bare links', () => {
    expect(hyperlinkOf('=HYPERLINK("https://docs.google.com/d/x","3 October 2026")')).toEqual({ url: 'https://docs.google.com/d/x', label: '3 October 2026' })
    expect(hyperlinkOf('https://example.com/a')).toEqual({ url: 'https://example.com/a', label: '' })
    expect(hyperlinkOf('3 October 2026')).toBeNull()
  })
})

describe('normaliseRows', () => {
  const values = [
    HEADER,
    row({ a: '2026-10-01', b: '2026-10-01', d: 'Home', f: 'Old row, no time', h: 'Devesh ', j: 'Production', m: '1 October 2026' }),
    row({}),
    row({ a: '2026-10-02', b: '2026-10-03', c: '2:46 PM', d: ' Shop All ', e: 'saw3.js', f: 'Fix size bar\nsecond line', g: 'assets/saw3.js, sections/a.liquid\nassets/saw3.js', h: '  Devesh', i: 'Live', j: 'Production', k: 'Old', l: 'New', m: 'https://docs.google.com/document/d/abc' }),
    row({ a: '2026-10-03', b: '2026-10-03', c: '9:10 AM', d: 'PDP', f: 'Earlier the same day', h: 'Asha' }),
    row({ a: '2026-10-03', b: '2026-10-03', d: 'PDP', f: 'Same day, no time', h: 'Asha' }),
    row({ d: 'Misc', f: 'Undated note' }),
    ['', '  ', '\n'],
  ]
  const links = {
    time: [['Time'], [''], [], ['=HYPERLINK("https://github.com/x/commit/1","2:46 PM")']],
    doc: [['Doc'], ['=HYPERLINK("https://docs.google.com/document/d/tab1","1 October 2026")']],
  }
  const entries = normaliseRows(values, links)

  it('skips blank rows and keeps sheet row numbers', () => {
    expect(entries.map(e => e.row).sort((a, b) => a - b)).toEqual([2, 4, 5, 6, 7])
  })

  it('sorts newest first: time beats no-time on the same day, undated rows last', () => {
    expect(entries.map(e => e.row)).toEqual([4, 5, 6, 2, 7])
  })

  it('combines day + time into an IST timestamp', () => {
    const e = entries[0]
    expect(e.day).toBe('2026-10-03')
    expect(e.time).toBe('2:46 PM')
    expect(new Date(e.ts).toISOString()).toBe('2026-10-03T09:16:00.000Z')
    const noTime = entries.find(x => x.row === 6)!
    expect(noTime.time).toBe('')
    expect(new Date(noTime.ts).toISOString()).toBe('2026-10-02T18:30:00.000Z')
    expect(entries.find(x => x.row === 7)!.ts).toBe(0)
  })

  it('trims names and pages, splits and dedupes files', () => {
    const e = entries[0]
    expect(e.by).toBe('Devesh')
    expect(entries.find(x => x.row === 2)!.by).toBe('Devesh')
    expect(e.page).toBe('Shop All')
    expect(e.files).toEqual(['assets/saw3.js', 'sections/a.liquid'])
    expect(e.description).toBe('Fix size bar\nsecond line')
    expect(e.codeUrl).toBe('https://github.com/x/commit/1')
  })

  it('treats the doc column as a link when it is a URL and as text otherwise', () => {
    expect(entries[0].doc).toEqual({ label: '', url: 'https://docs.google.com/document/d/abc' })
    expect(entries.find(x => x.row === 2)!.doc).toEqual({ label: '1 October 2026', url: 'https://docs.google.com/document/d/tab1' })
    expect(normaliseRows([HEADER, row({ f: 'x', m: '3 October 2026' })])[0].doc).toEqual({ label: '3 October 2026', url: '' })
    expect(entries.find(x => x.row === 5)!.doc).toBeNull()
  })

  it('builds sheet row links', () => {
    expect(sheetUrl('ID', 4)).toBe('https://docs.google.com/spreadsheets/d/ID/edit#gid=2033226732&range=A4')
  })
})

describe('filters', () => {
  const values = [
    HEADER,
    row({ b: '2026-10-03', c: '10:00 AM', d: 'Home', e: 'header.liquid', f: 'Trust strip copy', h: 'Devesh', j: 'Production', k: 'Free shipping', l: 'Free returns' }),
    row({ b: '2026-09-28', d: 'Shop All', f: 'Size bar fix', g: 'assets/saw3.js', h: 'Devesh', j: 'Production' }),
    row({ b: '2026-09-20', d: 'Home', f: 'Hero swap', h: 'Asha', j: 'Staging' }),
    row({ b: '2026-02-01', d: 'PDP', f: 'Old PDP change', h: 'Asha', j: 'Production' }),
    row({ b: '2025-12-31', d: 'Home', f: 'Last year', h: 'Asha', j: 'Production' }),
    row({ d: 'Home', f: 'No date at all', h: 'Asha' }),
  ]
  const entries = normaliseRows(values)
  const descs = (f: Parameters<typeof filterEntries>[1]) => filterEntries(entries, f, NOW).map(e => e.description)

  it('applies date ranges in IST, including today', () => {
    expect(descs({ range: '7d' })).toEqual(['Trust strip copy', 'Size bar fix'])
    expect(descs({ range: '30d' })).toEqual(['Trust strip copy', 'Size bar fix', 'Hero swap'])
    expect(descs({ range: 'year' })).toHaveLength(4)
    expect(descs({ range: 'all' })).toHaveLength(6)
    expect(descs({})).toHaveLength(6)
    expect(new Date(rangeStart('7d', NOW)).toISOString()).toBe('2026-09-26T18:30:00.000Z')
  })

  it('matches page, person and stage exactly', () => {
    expect(descs({ pages: ['Home'], people: ['Asha'] })).toEqual(['Hero swap', 'Last year', 'No date at all'])
    expect(descs({ pages: ['Home', 'PDP'], people: ['Asha'] })).toEqual(['Hero swap', 'Old PDP change', 'Last year', 'No date at all'])
    expect(descs({ pages: [], people: [] })).toHaveLength(6)
    expect(descs({ stages: ['Staging'] })).toEqual(['Hero swap'])
  })

  it('searches description, page, impact, files and before/after, every word', () => {
    expect(descs({ q: 'saw3' })).toEqual(['Size bar fix'])
    expect(descs({ q: 'HEADER.liquid' })).toEqual(['Trust strip copy'])
    expect(descs({ q: 'free returns' })).toEqual(['Trust strip copy'])
    expect(descs({ q: 'shop size' })).toEqual(['Size bar fix'])
    expect(descs({ q: 'shop hero' })).toEqual([])
  })

  it('counts values most-frequent first and summarises the month', () => {
    expect(countBy(entries, 'pageLabel')[0]).toEqual({ value: 'Home', count: 4 })
    expect(countBy(entries, 'stage').map(c => c.value)).toEqual(['Production', 'Staging'])
    expect(monthStats(entries, NOW)).toEqual({ count: 1, topPage: { value: 'Home', count: 1 } })
  })

  it('buckets changes into weeks ending today', () => {
    const w = weeklyCounts(entries, NOW, 12)
    expect(w).toHaveLength(12)
    expect(w[11]).toEqual({ start: '2026-09-27', count: 2 })
    expect(w[10]).toEqual({ start: '2026-09-20', count: 1 })
    expect(w.reduce((a, b) => a + b.count, 0)).toBe(3)
  })

  it('gives each page a stable colour', () => {
    expect(pageHue('PDP')).toBe(pageHue('PDP'))
    expect(pageHue('PDP')).toMatch(/^#[0-9A-F]{6}$/)
  })

  it('labels days and ages', () => {
    expect(dayLabel('2026-10-03', NOW)).toBe('Today')
    expect(dayLabel('2026-10-02', NOW)).toBe('Yesterday')
    expect(dayLabel('2026-09-28', NOW)).toBe('28 Sep 2026')
    expect(dayLabel('', NOW)).toBe('No date')
    expect(agoLabel(entries[0], NOW)).toBe('8 h ago')
    expect(agoLabel(entries[1], NOW)).toBe('5 days ago')
  })
})

describe('splitCode', () => {
  it('honours fences, else detects code-looking paragraphs', () => {
    expect(splitCode('Changed it\n```liquid\n{% if x %}\n```\nDone')).toEqual([
      { code: false, text: 'Changed it' }, { code: true, text: '{% if x %}' }, { code: false, text: 'Done' },
    ])
    expect(splitCode('Plain words.\n\n<div class="x"></div>').map(p => p.code)).toEqual([false, true])
  })
})

describe('splitTitle', () => {
  it('splits "Title — detail" on the em dash', () => {
    const d = 'Shop All Kurtas: 3 URLs — /collections/shop-all-kurtas (all-gender, gender popup) + shop-all-men-kurtas-2 (40); floating bar, no bottom nav, sales+stock order.'
    expect(splitTitle(d)).toEqual({
      title: 'Shop All Kurtas: 3 URLs',
      summary: '/collections/shop-all-kurtas (all-gender, gender popup) + shop-all-men-kurtas-2 (40); floating bar, no bottom nav, sales+stock order.',
    })
  })

  it('falls back to the first sentence or line and trims trailing punctuation', () => {
    expect(splitTitle('we have updated the size chart Size column color')).toEqual({ title: 'we have updated the size chart Size column color', summary: '' })
    expect(splitTitle('Fixed the bar. It no longer jumps.')).toEqual({ title: 'Fixed the bar', summary: 'It no longer jumps.' })
    expect(splitTitle('Header copy:\nline two')).toEqual({ title: 'Header copy', summary: 'line two' })
    expect(splitTitle('')).toEqual({ title: '', summary: '' })
  })

  it('only splits on a dash in the first line', () => {
    expect(splitTitle('First line\nsecond — part').title).toBe('First line')
  })

  it('cuts long titles at a word and keeps the whole text in the summary', () => {
    const d = 'Moved the inline CSS of the new collection page into an asset file so the section stays under the size cap and loads faster on phones'
    const r = splitTitle(d)
    expect(r.title.length).toBeLessThanOrEqual(91)
    expect(r.title.endsWith('…')).toBe(true)
    expect(r.title).not.toMatch(/\s…$/)
    expect(r.summary).toBe(d)
  })
})

describe('pageLabel', () => {
  const people = new Set(['devesh'])
  it.each([
    ['', 'General'],
    ['Devesh', 'General'],
    ['Theme', 'Theme'],
    ['PDP (Product Detail Page)', 'PDP (Product Detail Page)'],
    ['/collections/men-flowy-linen', 'Collection · men-flowy-linen'],
    ['/collections/<any>?view=independence-special', 'Collection · <any> · view independence-special'],
    ['goodbye-edition-campaign3 preview /collections/all?view=goodbye-edition-campaign3', 'goodbye-edition-campaign3'],
    ['Shop All Kurtas + Men/Women Kurtas 2', 'Shop All Kurtas + Men/Women Kurtas 2'],
    ['Homepage?view=diwali', 'Homepage · view diwali'],
    ['Gap Twill launch preview', 'Gap Twill launch'],
  ])('%p → %p', (raw, label) => {
    expect(pageLabel(raw, people)).toBe(label)
  })

  it('is filled in by normaliseRows, using everyone in Changed By', () => {
    const rows = normaliseRows([HEADER, row({ b: '2026-10-01', d: 'Asha', f: 'x', h: 'Asha ' }), row({ b: '2026-10-01', d: '', f: 'y', h: 'Devesh' })])
    expect(rows.map(r => r.pageLabel)).toEqual(['General', 'General'])
    expect(rows[0].page).toBe('')
  })

  it('clips long labels', () => {
    expect(clip('a'.repeat(40))).toHaveLength(32)
    expect(clip('short')).toBe('short')
  })
})

describe('splitIds', () => {
  it('marks paths and theme files, not ordinary slashes', () => {
    const parts = splitIds('Edited /collections/shop-all-kurtas and snippets/product-info.liquid; Men/Women stays (templates/index.json, saw3.js).')
    expect(parts.filter(p => p.id).map(p => p.text)).toEqual(['/collections/shop-all-kurtas', 'snippets/product-info.liquid', 'templates/index.json', 'saw3.js'])
    expect(parts.map(p => p.text).join('')).toBe('Edited /collections/shop-all-kurtas and snippets/product-info.liquid; Men/Women stays (templates/index.json, saw3.js).')
  })
  it('turns full URLs into links, keeping trailing punctuation and not chipping their paths', () => {
    const t = 'Banner: https://cdn.shopify.com/s/files/1/0450/files/UPDATED_1.webp?v=17. See (https://saadaa.in/collections/x), done'
    const parts = splitIds(t)
    expect(parts.filter(p => p.url).map(p => p.text)).toEqual(['https://cdn.shopify.com/s/files/1/0450/files/UPDATED_1.webp?v=17', 'https://saadaa.in/collections/x'])
    expect(parts.some(p => p.id)).toBe(false)
    expect(parts.map(p => p.text).join('')).toBe(t)
  })
})

describe('chart helpers', () => {
  const NOW2 = Date.UTC(2026, 9, 3, 12, 30)
  it('counts changes per IST day, oldest first, ending today', () => {
    const rows = normaliseRows([HEADER,
      row({ b: '2026-10-03', f: 'a' }), row({ b: '2026-10-03', f: 'b' }), row({ b: '2026-10-01', f: 'c' }), row({ b: '2026-08-01', f: 'old' })])
    const d = dailyCounts(rows, NOW2, 30)
    expect(d).toHaveLength(30)
    expect(d[29]).toEqual({ day: '2026-10-03', count: 2 })
    expect(d[27]).toEqual({ day: '2026-10-01', count: 1 })
    expect(d[0].day).toBe('2026-09-04')
    expect(d.reduce((a, b) => a + b.count, 0)).toBe(3)
  })

  it('draws a smooth path whose control points never go below the baseline', () => {
    const p = smoothPath([[0, 100], [10, 10], [20, 100], [30, 100]], 100)
    expect(p.startsWith('M0.0 100.0 C')).toBe(true)
    const ys = [...p.matchAll(/-?\d+\.\d/g)].map(m => Number(m[0])).filter((_, i) => i % 2 === 1)
    expect(Math.max(...ys)).toBeLessThanOrEqual(100)
    expect(smoothPath([], 100)).toBe('')
  })
})
