/** Date ranges as IST days: day math, presets, labels, bounds and the ?from / ?to check. */
import {
  PRESETS, addDays, addMonths, dayLabel, isYmd, monthEnd, monthGrid, rangeBounds, rangeLabel, rangeParams, rangePhrase,
} from '../date-range'
import { todayIST } from '../giftcards-format'

const preset = (id: string, today: string) => PRESETS.find(p => p.id === id)!.range(today)

describe('day math', () => {
  it('knows real days, leap years included', () => {
    for (const s of ['2026-10-08', '2024-02-29', '2000-02-29', '2026-12-31']) expect(isYmd(s)).toBe(true)
    for (const s of ['2026-02-29', '1900-02-29', '2026-02-30', '2026-13-01', '2026-00-10', '2026-1-01', '20261008', '', '2026-10-08T00:00']) expect(isYmd(s)).toBe(false)
  })
  it('adds days and months across month, year and leap edges', () => {
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01')
    expect(monthEnd('2024-02-10')).toBe('2024-02-29')
    expect(monthEnd('2026-02-10')).toBe('2026-02-28')
    expect(monthEnd('2026-12-01')).toBe('2026-12-31')
  })
  it('lays a month out in whole weeks from Sunday', () => {
    const g = monthGrid('2026-10-08')           // 1 Oct 2026 is a Thursday, 31 Oct a Saturday
    expect(g[0]).toBe('2026-09-27')
    expect(g.at(-1)).toBe('2026-10-31')
    expect(g.length % 7).toBe(0)
    expect(monthGrid('2026-02-01')).toHaveLength(28)   // Feb 2026: Sunday 1st to Saturday 28th
  })
})

describe('presets (IST)', () => {
  it('count back from today', () => {
    const t = '2026-10-08'
    expect(preset('lifetime', t)).toEqual({ from: '', to: '' })
    expect(preset('30', t)).toEqual({ from: '2026-09-09', to: t })
    expect(preset('90', t)).toEqual({ from: '2026-07-11', to: t })
    expect(preset('180', t)).toEqual({ from: '2026-04-12', to: t })
    expect(preset('month', t)).toEqual({ from: '2026-10-01', to: t })
    expect(preset('last-month', t)).toEqual({ from: '2026-09-01', to: '2026-09-30' })
    expect(preset('year', t)).toEqual({ from: '2026-01-01', to: t })
    expect(preset('last-year', t)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })
  it('handle year starts and leap Februaries', () => {
    expect(preset('last-month', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(preset('last-month', '2024-03-10')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(preset('last-month', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(preset('30', '2026-01-10')).toEqual({ from: '2025-12-12', to: '2026-01-10' })
    expect(preset('month', '2026-01-01')).toEqual({ from: '2026-01-01', to: '2026-01-01' })
  })
  it('use the IST day, not the UTC one', () => {
    const today = todayIST(new Date('2026-09-30T19:00:00Z'))   // 00:30 on 1 Oct in IST
    expect(today).toBe('2026-10-01')
    expect(preset('month', today)).toEqual({ from: '2026-10-01', to: '2026-10-01' })
    expect(preset('last-month', today)).toEqual({ from: '2026-09-01', to: '2026-09-30' })
  })
})

describe('bounds', () => {
  it('turn IST days into inclusive timestamps', () => {
    expect(rangeBounds({ from: '2026-01-01', to: '2026-03-31' })).toEqual({ from: '2025-12-31T18:30:00.000Z', to: '2026-03-31T18:29:59.999Z' })
    expect(rangeBounds({ from: '2024-02-29', to: '2024-02-29' })).toEqual({ from: '2024-02-28T18:30:00.000Z', to: '2024-02-29T18:29:59.999Z' })
    expect(rangeBounds({ from: '', to: '2026-03-31' })).toEqual({ from: null, to: '2026-03-31T18:29:59.999Z' })
    expect(rangeBounds({ from: '', to: '' })).toEqual({ from: null, to: null })
  })
})

describe('?from / ?to', () => {
  const p = (q: string) => rangeParams(new URLSearchParams(q), '2026-10-08')
  it('reads a range, an open end or none', () => {
    expect(p('')).toEqual({ from: '', to: '' })
    expect(p('from=2026-01-01&to=2026-03-31')).toEqual({ from: '2026-01-01', to: '2026-03-31' })
    expect(p('from=2026-10-08&to=2026-10-08')).toEqual({ from: '2026-10-08', to: '2026-10-08' })
    expect(p('from=2026-01-01')).toEqual({ from: '2026-01-01', to: '' })
    expect(p('to=2026-03-31')).toEqual({ from: '', to: '2026-03-31' })
  })
  it('refuses bad days, a reversed range and the future', () => {
    for (const q of ['from=2026-02-30', 'from=2026-1-1', 'to=yesterday', 'from=2026-03-31&to=2026-01-01', 'to=2026-10-09',
      'from=2026-10-09&to=2026-10-10', "from=2026-01-01' or 1=1", 'from=2026-01-01T00:00:00Z']) expect(p(q)).toBeNull()
  })
})

describe('labels', () => {
  const t = '2026-10-08'
  it('phrase a period for a sentence', () => {
    expect(rangePhrase({ from: '2026-01-01', to: '2026-03-31' })).toBe('between 1 Jan and 31 Mar 2026')
    expect(rangePhrase({ from: '2025-12-01', to: '2026-01-31' })).toBe('between 1 Dec 2025 and 31 Jan 2026')
    expect(rangePhrase({ from: '2026-03-05', to: '2026-03-05' })).toBe('on 5 Mar 2026')
    expect(rangePhrase({ from: '2026-01-01', to: '' })).toBe('since 1 Jan 2026')
    expect(rangePhrase({ from: '', to: '2026-03-31' })).toBe('until 31 Mar 2026')
    expect(rangePhrase({ from: '', to: '' })).toBe('')
  })
  it('name the trigger by its preset, else by its days', () => {
    expect(rangeLabel({ from: '', to: '' }, t)).toBe('Lifetime')
    expect(rangeLabel({ from: '2026-07-11', to: t }, t)).toBe('Last 90 days')
    expect(rangeLabel({ from: '2026-09-01', to: '2026-09-30' }, t)).toBe('Last month')
    expect(rangeLabel({ from: '2026-01-01', to: '2026-03-31' }, t)).toBe('1 Jan – 31 Mar 2026')
    expect(rangeLabel({ from: '2025-12-01', to: '2026-01-31' }, t)).toBe('1 Dec 2025 – 31 Jan 2026')
    expect(rangeLabel({ from: '2026-03-05', to: '2026-03-05' }, t)).toBe('5 Mar 2026')
    expect(dayLabel('2026-03-05', false)).toBe('5 Mar')
  })
})
