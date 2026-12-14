jest.mock('@/lib/wallet', () => ({}))
jest.mock('@/lib/wallet-rules', () => ({ identify: () => null }))
import { perCustomer } from '@/lib/wallet-bulk'

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

describe('perCustomer', () => {
  it('runs jobs of one customer in order, different customers side by side', async () => {
    const log: string[] = []
    const job = (n: string, ms: number) => async () => { log.push(`${n}+`); await wait(ms); log.push(`${n}-`) }
    await Promise.all([perCustomer('a', job('a1', 30)), perCustomer('a', job('a2', 1)), perCustomer('b', job('b1', 1))])
    expect(log.indexOf('a1-')).toBeLessThan(log.indexOf('a2+'))
    expect(log.indexOf('b1+')).toBeLessThan(log.indexOf('a1-'))
  })
  it('a failed job does not block the next one', async () => {
    await expect(perCustomer('c', async () => { throw new Error('x') })).rejects.toThrow('x')
    await expect(perCustomer('c', async () => 5)).resolves.toBe(5)
  })
})
