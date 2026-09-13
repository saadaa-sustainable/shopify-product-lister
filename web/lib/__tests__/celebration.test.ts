/** Interaction celebration must never slow startup or break a successful save. */
describe('celebrateSuccess', () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  let imported: jest.Mock
  let burst: jest.Mock
  let matchMedia: jest.Mock

  beforeEach(() => {
    jest.resetModules()
    imported = jest.fn()
    burst = jest.fn().mockResolvedValue(undefined)
    matchMedia = jest.fn().mockReturnValue({ matches: false })
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia } })
    jest.doMock('canvas-confetti', () => {
      imported()
      return { __esModule: true, default: burst }
    })
  })

  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
    jest.resetModules()
    jest.dontMock('canvas-confetti')
  })

  const load = (): { celebrateSuccess: () => Promise<void> } => require('../celebration')

  it('loads canvas only on celebration and fires one bounded burst', async () => {
    const { celebrateSuccess } = load()
    expect(imported).not.toHaveBeenCalled()
    await celebrateSuccess()
    expect(imported).toHaveBeenCalledTimes(1)
    expect(burst).toHaveBeenCalledTimes(1)
    const options = burst.mock.calls[0][0]
    expect(options.particleCount).toBeGreaterThan(0)
    expect(options.particleCount).toBeLessThanOrEqual(60)
    expect(options.ticks).toBeLessThanOrEqual(100)
    expect(options.disableForReducedMotion).toBe(true)
  })

  it('does not import for reduced motion or server rendering', async () => {
    matchMedia.mockReturnValue({ matches: true })
    await load().celebrateSuccess()
    expect(imported).not.toHaveBeenCalled()
    Reflect.deleteProperty(globalThis, 'window')
    await load().celebrateSuccess()
    expect(imported).not.toHaveBeenCalled()
  })

  it('rechecks preference after asynchronous import', async () => {
    matchMedia.mockReturnValueOnce({ matches: false }).mockReturnValue({ matches: true })
    await load().celebrateSuccess()
    expect(burst).not.toHaveBeenCalled()
  })

  it('absorbs optional chunk-load failures', async () => {
    jest.doMock('canvas-confetti', () => { throw new Error('Chunk unavailable') })
    await expect(load().celebrateSuccess()).resolves.toBeUndefined()
  })

  it('absorbs animation promise rejection', async () => {
    burst.mockRejectedValueOnce(new Error('Canvas unavailable'))
    await expect(load().celebrateSuccess()).resolves.toBeUndefined()
  })
})
