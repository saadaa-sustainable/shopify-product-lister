import { retryShopify5xx } from '../shopify-client'

const ISE = new Error('GraphQL errors: [{"message":"Internal error","extensions":{"code":"INTERNAL_SERVER_ERROR"}}]')

describe('retryShopify5xx', () => {
  it('retries a Shopify internal error and returns the later success', async () => {
    const fn = jest.fn().mockRejectedValueOnce(ISE).mockResolvedValueOnce('ok')
    await expect(retryShopify5xx(fn, 3, () => 0)).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('gives up after the last try', async () => {
    const fn = jest.fn().mockRejectedValue(ISE)
    await expect(retryShopify5xx(fn, 3, () => 0)).rejects.toBe(ISE)
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('does not retry other errors (e.g. bad input)', async () => {
    const bad = new Error('GraphQL errors: [{"message":"Variable $metafields is invalid"}]')
    const fn = jest.fn().mockRejectedValue(bad)
    await expect(retryShopify5xx(fn, 3, () => 0)).rejects.toBe(bad)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
