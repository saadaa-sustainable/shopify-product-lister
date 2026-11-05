'use client'

import { useState } from 'react'
import { Backdrop, CoverRing, GLYPH_KINDS, Glyph, IdChip, InstTile, KCard, PageHero, Panel, StatStrip, Status, StickyTabs } from '@/components/kit'

const RINGS = [
  { label: 'Sub category', value: 96, sub: '4,508 SKUs mapped', color: '#A16207' },
  { label: 'Fabric', value: 97, sub: '4,553 mapped', color: 'var(--k-rust)' },
  { label: 'Fit', value: 91, sub: '4,287 mapped', color: 'var(--k-green)' },
  { label: 'Size charts', value: 98, sub: '642 of 656 active', color: 'var(--k-tone-blue)' },
]

/** Every kit component on one page, with sample data, for quick review. */
export default function KitPreviewPage() {
  const [view, setView] = useState('cards')
  const [picked, setPicked] = useState(1)

  return (
    <>
      <PageHero
        glyph="home"
        kicker="Kit · design-spec/*.dc.html"
        title="Redesign kit"
        count={GLYPH_KINDS.length}
        text="Every shared piece of the approved redesign. Hover a glyph tile to see its one animated part; reduced-motion turns all motion off."
        actions={<><button className="k-btn k-btn--y">Primary</button><button className="k-btn">Secondary</button><button className="k-btn k-btn--k">Dark</button></>}
        art={
          <div className="grid grid-cols-2 gap-3 rounded-[18px] border border-dashed border-[var(--k-hero-line)] p-[18px] sm:grid-cols-4">
            {RINGS.map((r, i) => <CoverRing key={r.label} {...r} delayMs={i * 140} />)}
          </div>
        }
      />

      <StatStrip items={[
        { value: '113', label: 'product codes', tone: 'var(--k-tone-blue)' },
        { value: '4,694', label: 'variants', tone: 'var(--k-tone-green)' },
        { value: '78', label: 'size charts', tone: 'var(--k-tone-amber)' },
        { value: '121', label: 'bundles', tone: 'var(--k-rust)' },
        { value: '57', label: 'colours', tone: 'var(--k-tone-violet)' },
      ]} />

      <StickyTabs items={[{ id: 'glyphs', label: 'Glyphs' }, { id: 'tiles', label: 'Tiles' }, { id: 'panels', label: 'Panels', count: 2 }]} />

      <Panel id="glyphs" title="Glyphs" sub="24 duotone kinds — hover a tile" glyph="spark">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          {GLYPH_KINDS.map(k => (
            <div key={k} className="k-row k-hl flex-col !gap-1" tabIndex={0}>
              <Glyph kind={k} size={32} />
              <IdChip>{k}</IdChip>
            </div>
          ))}
        </div>
        <p className="k-ps mt-3 flex items-center gap-2"><Glyph kind="alarm" live /> <code>live</code> prop loops without hover.</p>
      </Panel>

      <section id="tiles" className="flex flex-col gap-[10px]">
        <h2 className="m-0 flex items-center gap-[10px]"><span className="k-cap">Instrument tiles</span><span className="h-px flex-1 bg-[var(--k-line-3)]" /></h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
          <InstTile href="/dashboard" glyph="sheet" name="Upload" does="Excel → validated Shopify drafts in 4 steps" fact="Last: 33 of 33 created" tone="var(--k-tone-amber)" delayMs={0} />
          <InstTile href="/collections" glyph="folder" name="Collections" does="Create collections and edit their metafields" fact="Newest: Shop All Men Jackets 2" tone="var(--k-tone-green)" delayMs={40} />
          <InstTile href="/product-master" glyph="cube" name="Master Hub" does="Product warehouse + taxonomy codes" fact="113 codes · 42 errors" tone="var(--k-tone-violet)" delayMs={80} />
          <InstTile href="/size-charts" glyph="ruler" name="Size Charts" does="Measurement guides and who gets them" fact="78 charts on 642 products" tone="var(--k-tone-teal)" delayMs={120} />
        </div>
      </section>

      <div id="panels" className="grid gap-[18px] lg:grid-cols-2">
        <Panel title="Cards" sub="Hover draws the top rule; click selects" glyph="copy"
          actions={<StickyTabs label="View" value={view} onChange={setView} items={[{ id: 'cards', label: 'Cards' }, { id: 'atoms', label: 'Atoms' }]} />}>
          {view === 'cards' ? (
            <div className="grid grid-cols-2 gap-3">
              {[0, 1, 2, 3].map(i => (
                <KCard key={i} selected={picked === i} onClick={() => setPicked(i)} className="flex min-h-[88px] flex-col gap-1 p-3">
                  <IdChip>SMCHS-0{i + 1}</IdChip>
                  <span className="text-[13.5px] font-semibold">Card {i + 1}</span>
                </KCard>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Status>Live</Status><Status tone="warn">Manual</Status><Status tone="bad">Failed</Status><Status tone="info">Queued</Status><Status tone="muted">Draft</Status>
              <IdChip>gid://shopify/Product/8812</IdChip>
            </div>
          )}
        </Panel>

        <Panel title="Fields" sub="k-field · k-search · k-cap labels" glyph="search" soft>
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-[4px]"><span className="k-cap">Selling price</span><input className="k-field" defaultValue="₹1,299" /></label>
            <label className="k-search">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input type="search" placeholder="Search by name or hex…" aria-label="Search" />
            </label>
          </div>
        </Panel>
      </div>

      <Panel title="Backdrop" sub="Dot grid + blurred orbs (already behind every AppShell page)" glyph="layers">
        <div className="relative isolate h-40 overflow-hidden rounded-[14px] border border-[var(--k-line)]"><Backdrop /></div>
      </Panel>
    </>
  )
}
