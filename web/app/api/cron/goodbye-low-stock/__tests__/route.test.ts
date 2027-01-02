/** The gates around the write: the secret, the env switch, the dry-run flag, the safety stop. */
const run = jest.fn(), sendEmail = jest.fn(async (..._a: unknown[]) => true), logChange = jest.fn(async (..._a: unknown[]) => {})
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: () => ({}) }))
jest.mock('@/lib/email', () => ({ sendEmail: (...a: unknown[]) => sendEmail(...a) }))
jest.mock('@/lib/change-log', () => ({ logChange: (...a: unknown[]) => logChange(...a) }))
jest.mock('@/lib/lister-db', () => ({ startRun: jest.fn(async () => 'run-1'), finishRun: jest.fn(async () => {}) }))
jest.mock('@/lib/goodbye-low-stock', () => ({ runLowStock: (...a: unknown[]) => run(...a) }))
import { GET } from '../route'

const m = { id: '1', sku: 'SDX', title: 'Women X', stock: 3 }
const plan = (stop: string | null = null) => ({ hide: [m], show: [], kept: [], hidden: new Set(['1']), lists: { women: ['1'], men: [] }, stop })
const call = (query = '', auth: string | null = 'Bearer s3cret') => GET(new Request(`https://l.test/api/cron/goodbye-low-stock${query}`, { headers: auth ? { authorization: auth } : {} }))

describe('cron: goodbye-low-stock', () => {
  const env = { ...process.env }
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, 'info').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {})
    process.env = { ...env, CRON_SECRET: 's3cret' }; delete process.env.GOODBYE_LOW_STOCK_WRITE
    run.mockImplementation(async (_c, write) => ({ plan: plan(), swatchLists: 1, result: write ? { hidden: [m], shown: [], swatchLists: 1, errors: [] } : null }))
  })
  afterAll(() => { process.env = env })
  it('refuses a call without the secret, before reading anything', async () => {
    expect((await call('', null)).status).toBe(401); expect((await call('', 'Bearer x')).status).toBe(401); expect(run).not.toHaveBeenCalled()
  })
  it('writes only when the switch is exactly on, and never on a dry run', async () => {
    await call(); expect(run.mock.calls[0][1]).toBe(false)
    process.env.GOODBYE_LOW_STOCK_WRITE = 'true'; await call(); expect(run.mock.calls[1][1]).toBe(false)
    process.env.GOODBYE_LOW_STOCK_WRITE = 'on'; await call('?dryRun=1'); expect(run.mock.calls[2][1]).toBe(false); expect(logChange).not.toHaveBeenCalled()
    expect((await call()).status).toBe(200); expect(run.mock.calls[3][1]).toBe(true); expect(logChange).toHaveBeenCalledTimes(1)
  })
  it('mails a safety stop and answers red', async () => {
    process.env.GOODBYE_LOW_STOCK_WRITE = 'on'; run.mockResolvedValue({ plan: plan('26 colours'), swatchLists: 0, result: null })
    expect((await call()).status).toBe(500); expect(sendEmail).toHaveBeenCalledTimes(1)
  })
})
