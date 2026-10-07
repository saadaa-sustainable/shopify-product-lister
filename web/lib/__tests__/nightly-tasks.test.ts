import { readBody, runIdFrom, taskBase } from '../nightly-tasks'

describe('nightly task helpers', () => {
  it('calls the production domain when Vercel provides it', () => {
    expect(taskBase('https://dpl-abc.vercel.app/api/cron/nightly', 'product-lister-saadaa.vercel.app'))
      .toBe('https://product-lister-saadaa.vercel.app')
    expect(taskBase('http://localhost:3000/api/cron/nightly', undefined)).toBe('http://localhost:3000/api/cron/nightly')
  })

  it('keeps JSON bodies and turns HTML replies into a readable error', async () => {
    expect(await readBody(new Response('{"updated":3}'))).toEqual({ updated: 3 })
    const html = await readBody(new Response('<!doctype html><title>Authentication Required</title>', { status: 401 }))
    expect(html.error).toMatch(/^HTTP 401: <!doctype html>/)
  })
})

describe('runIdFrom', () => {
  const ENV = { ...process.env }
  afterEach(() => { process.env = { ...ENV } })
  const id = '0b6f0a52-3f6e-4c1e-9d8a-2a4b5c6d7e8f'
  const req = (h: Record<string, string>) => new Request('https://x/api', { headers: h })

  it('takes a uuid x-run-id only from a CRON_SECRET caller', () => {
    process.env.CRON_SECRET = 's'
    expect(runIdFrom(req({ 'x-cron-key': 's', 'x-run-id': id }))).toBe(id)
    expect(runIdFrom(req({ authorization: 'Bearer s', 'x-run-id': id }))).toBe(id)
    expect(runIdFrom(req({ 'x-run-id': id }))).toBeNull()
    expect(runIdFrom(req({ 'x-cron-key': 'nope', 'x-run-id': id }))).toBeNull()
    expect(runIdFrom(req({ 'x-cron-key': 's', 'x-run-id': 'not-a-uuid' }))).toBeNull()
    expect(runIdFrom(req({ 'x-cron-key': 's' }))).toBeNull()
    delete process.env.CRON_SECRET
    expect(runIdFrom(req({ 'x-cron-key': 's', 'x-run-id': id }))).toBeNull()
  })
})
