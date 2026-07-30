import fs from 'node:fs'
import path from 'node:path'

function source(relativePath: string) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8')
}

describe('authenticated workspace structure', () => {
  const shell = source('components/AppShell.tsx')
  const home = source('app/home/page.tsx')
  const imageGrid = source('components/graphic/ImageGrid.tsx')
  const imageCard = source('components/graphic/ImageCard.tsx')

  it('uses a full-width workspace header instead of a permanent desktop sidebar', () => {
    expect(shell).not.toContain('<aside')
    expect(shell).toContain('aria-label="Workspace navigation"')
  })

  it('uses a task directory instead of the previous fixed bento grid', () => {
    expect(home).toContain('data-home-layout="workspace-directory"')
    expect(home).not.toContain('lg:auto-rows')
  })

  it('renders product cards three-up on desktop with fixed thumbnail columns', () => {
    expect(imageGrid).toContain('grid-cols-2')
    expect(imageGrid).toContain('xl:grid-cols-3')
    expect(imageGrid).not.toContain('space-y-4')
    expect(imageCard).not.toContain('overflow-x-auto')
    expect(imageCard).toContain('grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3')
  })
})
