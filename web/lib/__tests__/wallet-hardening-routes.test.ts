import { NextRequest } from 'next/server'
import { DELETE as teamDelete, POST as teamPost } from '@/app/api/wallet/team/route'
import { DELETE as adminDelete, PATCH as adminPatch, POST as adminPost } from '@/app/api/admin/users/route'
import { POST as walletPost } from '@/app/api/wallet/route'
import LoginPage from '@/app/login/page'
import { redirect } from 'next/navigation'
import { getCookieUser, getSessionUser } from '@/lib/auth'
import { getLine, resendLine } from '@/lib/wallet'
import { addAuthUser, getAuthUsers, getFreshAuthUsers, removeAuthUser, updateAuthUserName, updateAuthUserRole } from '@/lib/user-store'
import { sendEmail, sendInvite } from '@/lib/email'
import { escapeHtml } from '@/lib/safe-text'
import { inviteMember } from '@/lib/member-actions'

jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn(), getCookieUser: jest.fn(), homeForRole: (r: string) => `/home-of-${r}` }))
jest.mock('next/navigation', () => ({ redirect: jest.fn() }))
jest.mock('@/components/auth/LoginFrame', () => ({ LoginFrame: () => null }))
jest.mock('@/lib/google-oauth', () => ({ googleConfigured: () => true }))
jest.mock('@/lib/wallet', () => ({ getLine: jest.fn(), resendLine: jest.fn(), KeyReused: class extends Error {} }))
jest.mock('@/lib/wallet-bulk', () => ({}))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn(() => ({})) }))
jest.mock('@/lib/lister-db', () => ({ listerDbEnabled: () => true }))
jest.mock('@/lib/change-log', () => ({ logChange: jest.fn() }))
jest.mock('@/lib/email', () => ({ sendEmail: jest.fn(), sendInvite: jest.fn(async () => true) }))
jest.mock('@/lib/user-store', () => ({
  addAuthUser: jest.fn(), removeAuthUser: jest.fn(), getFreshAuthUsers: jest.fn(), getAuthUsers: jest.fn(),
  updateAuthUserName: jest.fn(), updateAuthUserRole: jest.fn(), updateAuthUserNotes: jest.fn(), updateAuthUserStatus: jest.fn(),
}))

const as = (role: string, email = `${role}@saadaa.in`) =>
  jest.mocked(getSessionUser).mockResolvedValue({ email, name: role, role } as Awaited<ReturnType<typeof getSessionUser>>)
const req = (path: string, body: unknown, method = 'POST') => new NextRequest(new URL(path, 'https://lister.test'), { method, body: JSON.stringify(body) })
type Person = { email: string; name: string; role: string; status: string }
const m = (email: string, role = 'wallet', status = 'active'): Person => ({ email, name: 'N', role, status })
let people: Person[] = []
beforeEach(() => {
  jest.clearAllMocks()
  delete process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN
  people = []
  jest.mocked(getFreshAuthUsers).mockImplementation(async () => people as never)
  jest.mocked(getAuthUsers).mockImplementation(async () => people as never)
  jest.mocked(addAuthUser).mockImplementation(async u => { people.push(m(u.email, u.role)) })
  jest.mocked(removeAuthUser).mockImplementation(async e => { people = people.filter(p => p.email !== e) })
  jest.mocked(resendLine).mockResolvedValue({ id: 7, status: 'synced' } as never)
})

const add = (body: object) => teamPost(req('/api/wallet/team', body))
const remove = (email: string) => teamDelete(req('/api/wallet/team', { email }, 'DELETE'))

describe('a lead cannot undo a deactivation', () => {
  it('delete then add stays refused', async () => {
    as('wallet_lead')
    people = [m('w@saadaa.in', 'wallet', 'deactivated')]
    const res = await remove('w@saadaa.in')
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('This person is deactivated. Ask an admin.')
    expect((await add({ email: 'w@saadaa.in' })).status).toBe(409)
    expect(removeAuthUser).not.toHaveBeenCalled()
    expect(addAuthUser).not.toHaveBeenCalled()
  })
  it('checks every row for the address before removing them all', async () => {
    as('wallet_lead')
    for (const second of [m('w@saadaa.in', 'wallet', 'deactivated'), m('w@saadaa.in', 'admin')]) {
      people = [m('w@saadaa.in'), second]
      expect((await remove('w@saadaa.in')).status).toBe(403)
    }
    expect(removeAuthUser).not.toHaveBeenCalled()
  })
  it('an admin may remove a deactivated member', async () => {
    as('admin')
    people = [m('w@saadaa.in', 'wallet', 'deactivated')]
    expect((await remove('w@saadaa.in')).status).toBe(200)
  })
})

describe('the user panel counts people, not rows', () => {
  it('keeps the last admin when their row is doubled', async () => {
    as('admin', 'other@saadaa.in')
    people = [m('boss@saadaa.in', 'admin'), m('boss@saadaa.in', 'admin')]
    expect((await adminPatch(req('/api/admin/users', { email: 'boss@saadaa.in', role: 'uploader', reason: 'x' }, 'PATCH'))).status).toBe(400)
    expect((await adminDelete(req('/api/admin/users', { email: 'boss@saadaa.in' }, 'DELETE'))).status).toBe(400)
    people = [m('w@saadaa.in'), m('w@saadaa.in', 'admin'), m('boss2@saadaa.in', 'uploader')]
    expect((await adminDelete(req('/api/admin/users', { email: 'w@saadaa.in' }, 'DELETE'))).status).toBe(400)
    expect(updateAuthUserRole).not.toHaveBeenCalled()
    expect(removeAuthUser).not.toHaveBeenCalled()
  })
})

