import { parseNavUrl, collectionHandleOf, accordionLinks, linksToHtml } from '../nav-link'

describe('parseNavUrl', () => {
  // The bug this replaces: every shopify://pages/... row was checked as a collection
  // handle, found missing, and flagged "dead link" while the page existed perfectly well.
  it('tells a page target from a collection target', () => {
    expect(parseNavUrl('shopify://pages/wash-care')).toEqual({ kind: 'page', handle: 'wash-care' })
    expect(parseNavUrl('shopify://collections/bundles')).toEqual({ kind: 'collection', handle: 'bundles' })
  })

  it('leaves targets it cannot check alone', () => {
    expect(parseNavUrl('https://saadaa.in/apps/return_prime').kind).toBe('external')
    expect(parseNavUrl('shopify://products/some-kurta').kind).toBe('external')
    expect(parseNavUrl('').kind).toBe('none')
  })

  it('reads handles out of full and root-relative urls', () => {
    expect(parseNavUrl('https://saadaa.in/collections/linen').handle).toBe('linen')
    expect(parseNavUrl('/pages/about-us')).toEqual({ kind: 'page', handle: 'about-us' })
  })

  it('treats a bare word as a collection handle', () => {
    expect(parseNavUrl('summer-linen')).toEqual({ kind: 'collection', handle: 'summer-linen' })
  })

  it('only offers a handle to the collection picker for collection rows', () => {
    expect(collectionHandleOf('shopify://collections/bundles')).toBe('bundles')
    expect(collectionHandleOf('shopify://pages/wash-care')).toBe('')
  })
})

describe('accordionLinks', () => {
  it('lists what a text accordion contains', () => {
    const html = '<p><a href="/pages/about-us" title="About Us">About Us</a><br/><a href="/pages/contact-us">Contact Us</a></p>'
    expect(accordionLinks(html)).toEqual([
      { label: 'About Us', href: '/pages/about-us' },
      { label: 'Contact Us', href: '/pages/contact-us' },
    ])
  })

  it('falls back to the href when the label is only markup', () => {
    expect(accordionLinks('<a href="/x"><span></span></a>')).toEqual([{ label: '/x', href: '/x' }])
  })

  it('returns nothing for empty content', () => {
    expect(accordionLinks('')).toEqual([])
  })
})

describe('linksToHtml', () => {
  it('round-trips the links a drawer accordion holds', () => {
    const links = [
      { label: 'About Us', href: '/pages/about-us' },
      { label: 'Contact Us', href: '/pages/contact-us' },
    ]
    expect(accordionLinks(linksToHtml(links))).toEqual(links)
  })

  it('escapes a label or href that carries markup', () => {
    const html = linksToHtml([{ label: 'Tom & "Jerry"', href: '/pages/a?b=1&c=2' }])
    expect(html).not.toContain('"Jerry"')
    expect(accordionLinks(html)[0]).toEqual({ label: 'Tom & "Jerry"', href: '/pages/a?b=1&c=2' })
  })

  it('drops blank rows and yields nothing for an empty list', () => {
    expect(linksToHtml([])).toBe('')
    expect(accordionLinks(linksToHtml([{ label: '', href: '' }, { label: 'X', href: '/x' }]))).toHaveLength(1)
  })
})
