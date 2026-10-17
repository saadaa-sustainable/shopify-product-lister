import { parseLaunches, serialize, validateLaunch, tagWindow, labelWindow, defaultTag, diffLaunches, summarize, type LaunchEntry } from '../launch-tags'

// The live value on 17 Oct 2026, exactly as stored.
const LIVE = '[{"codes":["SDARP","SDFPK"],"tag":"New Launch Products October 2026","start":"2026-10-15","days":30,"name":"The Comfort Edit","label_days":7}]'
const at = (iso: string) => new Date(iso).getTime()

describe('parseLaunches / serialize', () => {
  it('reads the live value and writes it back in a stable field order', () => {
    const [e] = parseLaunches(LIVE)
    expect(e).toEqual({ name: 'The Comfort Edit', codes: ['SDARP', 'SDFPK'], tag: 'New Launch Products October 2026', start: '2026-10-15', days: 30, label_days: 7 })
    expect(parseLaunches(serialize([e]))).toEqual([e])
  })
  it('never throws on a bad value and defaults the windows like the Flow/theme do', () => {
    expect(parseLaunches('not json')).toEqual([])
    expect(parseLaunches('{"a":1}')).toEqual([])
    expect(parseLaunches('[{"name":"x","codes":["sdarp"],"tag":"t","start":"2026-10-15"}]')[0]).toMatchObject({ codes: ['SDARP'], days: 30, label_days: 7 })
  })
})

describe('windows (IST)', () => {
  const [e] = parseLaunches(LIVE)
  it('17 Oct 08:10 IST: tagging 27 days left, label 4 days left', () => {
    const now = at('2026-10-17T08:10:00+05:30')
    expect(tagWindow(e, now)).toMatchObject({ phase: 'live', daysLeft: 27 })
    expect(labelWindow(e, now)).toMatchObject({ phase: 'live', daysLeft: 4 })
  })
  it('starts at 00:00 IST on launch day and ends at 00:00 IST after the last day', () => {
    expect(tagWindow(e, at('2026-10-14T23:59:00+05:30')).phase).toBe('upcoming')
    expect(tagWindow(e, at('2026-10-15T00:00:00+05:30')).phase).toBe('live')
    expect(labelWindow(e, at('2026-10-21T23:59:00+05:30')).phase).toBe('live')
    expect(labelWindow(e, at('2026-10-22T00:00:00+05:30')).phase).toBe('ended')
    expect(tagWindow(e, at('2026-11-13T23:59:00+05:30')).phase).toBe('live')
    expect(tagWindow(e, at('2026-11-14T00:00:00+05:30')).phase).toBe('ended')
  })
  it('counts days until an upcoming launch', () => {
    expect(tagWindow(e, at('2026-10-13T10:00:00+05:30'))).toMatchObject({ phase: 'upcoming', startsIn: 2 })
  })
})

describe('validateLaunch', () => {
  const ok: LaunchEntry = { name: 'X', codes: ['SDARP', 'SDAWCGG'], tag: defaultTag('2026-11-02'), start: '2026-11-02', days: 30, label_days: 7 }
  it('accepts style and colour codes', () => {
    expect(ok.tag).toBe('New Launch Products November 2026')
    expect(validateLaunch(ok)).toEqual([])
  })
  it('rejects bad codes, dates, commas and a label longer than tagging', () => {
    expect(validateLaunch({ ...ok, codes: ['ARP'] }).join()).toMatch(/Not a SKU prefix/)
    expect(validateLaunch({ ...ok, start: '02-11-2026' }).join()).toMatch(/Start/)
    expect(validateLaunch({ ...ok, tag: 'a,b' }).join()).toMatch(/comma/)
    expect(validateLaunch({ ...ok, label_days: 31 }).join()).toMatch(/Label days/)
    expect(validateLaunch({ ...ok, codes: ['SDARP', 'SDARP'] }).join()).toMatch(/twice/)
  })
})

describe('diffLaunches', () => {
  const [e] = parseLaunches(LIVE)
  it('lists adds, field changes and removals', () => {
    const n = { ...e, name: 'Nov drop', codes: ['SDXYZ'], start: '2026-11-02' }
    expect(diffLaunches([e], [{ ...e, codes: ['SDARP'] }, n])).toEqual([
      '"The Comfort Edit" codes: SDARP, SDFPK → SDARP',
      'Added "Nov drop": SDXYZ · tag "New Launch Products October 2026" · from 2026-11-02 · 30 days · label 7 days',
    ])
    expect(diffLaunches([e], [])[0]).toMatch(/^Removed "The Comfort Edit"/)
    expect(diffLaunches([e], [e])).toEqual([])
  })
})

describe('summarize', () => {
  it('splits tagged / untagged / just placed', () => {
    const now = at('2026-10-17T08:00:00Z')
    const o = (id: string, mins: number, tagged: boolean) => ({ id, name: `#${id}`, createdAt: new Date(now - mins * 60_000).toISOString(), tagged, codes: ['SDARP'] })
    expect(summarize([o('1', 60, true), o('2', 60, false), o('3', 2, false)], false, now)).toMatchObject({ total: 3, tagged: 1, untagged: 1, pending: 1 })
  })
})