const BAD_NAMES = ['=1+1', '<img src=x onerror=alert(1)>', 'a\tb', 'a\nb', 'x'.repeat(61), 'Ravi 2', '@SUM(A1)']
const BAD_EMAILS = ['=cmd@saadaa.in', '+a@saadaa.in', '-a@saadaa.in', '@a@saadaa.in', 'a\u0001b@saadaa.in', 'a b@saadaa.in']

describe('hostile names and addresses are refused on both routes', () => {
  it.each(BAD_NAMES)('name %j', async name => {
    as('admin')
    for (const res of [await add({ email: 'n@saadaa.in', name }), await adminPost(req('/api/admin/users', { email: 'n@saadaa.in', name, role: 'uploader' }))]) {
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe('Use letters only in the name')
    }
    people = [m('w@saadaa.in')]
    expect((await adminPatch(req('/api/admin/users', { email: 'w@saadaa.in', name, reason: 'x' }, 'PATCH'))).status).toBe(400)
    expect(addAuthUser).not.toHaveBeenCalled()
    expect(updateAuthUserName).not.toHaveBeenCalled()
  })
  it.each(BAD_EMAILS)('address %j', async email => {
    as('admin')
    expect((await add({ email })).status).toBe(400)
    expect((await adminPost(req('/api/admin/users', { email, name: 'Asha', role: 'uploader' }))).status).toBe(400)
    expect(addAuthUser).not.toHaveBeenCalled()
  })
  it('refuses an address with an apostrophe in front (Sheets drops it, making a second row for a member)', async () => {
    as('wallet_lead')
    expect((await add({ email: "'w@saadaa.in" })).status).toBe(400)
    expect(addAuthUser).not.toHaveBeenCalled()
  })
  it('accepts real names, and makes a clean one from the address when blank', async () => {
    as('admin')
    expect((await add({ email: 'a@saadaa.in', name: "Zoë D'Souza-नेहा Jr." })).status).toBe(200)
    expect((await add({ email: 'b@saadaa.in', name: 'D’Souza' })).status).toBe(200) // phone keyboards type the curly one
    expect((await add({ email: 'yash.arya2_x@saadaa.in' })).status).toBe(200)
    expect(jest.mocked(addAuthUser).mock.calls.map(c => c[0].name)).toEqual(["Zoë D'Souza-नेहा Jr.", 'D’Souza', 'yash.arya x'])
  })
})

describe('email HTML', () => {
  const X = '<a href="x">&\'</a>'
  it('escapeHtml', () => {
    expect(escapeHtml(X)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;')
    expect(escapeHtml('Asha Kumari')).toBe('Asha Kumari')
  })
  it('the invite escapes every value it puts in', async () => {
    const { sendInvite: real } = jest.requireActual('@/lib/email')
    process.env.GOOGLE_APPS_SCRIPT_EMAIL_URL = 'https://mail.test'
    const f = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response)
    await real({ to: X, name: X, role: X, invitedBy: X, loginUrl: X })
    const { html } = JSON.parse(f.mock.calls[0][1]!.body as string)
    expect(html).not.toContain('<a href="x">')
    expect(html).toContain('&lt;a href=')
    f.mockRestore()
    delete process.env.GOOGLE_APPS_SCRIPT_EMAIL_URL
  })
  it('the team notices escape theirs', async () => {
    await inviteMember({ email: X, name: X, role: 'admin' }, { email: X, name: X, role: 'wallet', status: 'deactivated', notes: '' }, 'https://lister.test')
    expect(JSON.stringify(jest.mocked(sendEmail).mock.calls[0][2])).not.toContain('<a')
    expect(sendInvite).not.toHaveBeenCalled()
  })
})

describe('"send again" respects the current limit', () => {
  const resend = () => walletPost(req('/api/wallet', { action: 'resend', id: 7 }))
  it.each([['wallet', 500, 'a store credit lead or an admin'], ['wallet_lead', 2000, 'an admin']] as const)('%s: own or any line above %i is refused', async (role, max, ask) => {
    as(role)
    jest.mocked(getLine).mockResolvedValue({ actor: `${role}@saadaa.in`, amount: 50_000 } as never)
    const res = await resend()
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe(`Above your limit of ₹${max.toLocaleString('en-IN')}. Ask ${ask} to give it.`)
    expect(resendLine).not.toHaveBeenCalled()
    jest.mocked(getLine).mockResolvedValue({ actor: `${role}@saadaa.in`, amount: max } as never)
    expect((await resend()).status).toBe(200)
  })
  it('a missing line is not sent', async () => {
    as('wallet_lead')
    jest.mocked(getLine).mockResolvedValue(null as never)
    expect((await resend()).status).toBe(404)
    expect(resendLine).not.toHaveBeenCalled()
  })
})

describe('/login loop guard', () => {
  const visit = async (cookieRole: string | null, currentRole: string | null) => {
    jest.mocked(getSessionUser).mockResolvedValue(currentRole ? { role: currentRole } as never : null)
    jest.mocked(getCookieUser).mockResolvedValue(cookieRole ? { role: cookieRole } as never : null)
    await LoginPage()
  }
  it('sends a signed-in member home only when the cookie role is still theirs', async () => {
    await visit('wallet', 'wallet')
    expect(redirect).toHaveBeenCalledWith('/home-of-wallet')
    jest.mocked(redirect).mockClear()
    await visit('wallet', 'uploader')
    await visit('uploader', 'graphic')
    await visit('admin', null)
    expect(redirect).not.toHaveBeenCalled()
  })
})
