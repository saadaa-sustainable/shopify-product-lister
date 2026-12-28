import { NextRequest } from 'next/server'
import { GET as walletGet, POST as walletPost } from '@/app/api/wallet/route'
import { GET as bulkGet, POST as bulkPost } from '@/app/api/wallet/bulk/route'
import { DELETE as teamDelete, GET as teamGet, POST as teamPost } from '@/app/api/wallet/team/route'
import { GET as syncDry } from '@/app/api/cron/wallet-sync/route'
import { getSessionUser } from '@/lib/auth'
import { getLine, postLine, recordedLine, resendLine, syncAccount } from '@/lib/wallet'
import { cancelBatch, createBatch, getBatch, hasRowAbove, runBatch } from '@/lib/wallet-bulk'
import { addAuthUser, getFreshAuthUsers, removeAuthUser } from '@/lib/user-store'
import { sendInvite } from '@/lib/email'
import { logChange } from '@/lib/change-log'

jest.mock('@/lib/auth', () => ({ getSessionUser: jest.fn() }))
jest.mock('@/lib/wallet', () => ({
  accountsFor: jest.fn(), customerCard: jest.fn(() => ({ balance: 10_000, name: 'C' })), getAccount: jest.fn(), getCustomer: jest.fn(async () => ({})), getLine: jest.fn(),
  KeyReused: class extends Error {}, listAccounts: jest.fn(), later: jest.fn(), listLines: jest.fn(), overview: jest.fn(async () => ({ figures: 1 })), postLine: jest.fn(),
  recordedLine: jest.fn(), resendLine: jest.fn(), searchCustomers: jest.fn(), syncAccount: jest.fn(), discoverHolders: jest.fn(), importHolder: jest.fn(), staleAccounts: jest.fn(), stalePending: jest.fn(),
}))
jest.mock('@/lib/wallet-bulk', () => ({ cancelBatch: jest.fn(), createBatch: jest.fn(), getBatch: jest.fn(), hasRowAbove: jest.fn(), listBatches: jest.fn(async () => []), runBatch: jest.fn() }))
jest.mock('@/lib/wallet-job', () => ({ JOB_MIN_ROWS: 300, advanceJob: jest.fn(), startJob: jest.fn() }))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: jest.fn(() => ({})) }))
jest.mock('@/lib/lister-db', () => ({ listerDbEnabled: () => true }))
jest.mock('@/lib/change-log', () => ({ logChange: jest.fn() }))
jest.mock('@/lib/email', () => ({ sendEmail: jest.fn(), sendInvite: jest.fn(async () => true) }))
jest.mock('@/lib/user-store', () => ({ addAuthUser: jest.fn(), removeAuthUser: jest.fn(), getFreshAuthUsers: jest.fn(), getAuthUsers: jest.fn() }))

const as = (role: string, email = `${role}@saadaa.in`) =>
  jest.mocked(getSessionUser).mockResolvedValue({ email, name: role, role } as Awaited<ReturnType<typeof getSessionUser>>)
const req = (path: string, body?: unknown, method = 'POST') =>
  new NextRequest(new URL(path, 'https://lister.test'), body ? { method, body: JSON.stringify(body) } : {})
const adjust = (amount: number) => walletPost(req('/api/wallet', { action: 'adjust', customerId: '1', key: 'adj:12345678', direction: 'credit', kind: 'goodwill', amount, reason: 'Late delivery', confirm: true }))
const env = { ...process.env }
beforeEach(() => {
  jest.clearAllMocks()
  delete process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN
  jest.mocked(recordedLine).mockResolvedValue(null)
  jest.mocked(postLine).mockResolvedValue({ line: { id: 1, status: 'synced' }, repeated: true, account: null } as never)
  jest.mocked(resendLine).mockResolvedValue({ id: 7, status: 'synced' } as never)
})
afterAll(() => { process.env = env })

