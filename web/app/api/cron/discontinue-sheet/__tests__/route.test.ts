/** The gates around the write: the secret, the env switch, the dry-run flag and the safety stop. */
import type { DiscontinuePlan, FamilyProduct } from '@/lib/discontinue'

const applyDiscontinue = jest.fn(async (..._a: unknown[]) => [] as string[])
const resolveDiscontinue = jest.fn()
const sendEmail = jest.fn(async (..._a: unknown[]) => true)

jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: () => ({}) }))
jest.mock('@/lib/email', () => ({ sendEmail: (...a: unknown[]) => sendEmail(...a) }))
jest.mock('@/lib/change-log', () => ({ logChange: jest.fn(async () => {}) }))
jest.mock('@/lib/lister-db', () => ({ startRun: jest.fn(async () => 'run-1'), finishRun: jest.fn(async () => {}) }))
jest.mock('@/lib/product-master-data', () => ({ mirrorProductTags: jest.fn(async () => ({ products: 0, error: null })) }))
jest.mock('@/lib/discontinue-data', () => ({ resolveDiscontinue: (...a: unknown[]) => resolveDiscontinue(...a) }))
jest.mock('@/lib/discontinue', () => ({
  ...jest.requireActual('@/lib/discontinue'),
  applyDiscontinue: (...a: unknown[]) => applyDiscontinue(...a),
  // After the write Shopify holds what was asked: product 1 tagged, product 2 not.
  productTags: jest.fn(async () => new Map([['gid://shopify/Product/1', ['discontinued']], ['gid://shopify/Product/2', []]])),
}))

import { GET } from '../route'

const product = (n: number): FamilyProduct => ({ id: `gid://shopify/Product/${n}`, code: 'SDCP', colorSkus: [`SDCP${n}`], title: `Title ${n}`, color: null, status: 'ACTIVE' })
const plan = (action: DiscontinuePlan['action'], n: number): DiscontinuePlan => ({ action, tag: 'discontinued', writes: 1, products: [{ ...product(n), tagged: action === 'revert', write: true }] })
const resolved = (stop: string | null = null) => ({
  families: [product(1), product(2)], plan: plan('discontinue', 1), revert: plan('revert', 2),
  sheet: {
    matches: [], extras: {}, excluded: [], notFound: [], lines: { total: 3, approved: 1 }, stop,
    untag: [{ id: product(2).id, code: 'SDCP', colorSkus: ['SDCP2'], title: 'Title 2', status: 'ACTIVE', why: 'not-approved' }],
  },
})
const call = (query = '', auth: string | null = 'Bearer s3cret') =>
  GET(new Request(`https://lister.test/api/cron/discontinue-sheet${query}`, { headers: auth ? { authorization: auth } : {} }))

describe('cron: discontinue-sheet', () => {
  const env = { ...process.env }
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, 'info').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    process.env = { ...env, CRON_SECRET: 's3cret' }
    delete process.env.DISCONTINUE_CRON_WRITE
    resolveDiscontinue.mockResolvedValue(resolved())
  })
  afterAll(() => { process.env = env })

  it('refuses a call without the cron secret, before reading anything', async () => {
    expect((await call('', null)).status).toBe(401)
    expect((await call('', 'Bearer wrong')).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await call('', 'Bearer undefined')).status).toBe(401)
    expect(resolveDiscontinue).not.toHaveBeenCalled()
  })

  it('ships with writes off: answers with the full plan and writes nothing', async () => {
    const res = await call()
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ ok: true, outcome: 'dry-run', writes: 'off', counts: { lines: 3, approved: 1, toTag: 1, toUntag: 1, excluded: 0, notFound: 0 } })
    expect(body.toTag).toEqual([{ id: product(1).id, code: 'SDCP', title: 'Title 1', status: 'ACTIVE' }])
    expect(body.toUntag[0]).toMatchObject({ title: 'Title 2', code: 'SDCP', status: 'ACTIVE', why: 'not-approved' })
    expect(applyDiscontinue).not.toHaveBeenCalled()
  })

  it.each(['true', 'ON', '1', 'yes', ''])('DISCONTINUE_CRON_WRITE=%j is not "on": writes nothing', async value => {
    process.env.DISCONTINUE_CRON_WRITE = value
    expect((await (await call()).json()).outcome).toBe('dry-run')
    expect(applyDiscontinue).not.toHaveBeenCalled()
  })

  it('?dryRun=1 writes nothing even with the switch on', async () => {
    process.env.DISCONTINUE_CRON_WRITE = 'on'
    const body = await (await call('?dryRun=1')).json()
    expect(body).toMatchObject({ outcome: 'dry-run', writes: 'on' })
    expect(applyDiscontinue).not.toHaveBeenCalled()
  })

  it('with the switch on: adds the tag to approved products and removes it from the rest', async () => {
    process.env.DISCONTINUE_CRON_WRITE = 'on'
    const res = await call()
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ ok: true, outcome: 'written', result: { written: 2, tagged: 1, untagged: 1, errors: [] } })
    expect(applyDiscontinue.mock.calls.map(c => (c[1] as DiscontinuePlan).action)).toEqual(['discontinue', 'revert'])
  })

  it('a safety stop writes nothing with the switch on, answers 500 and mails why', async () => {
    process.env.DISCONTINUE_CRON_WRITE = 'on'
    resolveDiscontinue.mockResolvedValue(resolved('The sheet would take the tag off 151 products, more than the limit of 150. Nothing was written.'))
    const res = await call()
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ ok: false, outcome: 'stopped', stop: expect.stringContaining('151 products') })
    expect(applyDiscontinue).not.toHaveBeenCalled()
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it('a failed sheet read writes nothing, answers 500 and mails why', async () => {
    process.env.DISCONTINUE_CRON_WRITE = 'on'
    resolveDiscontinue.mockRejectedValue(new Error('The Production Sheet did not answer in 25 seconds.'))
    const res = await call()
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ ok: false, outcome: 'failed', error: expect.stringContaining('Production Sheet') })
    expect(applyDiscontinue).not.toHaveBeenCalled()
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })
})
