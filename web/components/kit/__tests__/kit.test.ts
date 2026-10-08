import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CoverRing, { ringGeometry } from '../CoverRing'
import StatStrip from '../StatStrip'
import StickyTabs from '../StickyTabs'
import Glyph, { GLYPH_KINDS } from '../Glyph'
import DateRangePicker from '../DateRangePicker'

describe('CoverRing', () => {
  it('maps value to arc offset and end dot, clamped to 0–100', () => {
    const half = ringGeometry(50)
    expect(half.offset).toBeCloseTo(half.circ / 2)
    expect(half.dotX).toBeCloseTo(-44)
    expect(ringGeometry(150).offset).toBeCloseTo(0)
    expect(ringGeometry(-5).pct).toBe(0)
    expect(ringGeometry(NaN).pct).toBe(0)
  })

  it('renders 24 ticks, the value as HTML text, label and sub', () => {
    const html = renderToStaticMarkup(h(CoverRing, { value: 91, label: 'Fit', sub: '4,287 mapped' }))
    expect(html.match(/<line /g)).toHaveLength(24)
    expect(html).toContain('<span class="k-ringval">91%</span>')
    expect(html).toContain('Fit')
    expect(html).toContain('4,287 mapped')
    expect(html).toContain('k-ring-arc')
  })

  it('draws no arc at 0%', () => {
    expect(renderToStaticMarkup(h(CoverRing, { value: 0 }))).not.toContain('k-ring-arc')
  })
})

describe('StatStrip', () => {
  it('renders one equal column per stat with tone dots', () => {
    const html = renderToStaticMarkup(h(StatStrip, { items: [{ value: '113', label: 'codes', tone: 'red' }, { value: '57', label: 'colours' }] }))
    expect(html).toContain('--n:2')
    expect(html.match(/class="k-sv"/g)).toHaveLength(2)
    expect(html.match(/class="k-dot"/g)).toHaveLength(1)
  })
})

describe('StickyTabs', () => {
  const items = [{ id: 'a', label: 'All' }, { id: 'b', label: 'Errors', count: 5 }]

  it('anchor mode: links to #id, first is active', () => {
    const html = renderToStaticMarkup(h(StickyTabs, { items }))
    expect(html).toContain('href="#a"')
    expect(html).toContain('class="k-tab on" aria-current="location"')
    expect(html).toContain('Errors · 5')
  })

  it('state mode: buttons with aria-pressed on the controlled value', () => {
    const html = renderToStaticMarkup(h(StickyTabs, { items, value: 'b', onChange: () => {} }))
    expect(html).not.toContain('href=')
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(html).toMatch(/class="k-tab on" aria-pressed="true">Errors/)
  })
})

describe('Glyph', () => {
  it('has 24 kinds, each with exactly one animated part', () => {
    expect(GLYPH_KINDS).toHaveLength(24)
    for (const kind of GLYPH_KINDS) {
      const html = renderToStaticMarkup(h(Glyph, { kind }))
      expect(html.match(/k-a-/g)).toHaveLength(1)
    }
  })

  it('only loops when live', () => {
    expect(renderToStaticMarkup(h(Glyph, { kind: 'home' }))).not.toContain('is-live')
    expect(renderToStaticMarkup(h(Glyph, { kind: 'home', live: true }))).toContain('is-live')
  })
})

describe('DateRangePicker', () => {
  const pick = (value: { from: string; to: string }, disabled = false) =>
    renderToStaticMarkup(h(DateRangePicker, { value, onChange: () => {}, today: '2026-10-08', label: 'Period', disabled }))
  it('shows the range on a closed pill', () => {
    expect(pick({ from: '', to: '' })).toContain('<span>Lifetime</span>')
    expect(pick({ from: '2026-01-01', to: '2026-03-31' })).toContain('aria-label="Period: 1 Jan – 31 Mar 2026"')
    expect(pick({ from: '2026-01-01', to: '2026-03-31' })).toContain('aria-expanded="false"')
  })
  it('can be disabled', () => expect(pick({ from: '', to: '' }, true)).toContain('disabled=""'))
})