describe('/api/wallet', () => {
  it.each(['wallet', 'wallet_lead', 'admin'])('%s reads and syncs', async role => {
    as(role)
    expect((await walletGet(req('/api/wallet'))).status).toBe(200)
    expect((await walletPost(req('/api/wallet', { action: 'sync', customerId: '1' }))).status).toBe(200)
    expect(syncAccount).toHaveBeenCalled()
  })
  it.each(['uploader', 'graphic'])('%s gets 403', async role => {
    as(role)
    expect((await walletGet(req('/api/wallet'))).status).toBe(403)
    expect((await adjust(1)).status).toBe(403)
  })
  it.each([['wallet', 500], ['wallet_lead', 2000], ['admin', 50_000]] as const)('%s can give %i and not a rupee more', async (role, max) => {
    as(role)
    expect((await adjust(max)).status).toBe(200)
    expect((await adjust(max + 1)).status).toBe(400)
    expect(postLine).toHaveBeenCalledTimes(1)
  })
  it('a team member sends again only their own line', async () => {
    as('wallet')
    jest.mocked(getLine).mockResolvedValueOnce({ actor: 'other@saadaa.in', amount: 100 } as never)
    expect((await walletPost(req('/api/wallet', { action: 'resend', id: 7 }))).status).toBe(403)
    expect(resendLine).not.toHaveBeenCalled()
    jest.mocked(getLine).mockResolvedValueOnce({ actor: 'wallet@saadaa.in', amount: 100 } as never)
    expect((await walletPost(req('/api/wallet', { action: 'resend', id: 7 }))).status).toBe(200)
  })
  it('a lead sends again any line', async () => {
    as('wallet_lead')
    jest.mocked(getLine).mockResolvedValueOnce({ actor: 'other@saadaa.in', amount: 2000 } as never)
    expect((await walletPost(req('/api/wallet', { action: 'resend', id: 7 }))).status).toBe(200)
  })
})

describe('/api/wallet/bulk', () => {
  const batch = { batch: { id: 'b1', status: 'checked', mode: 'rows', rows_ready: 1 }, repeat: null }
  beforeEach(() => {
    jest.mocked(getBatch).mockResolvedValue(batch as never)
    jest.mocked(runBatch).mockResolvedValue({ status: 'running' } as never)
    jest.mocked(cancelBatch).mockResolvedValue({ batch: null })
    jest.mocked(createBatch).mockResolvedValue({ batch: { id: 'b1' } } as never)
  })
  it.each(['wallet', 'uploader'])('%s gets 403', async role => {
    as(role)
    expect((await bulkGet(req('/api/wallet/bulk'))).status).toBe(403)
    expect((await bulkPost(req('/api/wallet/bulk', { action: 'check', csv: 'x' }))).status).toBe(403)
  })
  it('checks a sheet against the role that uploads it', async () => {
    as('wallet_lead')
    expect((await bulkPost(req('/api/wallet/bulk', { action: 'check', csv: 'x' }))).status).toBe(200)
    expect(createBatch).toHaveBeenCalledWith('sheet.csv', 'x', 'wallet_lead@saadaa.in', 'wallet_lead')
  })
  it.each(['run', 'cancel'])('a lead cannot %s a sheet holding a row above ₹2,000', async action => {
    as('wallet_lead')
    jest.mocked(hasRowAbove).mockResolvedValueOnce(true)
    const res = await bulkPost(req('/api/wallet/bulk', { action, id: 'b1', confirm: true }))
    expect(res.status).toBe(403)
    expect(hasRowAbove).toHaveBeenCalledWith('b1', 2000)
    expect(runBatch).not.toHaveBeenCalled()
    expect(cancelBatch).not.toHaveBeenCalled()
  })
  it('a lead runs a sheet inside the limit', async () => {
    as('wallet_lead')
    jest.mocked(hasRowAbove).mockResolvedValueOnce(false)
    expect((await bulkPost(req('/api/wallet/bulk', { action: 'run', id: 'b1', confirm: true }))).status).toBe(200)
    expect(runBatch).toHaveBeenCalled()
  })
})

