import fs from 'node:fs'
import path from 'node:path'

const source = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

// /subpages responsive contract (owner, 2026-10-03): the page lays out against its own width
// (container queries — the sidebar takes room on desktop), never scrolls sideways, and the
// preview dialog fits the screen with a footer that is always visible.
describe('/subpages layout', () => {
  const page = source('app/subpages/page.tsx')
  const preview = source('components/subpages/SyncPreview.tsx')

  it('sizes sections from the content width, not the viewport', () => {
    expect(page).toContain('@container mx-auto flex w-full min-w-0')
    expect(page).toContain("repeat(auto-fill, minmax(min(100%, 320px), 1fr))")
    expect(page).toContain('@min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]') // how-it-works | history
    expect(page).toContain('@min-[768px]:grid-cols-[minmax(0,1fr)_300px]') // hero text | art
    expect(page).toContain('@min-[480px]:w-auto') // hero buttons full width on phones
  })

  it('never lets fixed-width content push the page sideways', () => {
    // every grid track that holds text is minmax(0, …); the wide "What moves" rows scroll inside their own box
    expect(page).not.toMatch(/grid-cols-\[(?!minmax\(0)[0-9]/)
    expect(preview).toContain('overflow-x-auto pb-1')
  })

  it('never overlays product photos and uses one heading size', () => {
    const strip = page.slice(page.indexOf('Product photos are never overlaid'), page.indexOf('</div>', page.indexOf('Product photos are never overlaid')))
    expect(strip).not.toContain('absolute')
    expect(page.match(/<h2 className=\{H2\}>/g)).toHaveLength(3) // Live pages, How the order is decided, Sync history
    expect(source('components/subpages/NightlyJob.tsx')).toContain('font-display m-0 text-[21px] font-semibold leading-tight tracking-[-.015em]') // same as H2
    expect(page).not.toMatch(/<h2 className="/)
  })

  it('takes the hero height from the text column, not the art', () => {
    expect(page).toContain('flex min-w-0 flex-col justify-center gap-4')
    expect(page).toContain('<div className="absolute inset-0 flex flex-col items-center justify-center')
  })

  it('keeps the preview inside the viewport with a sticky footer', () => {
    expect(preview).toContain('fixed inset-2')
    expect(preview).toContain('sm:inset-4')
    expect(preview).toContain('min-h-0 flex-1 overflow-y-auto')
    expect(preview).toContain('<footer')
  })
})
