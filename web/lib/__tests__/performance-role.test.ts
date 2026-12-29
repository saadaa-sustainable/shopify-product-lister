import { NextRequest } from 'next/server'
import { createHmac } from 'node:crypto'
import { proxy } from '../../proxy'
import { homeForRole, requireUser, STAFF_ROLES } from '../auth'
import { ROLE_LABEL } from '../member-view'
import { navItemsForRole } from '../nav-items'
import { ONE_TOOL_ROLES } from '../wallet-rules'

let cookie: string | undefined
jest.mock('jose', () => ({ jwtVerify: async (t: string) => ({ payload: JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()) }) }))
jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) }))
jest.mock('../user-store', () => ({ getMembersForSession: async () => [{ email: 'a@saadaa.in', name: 'A', role: 'performance' }], getEnvUsers: () => [] }))

const token = () => {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const body = `${part({ alg: 'HS256' })}.${part({ email: 'a@saadaa.in', name: 'A', role: 'performance' })}`
  return `${body}.${createHmac('sha256', process.env.AUTH_SECRET ?? 'dev-secret-change-me').update(body).digest('base64url')}`
}
const call = (path: string) => proxy(new NextRequest(new URL(path, 'https://lister.test'), { headers: { cookie: `auth=${token()}` } }))

describe('performance role (ads team): Ad links and nothing else', () => {
  it.each(['/ad-links', '/api/ad-links', '/api/ad-links?gender=women', '/api/auth/logout'])('opens %s', async path => {
    expect((await call(path)).status).toBe(200)
  })
  it.each(['/api/admin/users', '/api/shopify/colour-tags', '/api/shopify/upload-row', '/api/wallet', '/api/stock-price-drop', '/api/value-deals', '/api/ad-linksx'])('refuses %s', async path => {
    expect((await call(path)).status).toBe(403)
  })
  it.each(['/', '/home', '/admin', '/dashboard', '/wallet', '/value-deals', '/graphic', '/ad-linksx', '/a-page-added-later'])('sends %s to Ad links', async path => {
    const res = await call(path)
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('https://lister.test/ad-links')
  })
  it('lands on Ad links with that one menu item, and has a name in the User Panel', () => {
    expect(homeForRole('performance')).toBe('/ad-links')
    expect(navItemsForRole('performance').map(i => i.id)).toEqual(['ad-links'])
    expect(ROLE_LABEL.performance).toBe('Performance')
    expect(ONE_TOOL_ROLES.performance[0]).toBe(homeForRole('performance'))
  })
  it('a handler lets it in only when it says so', async () => {
    cookie = token()
    expect(((await requireUser()) as Response).status).toBe(403)
    expect(await requireUser([...STAFF_ROLES, 'performance'])).toMatchObject({ role: 'performance' })
  })
})
