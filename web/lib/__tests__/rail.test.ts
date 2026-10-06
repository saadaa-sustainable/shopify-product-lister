import { RAIL_BOOT_SCRIPT, RAIL_KEY, readRailPinned, saveRailPinned } from '@/lib/rail'

function memory(): Storage {
  const m = new Map<string, string>()
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) } as Storage
}

describe('side-nav rail pin persistence', () => {
  it('defaults to the collapsed rail (DAM default) when nothing is saved or storage throws', () => {
    expect(readRailPinned(memory())).toBe(false)
    expect(readRailPinned(undefined)).toBe(false)
    expect(readRailPinned({ getItem: () => { throw new Error('blocked') } })).toBe(false)
  })

  it('round-trips the pin and flips <html data-rail>', () => {
    const store = memory()
    const root = { dataset: {} as DOMStringMap }
    saveRailPinned(true, store, root)
    expect(store.getItem(RAIL_KEY)).toBe('1')
    expect(root.dataset.rail).toBe('pinned')
    expect(readRailPinned(store)).toBe(true)
    saveRailPinned(false, store, root)
    expect(store.getItem(RAIL_KEY)).toBe('0')
    expect(root.dataset.rail).toBeUndefined()
    expect(readRailPinned(store)).toBe(false)
  })

  it('still flips the layout when storage is blocked', () => {
    const root = { dataset: {} as DOMStringMap }
    saveRailPinned(true, { setItem: () => { throw new Error('blocked') } }, root)
    expect(root.dataset.rail).toBe('pinned')
  })

  it('boot script reads the same key and sets the same attribute', () => {
    const html = { dataset: {} as DOMStringMap }
    const run = (saved: string | null) => {
      html.dataset = {}
      new Function('localStorage', 'document', RAIL_BOOT_SCRIPT)({ getItem: (k: string) => (k === RAIL_KEY ? saved : null) }, { documentElement: html })
      return html.dataset.rail
    }
    expect(run('1')).toBe('pinned')
    expect(run('0')).toBeUndefined()
    expect(run(null)).toBeUndefined()
  })
})