describe('/api/wallet/team', () => {
  const m = (email: string, role: string, status = 'active') => ({ email, name: email.split('@')[0], role, status })
  const people = [m('wallet_lead@saadaa.in', 'wallet_lead'), m('w@saadaa.in', 'wallet'), m('boss@saadaa.in', 'admin'), m('lead2@saadaa.in', 'wallet_lead'), m('up@saadaa.in', 'uploader')]
  beforeEach(() => { jest.mocked(getFreshAuthUsers).mockResolvedValue(people as never) })
  const add = (body: object) => teamPost(req('/api/wallet/team', body))
  const remove = (email: string) => teamDelete(req('/api/wallet/team', { email }, 'DELETE'))

  it.each(['wallet', 'uploader', 'graphic'])('%s gets 403', async role => {
    as(role)
    expect((await teamGet()).status).toBe(403)
    expect((await add({ email: 'n@saadaa.in' })).status).toBe(403)
    expect((await remove('w@saadaa.in')).status).toBe(403)
    expect(addAuthUser).not.toHaveBeenCalled()
    expect(removeAuthUser).not.toHaveBeenCalled()
  })
  it('lists only the store credit team', async () => {
    as('wallet_lead')
    const { members } = await (await teamGet()).json()
    expect(members.map((x: { email: string }) => x.email)).toEqual(['wallet_lead@saadaa.in', 'w@saadaa.in', 'lead2@saadaa.in'])
    expect(Object.keys(members[0])).toEqual(['name', 'email', 'role', 'status'])
  })
  it('a lead adds a wallet member, with invite and history like the user panel', async () => {
    as('wallet_lead')
    expect((await add({ email: ' New@Saadaa.in ' })).status).toBe(200)
    expect(addAuthUser).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@saadaa.in', name: 'new', role: 'wallet', invitedBy: 'wallet_lead@saadaa.in' }))
    expect(sendInvite).toHaveBeenCalledWith(expect.objectContaining({ to: 'new@saadaa.in', loginUrl: 'https://lister.test/login' }))
    expect(logChange).toHaveBeenCalledWith('wallet_lead', 'wallet_lead', 'Member invited', expect.any(String), expect.anything())
  })
  it('refuses another role, a taken address, a bad email and a personal address', async () => {
    as('wallet_lead')
    expect((await add({ email: 'n@saadaa.in', role: 'wallet_lead' })).status).toBe(403)
    expect((await add({ email: 'n@saadaa.in', role: 'admin' })).status).toBe(403)
    const taken = await add({ email: 'up@saadaa.in' })
    expect(taken.status).toBe(409)
    expect((await taken.json()).error).toMatch(/Uploader/)
    expect((await add({ email: 'nope' })).status).toBe(400)
    expect((await add({ email: 'n@gmail.com' })).status).toBe(400)
    expect(addAuthUser).not.toHaveBeenCalled()
  })
  it('an admin may add a lead', async () => {
    as('admin')
    expect((await add({ email: 'n@saadaa.in', role: 'wallet_lead' })).status).toBe(200)
    expect(addAuthUser).toHaveBeenCalledWith(expect.objectContaining({ role: 'wallet_lead' }))
  })
  it('a lead removes a wallet member and nobody else', async () => {
    as('wallet_lead')
    for (const email of ['wallet_lead@saadaa.in', 'boss@saadaa.in', 'lead2@saadaa.in', 'up@saadaa.in']) expect((await remove(email)).status).toBe(403)
    expect((await remove('ghost@saadaa.in')).status).toBe(404)
    expect(removeAuthUser).not.toHaveBeenCalled()
    expect((await remove('w@saadaa.in')).status).toBe(200)
    expect(removeAuthUser).toHaveBeenCalledWith('w@saadaa.in')
  })
})

it('the wallet-sync dry run is admin or cron only', async () => {
  for (const role of ['wallet', 'wallet_lead', 'uploader', 'graphic']) {
    as(role)
    expect((await syncDry(req('/api/cron/wallet-sync'))).status).toBe(403)
  }
})
