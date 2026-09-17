import fs from 'node:fs'
import path from 'node:path'

function source(relativePath: string) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8')
}

describe('authenticated workspace structure', () => {
  const shell = source('components/AppShell.tsx')
  const sidebar = source('components/Sidebar.tsx')
  const topbar = source('components/Topbar.tsx')
  const home = source('app/home/page.tsx')
  const imageGrid = source('components/graphic/ImageGrid.tsx')
  const imageCard = source('components/graphic/ImageCard.tsx')

  // The DAM's shell structure (2026-09-02): persistent desktop sidebar that
  // slides in on mobile, a topbar, breadcrumb + page header inside the content.
  it('uses a persistent desktop sidebar with a topbar, like the DAM', () => {
    expect(shell).toContain('<Sidebar')
    expect(shell).toContain('<Topbar')
    expect(shell).toContain('aria-label="Breadcrumb"')
    expect(shell).toContain('-translate-x-full md:translate-x-0')
    expect(sidebar).toContain('<aside')
    expect(sidebar).toContain('aria-label="Workspace navigation"')
    expect(sidebar).toContain('w-[232px]')
    expect(topbar).toContain('h-[60px]')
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
