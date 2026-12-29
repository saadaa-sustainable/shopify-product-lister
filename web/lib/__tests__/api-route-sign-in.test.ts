/**
 * Every API route handler must refuse a signed-out request by itself. proxy.ts checks too, but Next.js has
 * shipped several ways past the proxy, so it must never be the only check. A new route with no check fails here.
 */
import { readdirSync } from 'fs'
import { join, relative } from 'path'
import { NextRequest } from 'next/server'
import { requireUser } from '@/lib/auth'

// jose ships as ESM only, which this jest setup cannot load. The stand-in reads the session straight from the
// cookie; checking the signature is jose's job and proxy.ts's, not what is tested here.
jest.mock('jose', () => ({ SignJWT: class {}, jwtVerify: async (token: string) => ({ payload: JSON.parse(token) }) }))
// Next's server-only marker package is not installed for jest.
jest.mock('server-only', () => ({}), { virtual: true })

let mockToken: string | undefined
jest.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (mockToken ? { value: mockToken } : undefined) }),
}))

const API = join(__dirname, '..', '..', 'app', 'api')
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

/** Open on purpose: signing in and out. Nothing else belongs here. */
const PUBLIC = new Set(['auth/login', 'auth/google', 'auth/google/callback', 'auth/logout'])

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? routeFiles(join(dir, e.name)) : e.name === 'route.ts' ? [join(dir, e.name)] : [])
}
const routes = routeFiles(API).map(file => ({ file, name: relative(API, file).replace(/\\/g, '/').replace(/\/?route\.ts$/, '') }))

// With the store credit roles the session is also checked against the team list, so the person is put there too.
let mockMembers: { email: string; name: string; role: string }[] = []
jest.mock('@/lib/user-store', () => ({ ...jest.requireActual('@/lib/user-store'), getMembersForSession: async () => mockMembers }))

const signIn = (role: string) => {
  mockMembers = [{ email: 'a@saadaa.in', name: 'A', role }]
  mockToken = JSON.stringify(mockMembers[0])
}

const env = { ...process.env }
beforeAll(() => {
  // Nothing may leave the machine: no store, no keys, and any fetch fails.
  for (const k of Object.keys(process.env)) if (/^(SHOPIFY|GOOGLE|ANTHROPIC|SUPABASE|NEXT_PUBLIC|BLOB|RESEND|SMTP)/.test(k)) delete process.env[k]
  process.env.CRON_SECRET = 'cron-secret'
  process.env.SAADAA_LISTER_API_KEY = 'vault-key'
  process.env.SHOPIFY_WEBHOOK_SECRET = 'hook-secret'
  global.fetch = jest.fn(async () => { throw new Error('network call in a signed-out request') }) as unknown as typeof fetch
})
afterAll(() => { process.env = env })
beforeEach(() => { mockToken = undefined; mockMembers = [] })

describe('requireUser', () => {
  it('answers 401 with no session', async () => {
    const r = await requireUser()
    expect(r).toBeInstanceOf(Response)
    expect((r as Response).status).toBe(401)
  })

  it.each(['admin', 'uploader', 'graphic'])('lets the %s role through, as before', async role => {
    signIn(role)
    expect(await requireUser()).toMatchObject({ email: 'a@saadaa.in', role })
  })

  it.each(['wallet', 'wallet_lead', 'performance'])('answers 403 to the %s role (one tool only)', async role => {
    signIn(role)
    expect(((await requireUser()) as Response).status).toBe(403)
  })

  it('refuses a role that does not exist', async () => {
    signIn('made-up')
    expect([401, 403]).toContain(((await requireUser()) as Response).status)
  })

  it('answers 403 to a role outside the list a route passes', async () => {
    signIn('uploader')
    expect(((await requireUser(['admin'])) as Response).status).toBe(403)
  })
})

describe('API routes refuse a signed-out request in the handler', () => {
  it('finds the route files', () => {
    expect(routes.length).toBeGreaterThan(100)
    for (const name of PUBLIC) expect(routes.map(r => r.name)).toContain(name)
  })

  it.each(routes.filter(r => !PUBLIC.has(r.name)))('$name', async ({ file, name }) => {
    const mod = await import(file)
    const handlers = METHODS.filter(m => typeof mod[m] === 'function')
    expect(handlers.length).toBeGreaterThan(0)
    for (const method of handlers) {
      const req = new NextRequest(`https://lister.test/api/${name}`, method === 'GET' ? { method } : { method, body: '{}', headers: { 'content-type': 'application/json' } })
      const res: Response = await mod[method](req, { params: Promise.resolve({ id: '1', file: 'a.png' }) })
      expect(`${method} ${res.status}`).toMatch(new RegExp(`^${method} 40[13]$`))
    }
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

/** Store credit people (PR #136) open Wallet and nothing else. */
const WALLET = (name: string) => name === 'wallet' || name.startsWith('wallet/') || name === 'cron/wallet-sync'

describe('API routes refuse a signed-in role that is not staff', () => {
  it.each(routes.filter(r => !PUBLIC.has(r.name) && !WALLET(r.name)))('$name', async ({ file, name }) => {
    const mod = await import(file)
    for (const method of METHODS.filter(m => typeof mod[m] === 'function')) {
      signIn('wallet')
      const req = new NextRequest(`https://lister.test/api/${name}`, method === 'GET' ? { method } : { method, body: '{}', headers: { 'content-type': 'application/json' } })
      const res: Response = await mod[method](req, { params: Promise.resolve({ id: '1', file: 'a.png' }) })
      expect(`${method} ${res.status}`).toMatch(new RegExp(`^${method} 40[13]$`))
    }
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
