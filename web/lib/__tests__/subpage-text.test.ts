import { shortTitle, singular } from '../subpage-text'

describe('subpage text', () => {
  it('singularises category names for the hero chips', () => {
    expect(['Dresses', 'Bottoms', 'Tops', 'Jackets', 'Kurtas', 'Shirts', 'T-Shirts', 'Dress'].map(singular))
      .toEqual(['Dress', 'Bottom', 'Top', 'Jacket', 'Kurta', 'Shirt', 'T-Shirt', 'Dress'])
  })
  it('drops the "Shop All" prefix', () => {
    expect(shortTitle('Shop All Dresses')).toBe('Dresses')
    expect(singular(shortTitle('Shop All Dresses'))).toBe('Dress')
  })
})

describe('nightly schedule', () => {
  const { nextRun, untilText } = jest.requireActual('../subpage-text') as typeof import('../subpage-text')
  it('finds the next 20:30 UTC (2:00 AM IST) run', () => {
    expect(nextRun(new Date('2026-10-03T10:00:00Z')).toISOString()).toBe('2026-10-03T20:30:00.000Z')
    expect(nextRun(new Date('2026-10-03T20:30:00Z')).toISOString()).toBe('2026-10-04T20:30:00.000Z')
    expect(nextRun(new Date('2026-10-03T23:59:00Z')).toISOString()).toBe('2026-10-04T20:30:00.000Z')
  })
  it('counts down in hours and minutes', () => {
    expect(untilText(new Date('2026-10-03T15:18:00Z'), new Date('2026-10-03T20:30:00Z'))).toBe('5h 12m')
    expect(untilText(new Date('2026-10-03T19:42:30Z'), new Date('2026-10-03T20:30:00Z'))).toBe('48m')
  })
})

describe('runTone', () => {
  const { runTone } = jest.requireActual('../subpage-text') as typeof import('../subpage-text')
  const now = Date.parse('2026-10-04T03:00:00Z')
  const run = (ts: string, statuses: ('written' | 'unchanged' | 'refused' | 'failed')[], error?: string) =>
    ({ ts, trigger: 'cron' as const, by: 'Nightly job', durationMs: 1, pages: statuses.map((status, i) => ({ title: `p${i}`, status })), ...(error ? { error } : {}) })
  it('is green when fresh and clean, amber when stale or refused, red on failure', () => {
    expect(runTone(null, now)).toBe('idle')
    expect(runTone(run('2026-10-03T20:30:00Z', ['written', 'unchanged']), now)).toBe('ok')
    expect(runTone(run('2026-10-02T20:30:00Z', ['unchanged']), now)).toBe('warn')
    expect(runTone(run('2026-10-03T20:30:00Z', ['written', 'refused']), now)).toBe('warn')
    expect(runTone(run('2026-10-03T20:30:00Z', ['written', 'failed']), now)).toBe('bad')
    expect(runTone(run('2026-10-03T20:30:00Z', [], 'ShopifyQL down'), now)).toBe('bad')
  })
})
