import { warmUrls } from '../warm-photos'

const urls = Array.from({ length: 20 }, (_, i) => `https://cdn.example/p${i}.jpg?v=1`) // 40 requests, 5 batches of 8

describe('warmUrls time budget', () => {
  const realFetch = global.fetch
  let now = 0
  beforeEach(() => {
    now = 0
    jest.spyOn(Date, 'now').mockImplementation(() => now)
    // each batch of 8 takes 80 ms on the fake clock
    global.fetch = jest.fn(async () => { now += 10; return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) } }) as unknown as typeof fetch
  })
  afterEach(() => { jest.restoreAllMocks(); global.fetch = realFetch })

  it('warms everything when no budget is given', async () => {
    expect(await warmUrls(urls)).toEqual({ ok: 40, failed: 0, skipped: 0 })
  })

  it('stops starting batches once the budget is used and reports what it left', async () => {
    expect(await warmUrls(urls, undefined, 100)).toEqual({ ok: 16, failed: 0, skipped: 24 })
  })
})
