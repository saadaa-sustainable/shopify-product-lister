import { BRANDS, DEFAULT_BRAND_ID, getBrand, resolveBrandId, listBrands, publicBrand } from '@/lib/brands'
import { clientForBrand } from '@/lib/shopify-client'

describe('brand registry', () => {
  beforeAll(() => { process.env.WEAVE_SHOPIFY_STORE = 'weavebyshubhkari.myshopify.com' })

  it('has saadaa as default', () => {
    expect(DEFAULT_BRAND_ID).toBe('saadaa')
    expect(getBrand(DEFAULT_BRAND_ID).id).toBe('saadaa')
  })

  it('resolves valid id, falls back to default for junk', () => {
    expect(resolveBrandId('weave')).toBe('weave')
    expect(resolveBrandId('nonsense')).toBe('saadaa')
    expect(resolveBrandId(undefined)).toBe('saadaa')
  })

  it('lists all brands', () => {
    expect(listBrands().map(b => b.id).sort()).toEqual(['saadaa', 'weave'])
  })

  it('publicBrand exposes store domain from env, no token', () => {
    const pb = publicBrand(getBrand('weave'))
    expect(pb.storeDomain).toBe('weavebyshubhkari.myshopify.com')
    expect((pb as unknown as Record<string, unknown>).shopify).toBeUndefined()
  })
})

describe('clientForBrand', () => {
  it('builds a client from the brand env keys', () => {
    process.env.WEAVE_SHOPIFY_STORE = 'weavebyshubhkari.myshopify.com'
    process.env.WEAVE_SHOPIFY_ACCESS_TOKEN = 'shpat_test'
    const c = clientForBrand(getBrand('weave'))
    expect(c).toBeTruthy()
  })
  it('throws a clear error when creds missing', () => {
    delete process.env.SAADAA_SHOPIFY_STORE
    delete process.env.SAADAA_SHOPIFY_ACCESS_TOKEN
    expect(() => clientForBrand(getBrand('saadaa'))).toThrow(/saadaa/)
  })
})
