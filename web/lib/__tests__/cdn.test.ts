import { cdnImg } from '../cdn'

describe('cdnImg', () => {
  it('asks the Shopify CDN for scale x the box width', () => {
    expect(cdnImg('https://cdn.shopify.com/a.jpg', 80, 2.5)).toBe('https://cdn.shopify.com/a.jpg?width=200')
    expect(cdnImg('https://cdn.shopify.com/a.jpg?v=1', 40)).toBe('https://cdn.shopify.com/a.jpg?v=1&width=80')
  })
  it('passes other urls and blanks through', () => {
    expect(cdnImg('https://example.com/a.jpg', 80, 2.5)).toBe('https://example.com/a.jpg')
    expect(cdnImg(null, 80)).toBe('')
  })
})
