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

  it('renders image products as full-width rows with wrapping thumbnail grids', () => {
    expect(imageGrid).toContain('space-y-4')
    expect(imageGrid).not.toContain('lg:grid-cols-3')
    expect(imageCard).not.toContain('overflow-x-auto')
    expect(imageCard).toContain('repeat(auto-fill,minmax(7.5rem,1fr))')
  })
})
