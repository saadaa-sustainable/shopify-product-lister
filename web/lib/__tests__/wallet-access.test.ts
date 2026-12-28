import { NextRequest } from 'next/server'
import { createHmac } from 'node:crypto'
import { proxy } from '../../proxy'
import { navItemsForRole } from '../nav-items'
import { checkAdjust, checkSheet, limitError, maySendAgain, pathOpenToRole, teamAddError, teamRemoveError, walletLimit } from '../wallet-rules'
import { getSessionUser, homeForRole } from '../auth'
import { getEnvUsers, getMembersForSession } from '../user-store'

let cookie: string | undefined
// jose is ESM only (jest cannot load it): the signature is checked for real by the proxy tests above.
jest.mock('jose', () => ({ jwtVerify: async (t: string) => ({ payload: JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()) }) }))
jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) }))
jest.mock('../user-store', () => ({ getMembersForSession: jest.fn(), getEnvUsers: jest.fn(() => []) }))

const token = async (role: string, email = 'a@saadaa.in') => {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const body = `${part({ alg: 'HS256' })}.${part({ email, name: 'Old name', role })}`
  return `${body}.${createHmac('sha256', process.env.AUTH_SECRET ?? 'dev-secret-change-me').update(body).digest('base64url')}`
}

const ALLOWED = ['/wallet', '/wallet/anything', '/api/wallet', '/api/wallet/bulk', '/api/wallet/team', '/api/auth/logout']
const REFUSED_APIS = ['/api/shopify/upload-row', '/api/admin/users', '/api/cron/wallet-sync', '/api/sheets', '/api/changelog', '/api/lister-history', '/api/walletx', '/api/auth/anything-new', '/api/a-route-added-later']
const REFUSED_PAGES = ['/', '/home', '/admin', '/dashboard', '/giftcards', '/changelog', '/walletx', '/a-page-added-later']

describe.each(['wallet', 'wallet_lead'])('proxy allow-list for %s', role => {
  const call = async (path: string) => proxy(new NextRequest(new URL(path, 'https://lister.test'), { headers: { cookie: `auth=${await token(role)}` } }))

  it.each(ALLOWED)('lets %s through', async path => {
    expect(pathOpenToRole(role, path)).toBe(true)
    expect((await call(path)).status).toBe(200)
  })
  it.each(REFUSED_APIS)('answers 403 JSON on %s', async path => {
    const res = await call(path)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Forbidden' })
  })
  it.each(REFUSED_PAGES)('sends %s to /wallet', async path => {
    const res = await call(path)
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('https://lister.test/wallet')
  })
  it('lands on /wallet with one menu item', () => {
    expect(homeForRole(role as 'wallet')).toBe('/wallet')
    expect(navItemsForRole(role).map(i => i.id)).toEqual(['wallet'])
  })
})

it('leaves the other roles as they were', async () => {
  for (const role of ['admin', 'uploader', 'graphic']) expect(pathOpenToRole(role, '/api/shopify/upload-row')).toBe(true)
  const res = await proxy(new NextRequest(new URL('/admin', 'https://lister.test'), { headers: { cookie: `auth=${await token('uploader')}` } }))
  expect(res.headers.get('location')).toBe('https://lister.test/dashboard')
  expect(navItemsForRole('uploader').map(i => i.id)).not.toContain('wallet')
  expect(navItemsForRole('admin').map(i => i.id)).toContain('wallet')
})

describe('limits', () => {
  const LOW = 'Above your limit of ₹500. Ask a store credit lead or an admin to give it.'
  const LEAD = 'Above your limit of ₹2,000. Ask an admin to give it.'
  const add = (role: string, amount: number, direction = 'credit') =>
    checkAdjust({ direction, kind: direction === 'credit' ? 'goodwill' : 'correction', amount, reason: 'Late delivery' }, 100_000, '2026-12-28', role)

  it.each([['wallet', 500, LOW], ['wallet_lead', 2000, LEAD]] as const)('%s: add and deduct up to %i', (role, max, message) => {
    expect(walletLimit(role)).toBe(max)
    for (const d of ['credit', 'debit']) {
      expect(add(role, max, d)).toHaveProperty('value')
      expect(add(role, max + 0.01, d)).toEqual({ error: message })
    }
    expect(limitError(role, max)).toBeNull()
  })
  it('admin stays at ₹50,000, and an unknown role gets nothing', () => {
    expect(add('admin', 50_000)).toHaveProperty('value')
    expect(add('admin', 50_001)).toEqual({ error: 'One line can move at most ₹50,000' })
    expect(walletLimit('uploader')).toBe(0)
    expect(add('uploader', 1)).toHaveProperty('error')
  })
  it('marks sheet rows above the limit as rows to fix', () => {
    const csv = 'phone_or_email,amount,type,reason\n9876543210,2000,add,ok row\n9876543211,2001,add,too big\n9876543212,2500,deduct,too big'
    const r = checkSheet(csv, '2026-12-28', 'wallet_lead')
    if ('error' in r) throw new Error(r.error)
    expect(r.rows.map(x => x.problem)).toEqual([null, LEAD, LEAD])
    const admin = checkSheet(csv, '2026-12-28', 'admin')
    expect('rows' in admin && admin.rows.every(x => x.check === 'ready')).toBe(true)
  })
})

