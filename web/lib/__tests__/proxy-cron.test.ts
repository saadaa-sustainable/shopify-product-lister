import { NextRequest } from 'next/server'
import { isCronRequest, proxy } from '../../proxy'

const req = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(new URL(path, 'https://lister.test'), { headers })

describe('proxy cron pass-through', () => {
  const prev = process.env.CRON_SECRET
  beforeEach(() => { process.env.CRON_SECRET = 's3cret' })
  afterAll(() => { process.env.CRON_SECRET = prev })

  it('accepts the Vercel Cron bearer and the x-cron-key header', () => {
    expect(isCronRequest(req('/api/cron/nightly', { authorization: 'Bearer s3cret' }))).toBe(true)
    expect(isCronRequest(req('/api/shopify/size-charts', { 'x-cron-key': 's3cret' }))).toBe(true)
  })

  it('rejects wrong, missing or unset secrets', () => {
    expect(isCronRequest(req('/api/cron/nightly', { authorization: 'Bearer nope' }))).toBe(false)
    expect(isCronRequest(req('/api/cron/nightly', { 'user-agent': 'vercel-cron/1.0' }))).toBe(false)
    delete process.env.CRON_SECRET
    expect(isCronRequest(req('/api/cron/nightly', { authorization: 'Bearer ' }))).toBe(false)
  })

  it('lets a cron call through but still 401s a cookie-less API call', async () => {
    const ok = await proxy(req('/api/cron/nightly', { authorization: 'Bearer s3cret' }))
    expect(ok.status).toBe(200)
    const denied = await proxy(req('/api/cron/nightly'))
    expect(denied.status).toBe(401)
  })
})
