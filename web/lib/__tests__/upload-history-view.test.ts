import { statsFor, ordered, runToCsv, diffRuns } from '../upload-history-view'
import type { UploadRun } from '../upload-history'

const run = (over: Partial<UploadRun>): UploadRun => ({
  id: 'r1', ts: new Date().toISOString(), user: 'Dev', filename: 'sheet.xlsx',
  rows: 2, created: 1, partial: 0, failed: 1, products: [], families: [], ...over,
})

describe('upload history view helpers', () => {
  it('counts a window and names the metafield that fails most', () => {
    const s = statsFor([run({
      rows: 3, created: 1, partial: 1, failed: 1,
      products: [
        { id: '1', title: 'A', handle: 'a', row: 2, status: 'success' },
        { id: '2', title: 'B', handle: 'b', row: 3, status: 'partial', issues: ['custom.fabric: bad', 'custom.fit: bad'] },
        { id: '', title: 'C', handle: '', row: 4, status: 'error', issues: ['custom.fabric: bad'] },
      ],
    })])
    expect(s.created).toBe(1)
    expect(s.failureRate).toBe(67)
    expect(s.worstMetafield).toEqual({ key: 'custom.fabric', count: 2 })
  })

  it('ignores runs outside the window', () => {
    const old = run({ ts: new Date(Date.now() - 30 * 864e5).toISOString() })
    expect(statsFor([old]).runs).toBe(0)
  })

  it('sorts pinned runs first, then newest', () => {
    const older = run({ id: 'old', ts: new Date(Date.now() - 864e5).toISOString() })
    const newer = run({ id: 'new' })
    const pinnedOld = run({ id: 'pin', ts: new Date(Date.now() - 2 * 864e5).toISOString(), pinned: true })
    expect(ordered([older, newer, pinnedOld]).map(r => r.id)).toEqual(['pin', 'new', 'old'])
  })

  it('quotes CSV cells that carry a comma', () => {
    const csv = runToCsv(run({ products: [{ id: '1', title: 'Kurta, long', handle: 'k', row: 2, status: 'success' }] }))
    expect(csv.split('\n')[1]).toContain('"Kurta, long"')
  })

  it('separates new, dropped and changed products between two runs', () => {
    const a = run({ products: [
      { id: '1', title: 'A', handle: 'a', row: 2, status: 'error' },
      { id: '2', title: 'B', handle: 'b', row: 3, status: 'success' },
    ] })
    const b = run({ id: 'r2', products: [
      { id: '1', title: 'A', handle: 'a', row: 2, status: 'success' },
      { id: '3', title: 'C', handle: 'c', row: 4, status: 'success' },
    ] })
    const d = diffRuns(a, b)
    expect(d.find(e => e.title === 'A')?.kind).toBe('changed')
    expect(d.find(e => e.title === 'B')?.kind).toBe('only-a')
    expect(d.find(e => e.title === 'C')?.kind).toBe('only-b')
    expect(d[0].kind).toBe('changed')
  })
})
