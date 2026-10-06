import fs from 'node:fs'
import path from 'node:path'

function source(relativePath: string) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8')
}

describe('authenticated workspace structure', () => {
  const shell = source('components/AppShell.tsx')
  const sidebar = source('components/Sidebar.tsx')
  const topbar = source('components/Topbar.tsx')
  const kit = source('app/kit.css')
  const home = source('app/home/page.tsx')
  const imageGrid = source('components/graphic/ImageGrid.tsx')
  const imageCard = source('components/graphic/ImageCard.tsx')

  // Shell structure (DAM 2026-09-02, kit redesign 2026-10-05): 232px
  // desktop sidebar (72px rail when collapsed) that slides in on mobile, a 56px breadcrumb top bar (.k-top),
  // breadcrumb as its own row on phones, optional page header inside the content.
  it('uses a persistent desktop sidebar with a breadcrumb top bar', () => {
    expect(shell).toContain('<Sidebar')
    expect(shell).toContain('<Topbar')
    expect(shell).toContain('<Breadcrumb')
    expect(shell).toContain('-translate-x-full md:translate-x-0')
    expect(topbar).toContain('aria-label="Breadcrumb"')
    expect(topbar).toContain('k-top')
    expect(sidebar).toContain('<aside')
    expect(sidebar).toContain('aria-label="Workspace navigation"')
    expect(sidebar).toContain('k-side')
    expect(kit).toMatch(/\.k-side \{ width: 232px;/)
    expect(kit).toMatch(/\.k-top \{\s+height: 56px;/)
  })

  // DAM-style rail (owner 2026-10-06): 72px icon rail on desktop, hover/focus opens it
  // over the page, a pin keeps it open; the pinned state is applied before first paint.
  it('collapses the desktop sidebar to a pinnable icon rail like DAM', () => {
    const layout = source('app/layout.tsx')
    expect(sidebar).toContain('k-rail-slot')
    expect(sidebar).toContain('aria-expanded={expanded}')
    expect(sidebar).toContain('saveRailPinned')
    expect(kit).toMatch(/\.k-rail-slot \{[^}]*width: 72px;/)
    expect(kit).toContain('html[data-rail="pinned"] .k-rail-slot { width: 232px; }')
    expect(kit).toMatch(/prefers-reduced-motion[^}]*\.k-rail,/)
    expect(layout).toContain('RAIL_BOOT_SCRIPT')
    // Footer (theme switch + user) sits below a nav that scrolls on its own.
    expect(sidebar).toMatch(/<nav className="[^"]*min-h-0 flex-1[^"]*overflow-y-auto/)
    expect(sidebar.indexOf('<ThemeToggle')).toBeGreaterThan(sidebar.indexOf('</nav>'))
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