it('"send again": a team member only on their own line', () => {
  expect(maySendAgain('wallet', 'a@saadaa.in', 'a@saadaa.in')).toBe(true)
  expect(maySendAgain('wallet', 'a@saadaa.in', 'b@saadaa.in')).toBe(false)
  expect(maySendAgain('wallet', 'a@saadaa.in', null)).toBe(false)
  expect(maySendAgain('wallet_lead', 'a@saadaa.in', 'b@saadaa.in')).toBe(true)
  expect(maySendAgain('admin', 'a@saadaa.in', null)).toBe(true)
  expect(maySendAgain('uploader', 'a@saadaa.in', 'a@saadaa.in')).toBe(false)
})

describe('team rules', () => {
  const lead = { email: 'lead@saadaa.in', role: 'wallet_lead' }
  const admin = { email: 'boss@saadaa.in', role: 'admin' }
  const m = (role: string, email = 'x@saadaa.in') => ({ email, role, status: 'active' })

  it('a lead adds only role wallet; an admin may add either', () => {
    expect(teamAddError('wallet_lead', 'wallet')).toBeNull()
    for (const role of ['wallet_lead', 'admin', 'uploader', 'graphic']) expect(teamAddError('wallet_lead', role)).not.toBeNull()
    expect(teamAddError('admin', 'wallet_lead')).toBeNull()
    expect(teamAddError('admin', 'admin')).not.toBeNull()
    expect(teamAddError('wallet', 'wallet')).not.toBeNull()
  })
  it('never takes over an existing member', () => {
    for (const role of ['admin', 'uploader', 'graphic', 'wallet', 'wallet_lead']) expect(teamAddError('wallet_lead', 'wallet', m(role))).not.toBeNull()
    expect(teamAddError('admin', 'wallet', { ...m('wallet'), status: 'deactivated' })).toMatch(/deactivated/)
  })
  it('a lead removes only wallet members, never themselves, a lead or an admin', () => {
    expect(teamRemoveError(lead, m('wallet'))).toBeNull()
    for (const role of ['wallet_lead', 'admin', 'uploader', 'graphic']) expect(teamRemoveError(lead, m(role))).not.toBeNull()
    expect(teamRemoveError(lead, m('wallet', lead.email))).not.toBeNull()
    expect(teamRemoveError(admin, m('wallet_lead'))).toBeNull()
    expect(teamRemoveError(admin, m('uploader'))).not.toBeNull()
    expect(teamRemoveError({ email: 'w@saadaa.in', role: 'wallet' }, m('wallet'))).not.toBeNull()
  })
})

describe('getSessionUser', () => {
  const member = (over: object = {}) => ({ email: 'a@saadaa.in', name: 'Asha', role: 'wallet', status: 'active', ...over })
  const sheet = (rows: object[]) => jest.mocked(getMembersForSession).mockResolvedValue(rows as Awaited<ReturnType<typeof getMembersForSession>>)
  beforeEach(async () => { cookie = await token('admin') })

  it('uses the current role and name, not the cookie', async () => {
    sheet([member()])
    expect(await getSessionUser()).toMatchObject({ email: 'a@saadaa.in', name: 'Asha', role: 'wallet' })
  })
  it.each([['removed', []], ['deactivated', [member({ status: 'deactivated' })]], ['on an unknown role', [member({ role: '' })]]])('is null when %s', async (_, rows) => {
    sheet([...rows, member({ email: 'someone@saadaa.in' })])
    expect(await getSessionUser()).toBeNull()
  })
  it.each(['admin', 'uploader', 'graphic'])('still signs in %s', async role => {
    sheet([member({ role })])
    expect((await getSessionUser())?.role).toBe(role)
  })
  it('is null, not a crash, when the sheet cannot be read', async () => {
    jest.mocked(getMembersForSession).mockRejectedValue(new Error('429'))
    expect(await getSessionUser()).toBeNull()
  })
  it('falls back to the USERS env list when no sheet is configured', async () => {
    sheet([])
    jest.mocked(getEnvUsers).mockReturnValueOnce([{ email: 'a@saadaa.in', name: 'Env', role: 'uploader', password: 'x' }])
    expect((await getSessionUser())?.role).toBe('uploader')
  })
})
