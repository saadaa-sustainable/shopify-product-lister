import { createHmac } from 'node:crypto'
import { validHmac } from '@/lib/shopify-webhook'

describe('validHmac', () => {
  const body = '{"admin_graphql_api_id":"gid://shopify/Order/1"}'
  const sign = (secret: string, raw = body) => createHmac('sha256', secret).update(raw, 'utf8').digest('base64')

  it('accepts only a body signed with the secret', () => {
    expect(validHmac(body, sign('s3cret'), 's3cret')).toBe(true)
    expect(validHmac(body, sign('other'), 's3cret')).toBe(false)
    expect(validHmac(body + ' ', sign('s3cret'), 's3cret')).toBe(false)
  })
  it('refuses everything when unconfigured or unsigned', () => {
    expect(validHmac(body, sign('s3cret'), undefined)).toBe(false)
    expect(validHmac(body, null, 's3cret')).toBe(false)
    expect(validHmac(body, 'garbage', 's3cret')).toBe(false)
  })
})
