import { hasRowAbove } from '../wallet-bulk'
import { walletDb } from '../wallet'

jest.mock('../wallet', () => ({ walletDb: jest.fn() }))
jest.mock('../wallet-job', () => ({ readAll: jest.fn() }))

type Row = Record<string, unknown>
/** Just enough of the query builder to apply the filters for real. */
function fake(rows: Row[], error: { message: string } | null = null) {
  let out = rows
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => { out = out.filter(r => r[k] === v); return q },
    gt: (k: string, v: number) => { out = out.filter(r => r[k] !== null && Number(r[k]) > v); return q },
    limit: async (n: number) => ({ data: error ? null : out.slice(0, n), error }),
  }
  jest.mocked(walletDb).mockReturnValue({ from: (t: string) => { expect(t).toBe('wallet_batch_rows'); out = rows; return q } } as never)
}
const r = (batch_id: string, amount: number | null, check_state = 'ready') => ({ batch_id, amount, check_state, row_no: 2 })

it('looks only at the ready rows of this sheet, above the limit', async () => {
  fake([r('b1', 2000), r('b1', 9000, 'to_fix'), r('b2', 9000)])
  expect(await hasRowAbove('b1', 2000)).toBe(false)
  fake([r('b1', 1), r('b1', 2000.01)])
  expect(await hasRowAbove('b1', 2000)).toBe(true)
})
it('throws rather than letting a sheet through when the read fails', async () => {
  fake([], { message: 'down' })
  await expect(hasRowAbove('b1', 2000)).rejects.toThrow('down')
})
