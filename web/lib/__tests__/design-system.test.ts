import fs from 'node:fs'
import path from 'node:path'

const css = fs.readFileSync(path.join(process.cwd(), 'app/globals.css'), 'utf8')

describe('Golden Hour design system', () => {
  const requiredLightTokens = [
    '#F7F4EC',
    '#F1EDE0',
    '#E8A020',
    '#F0C61E',
    '#F5D93F',
    '#E2DBC7',
    '#1A1712',
    '#5E5547',
    '#A16207',
  ]

  it.each(requiredLightTokens)('contains the reference token %s', token => {
    expect(css).toContain(token)
  })

  it('maps semantic aliases to the Golden Hour tokens', () => {
    expect(css).toContain('--background: var(--bg-base)')
    expect(css).toContain('--card: var(--bg-white)')
    expect(css).toContain('--primary: var(--brand-primary)')
    expect(css).toContain('--foreground: var(--text-primary)')
    expect(css).toContain('--border: var(--border-primary)')
    expect(css).toContain('--ring: #A16207')
  })

  it('defines dark-mode canvas, surface, text, and brand tokens', () => {
    const darkBlock = css.match(/html\.dark\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(darkBlock).toContain('--bg-base:')
    expect(darkBlock).toContain('--bg-surface:')
    expect(darkBlock).toContain('--text-primary:')
    expect(darkBlock).toContain('--brand-primary:')
  })

  it('keeps direct-interaction timing tokens at or below 300ms', () => {
    for (const token of ['fast', 'base', 'slow']) {
      const match = css.match(new RegExp(`--dur-${token}:\\s*(\\d+)ms`))
      expect(match).not.toBeNull()
      expect(Number(match?.[1])).toBeLessThanOrEqual(300)
    }
  })

  it('provides a complete reduced-motion fallback', () => {
    const block = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(block).toContain('animation-duration: 0.01ms')
    expect(block).toContain('animation-iteration-count: 1')
    expect(block).toContain('transition-duration: 0.01ms')
    expect(block).toContain('scroll-behavior: auto')
  })
})
