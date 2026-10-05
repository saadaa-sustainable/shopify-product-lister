'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { CollectionSummary } from '@/lib/shopify-client'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui'
import HelpTips from '@/components/ui/HelpTips'
import { HistoryButton } from '@/components/history/HistoryButton'
import { Glyph, PageHero, Status, StickyTabs, type GlyphKind } from '@/components/kit'
import { cdnImg } from '@/lib/cdn'
import '@/components/g2/g2.css'
import { Search, Sparkles, ImageIcon, Puzzle, CheckSquare, CheckCircle2 } from 'lucide-react'

const HELP_TIPS = [
  { icon: <Search className="w-4 h-4" />, text: 'Search collections by name; filter by Smart or Manual type.' },
  { icon: <Sparkles className="w-4 h-4" />, text: 'New collection (admins): create a Smart collection with rules or a Manual one with hand-picked products.' },
  { icon: <ImageIcon className="w-4 h-4" />, text: 'Pick a collection to see its overview, then open it to edit its banners, FAQ and "why you\'ll love this" images. Drag image files from your computer to upload; drag thumbnails to reorder; click to enlarge.' },
  { icon: <Puzzle className="w-4 h-4" />, text: 'FAQ2 / metaobjects: click a chip to edit its content, or "Create new" to add one inline.' },
  { icon: <CheckSquare className="w-4 h-4" />, text: 'Select (admins) → tick collections → Edit selected to bulk-edit titles, descriptions, template and SEO; expand any row for its metafields.' },
  { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Saving asks for confirmation before writing to Shopify. Removing an image has a 10-second undo. Every change is logged + emailed.' },
]

const STORE_DOMAIN = 'saadaa.in'
const ADMIN_STORE = 'saadaa-design'
const numericId = (gid: string) => gid.split('/').pop() ?? gid

/** The four metafield groups the editor shows (same split as MetafieldEditor). */
const MF_GROUPS: [GlyphKind, string, string][] = [
  ['image', 'Banners', 'Desktop and mobile'],
  ['layers', 'Images', 'Feature images'],
  ['log', 'Content', 'Text and policies'],
  ['folder', 'Linked', 'Pages, products, metaobjects'],
]

const TYPES: ['' | 'smart' | 'custom', string][] = [['', 'All types'], ['smart', 'Smart'], ['custom', 'Manual']]

interface Props {
  onOpen: (c: { id: string; title: string }) => void
  onCreate: () => void
  onBulkEdit?: (ids: string[]) => void
  canCreate?: boolean
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
  )
}

function Chevron() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--k-sand)" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
}

/**
 * Product photo tray: 3×3 on desktop, 2×2 on phones (cells past the 4th hide under 640px).
 * Contain on cream so no garment is cropped. Falls back to the collection image, then a glyph.
 */
function PhotoTray({ c }: { c: CollectionSummary }) {
  const imgs = (c.productImages ?? []).slice(0, 9)
  if (!imgs.length) {
    return (
      <span className="g2-tray flex aspect-[9/10] items-center justify-center overflow-hidden rounded-[14px]">
        {c.image
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={cdnImg(c.image, 240)} alt="" loading="lazy" decoding="async" />
          : <Glyph kind="folder" size={52} />}
      </span>
    )
  }
  return (
    <span className="g2-tray grid grid-cols-2 gap-[3px] overflow-hidden rounded-[14px] p-[3px] sm:grid-cols-3">
      {Array.from({ length: 9 }).map((_, i) => (
        <span key={i} className={`aspect-[3/4] overflow-hidden rounded-[8px] ${i >= 4 ? 'max-sm:hidden' : ''}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {imgs[i] && <img src={cdnImg(imgs[i], 80)} alt="" loading="lazy" decoding="async" />}
        </span>
      ))}
    </span>
  )
}

export default function CollectionList({ onOpen, onCreate, onBulkEdit, canCreate = false }: Props) {
  const [q, setQ] = useState('')
  const [type, setType] = useState<'' | 'smart' | 'custom'>('')
  const [items, setItems] = useState<CollectionSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searched, setSearched] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [focusId, setFocusId] = useState<string | null>(null)
  const overviewRef = useRef<HTMLElement>(null)

  const canBulk = canCreate && !!onBulkEdit

  function toggleSel(id: string) {
    setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  function exitSelect() { setSelectMode(false); setSelected(new Set()) }

  const load = useCallback(async (searchQ: string, searchType: string) => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (searchQ.trim()) params.set('q', searchQ.trim())
      if (searchType) params.set('type', searchType)
      const res = await fetch(`/api/shopify/collections?${params.toString()}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Load failed')
      setItems(data.collections ?? [])
      setSearched(Boolean(searchQ.trim() || searchType))
    } catch (e) {
      setItems([])
      setError(e instanceof Error ? e.message : 'Load failed')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load('', '') }, [load])

  const clear = () => { setQ(''); setType(''); load('', '') }

  // The overview follows the picked card; defaults to the first one in the grid.
  const focus = items.find(c => c.id === focusId) ?? items[0] ?? null

  function pick(c: CollectionSummary) {
    if (selectMode) { toggleSel(c.id); return }
    setFocusId(c.id)
    // Phones stack the overview under the grid — bring it into view.
    if (window.matchMedia('(max-width: 767px)').matches) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      requestAnimationFrame(() => overviewRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }))
    }
  }

  // Hero art: the newest collections on screen, longest bar = most products.
  const bars = useMemo(() => {
    const top = items.slice(0, 5).sort((a, b) => b.productsCount - a.productsCount)
    const max = Math.max(1, ...top.map(c => c.productsCount))
    return top.map(c => ({ id: c.id, title: c.title, n: c.productsCount, pct: (c.productsCount / max) * 100 }))
  }, [items])

  const heroArt = bars.length > 0 ? (
    <div className="ml-auto flex w-full max-w-[420px] flex-col gap-3 rounded-[18px] border border-dashed border-[var(--k-hero-line)] bg-[radial-gradient(120%_140%_at_50%_0%,var(--k-cream-3),var(--k-cream-4)_70%)] p-[18px]">
      <span className="k-cap">{searched ? 'Results' : 'Newest'} · products in each</span>
      {bars.map((b, i) => (
        <div key={b.id} className="flex flex-col gap-[5px]">
          <span className="flex justify-between gap-2 text-[12.5px] font-bold">
            <span className="min-w-0">{b.title}</span>
            <span className="font-extrabold tabular-nums">{b.n}</span>
          </span>
          <span className="block h-[10px] overflow-hidden rounded-[5px] bg-[var(--k-ring-track)]">
            <span className="g2-growh" style={{ width: `${Math.max(2, b.pct)}%`, animationDelay: `${200 + i * 90}ms` }} />
          </span>
        </div>
      ))}
    </div>
  ) : undefined

  const liveUrl = focus ? `https://${STORE_DOMAIN}/collections/${focus.handle}` : '#'
  const adminUrl = focus ? `https://admin.shopify.com/store/${ADMIN_STORE}/collections/${numericId(focus.id)}` : '#'
  const focusImgs = focus?.productImages ?? []

  return (
    <div className="space-y-6">
      <PageHero
        glyph="folder"
        kicker="Catalog · Collections"
        title="Collections"
        text="Create a collection, find any of them, and edit its banners, images, content and linked metafields. Changes are saved together, after a confirm."
        actions={<>
          {canCreate && <button type="button" className="k-btn k-btn--y" onClick={onCreate}>+ New collection</button>}
          {canBulk && (
            <button type="button" className={selectMode ? 'k-btn on' : 'k-btn'} aria-pressed={selectMode}
              onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}>
              {selectMode ? 'Cancel select' : 'Select'}
            </button>
          )}
          <HistoryButton area="collections" title="Collections history" />
        </>}
        art={heroArt}
      />

      {/* Search + type */}
      <div className="flex flex-wrap items-center gap-[10px]">
        <label className="k-search min-w-0 flex-[1_1_320px]">
          <SearchIcon />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') load(q, type) }}
            placeholder="Search collections by name…"
            aria-label="Search collections"
          />
        </label>
        <div className="grid flex-[1_1_auto] grid-cols-4 gap-2 sm:flex sm:flex-none" role="group" aria-label="Filter by collection type">
          {TYPES.map(([v, l]) => (
            <button key={v || 'all'} type="button" aria-pressed={type === v}
              className={`k-btn min-h-[44px] !px-3 ${type === v ? 'on' : ''}`}
              onClick={() => { setType(v); load(q, v) }}>
              {l}
            </button>
          ))}
          <button type="button" className="k-btn min-h-[44px] !px-3" onClick={() => load(q, type)} disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </div>
      </div>

      <HelpTips tips={HELP_TIPS} />

      {error && (
        <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }} role="alert">{error}</div>
      )}

      {!loading && items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <StickyTabs items={[
              { id: 'newest', label: searched ? 'Results' : 'Newest collections', count: items.length },
              ...(focus ? [{ id: 'overview', label: `Overview · ${focus.title.replace(/^Shop All /, '')}` }] : []),
            ]} />
          </div>
          {searched && (
            <button type="button" onClick={clear} className="k-btn">Clear filters</button>
          )}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="k-card flex flex-col gap-2 p-2">
              <Skeleton width="100%" height="auto" borderRadius="14px" className="aspect-[9/10]" />
              <Skeleton width="70%" height="12px" />
              <Skeleton width="40%" height="10px" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="k-panel">
          <EmptyState
            icon={<Glyph kind="folder" size={40} />}
            title={searched ? 'No collections match your search' : 'No collections found'}
            hint={searched ? 'Try a different name or clear the filters.' : undefined}
            action={searched ? <Button variant="secondary" size="sm" onClick={clear}>Clear filters</Button> : undefined}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-[18px]">
          <section id="newest" className="min-w-0 flex-[999_1_480px] scroll-mt-20" aria-label={searched ? 'Results' : 'Newest collections'}>
            <div className="@container">
              <div className="grid grid-cols-2 gap-[10px] @[560px]:grid-cols-3 @[560px]:gap-3 @[820px]:grid-cols-4">
                {items.map((c, i) => {
                  const isSel = selected.has(c.id)
                  const isFocus = !selectMode && focus?.id === c.id
                  return (
                    <motion.button
                      key={c.id}
                      type="button"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0, transition: { duration: 0.32, delay: Math.min(i, 12) * 0.03, ease: [0.05, 0.7, 0.1, 1] } }}
                      onClick={() => pick(c)}
                      className={`k-card k-hl flex flex-col p-2 ${isSel || isFocus ? 'on' : ''}`}
                      aria-pressed={selectMode ? isSel : isFocus}
                      aria-label={selectMode ? `${isSel ? 'Deselect' : 'Select'} ${c.title}` : `Show ${c.title} overview`}
                    >
                      <span className="relative block">
                        <PhotoTray c={c} />
                        {selectMode && (
                          <span
                            className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border-2"
                            style={{ borderColor: isSel ? '#D9B113' : 'rgba(255,255,255,0.9)', background: isSel ? '#F0C61E' : 'rgba(22,21,19,0.3)' }}
                            aria-hidden="true"
                          >
                            {isSel && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#161513" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                          </span>
                        )}
                      </span>
                      <span className="flex flex-col gap-1 px-1 pb-0.5 pt-[10px]">
                        <span className="text-[13.5px] font-extrabold leading-[1.3]">{c.title}</span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <Status tone={c.isSmart ? 'info' : 'warn'}>{c.isSmart ? 'Smart' : 'Manual'}</Status>
                          <span className="text-[12px] tabular-nums text-[var(--k-mute)]">{c.productsCount} products</span>
                        </span>
                      </span>
                    </motion.button>
                  )
                })}
              </div>
            </div>
          </section>

          {focus && (
            <aside id="overview" ref={overviewRef} className="k-panel min-w-0 flex-[1_1_320px] scroll-mt-20 overflow-hidden !p-0 md:sticky md:top-[64px]" aria-label="Collection overview">
              <div className="border-b border-[var(--k-line-2)] bg-[radial-gradient(120%_140%_at_0%_0%,var(--k-cream),var(--k-hero-end)_70%)] px-[18px] pb-3 pt-[18px]">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="k-cap">Collection overview</span>
                  <span className="ml-auto"><Status tone={focus.isSmart ? 'info' : 'warn'}>{focus.isSmart ? 'Smart' : 'Manual'} · {focus.productsCount} products</Status></span>
                </span>
                <h2 className="k-pt !mt-2 !text-[20px]">{focus.title}</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={liveUrl} target="_blank" rel="noreferrer" className="k-btn !min-h-[36px]">View on store ↗</a>
                  <a href={adminUrl} target="_blank" rel="noreferrer" className="k-btn !min-h-[36px]">Edit in Shopify</a>
                </div>
              </div>
              <div className="flex flex-col gap-2 px-[18px] py-[14px]">
                <span className="k-cap">Metafields</span>
                {MF_GROUPS.map(([kind, label, sub]) => (
                  <button key={label} type="button" onClick={() => onOpen({ id: focus.id, title: focus.title })}
                    className="k-hl k-row min-h-[54px] w-full !py-2 text-left" aria-label={`Edit ${label} metafields of ${focus.title}`}>
                    <span className="k-chip !h-8 !w-8 !bg-[var(--k-paper)]"><Glyph kind={kind} size={20} /></span>
                    <span className="flex flex-1 flex-col gap-0.5">
                      <span className="text-[13.5px] font-extrabold">{label}</span>
                      <span className="text-[12px] text-[var(--k-mute)]">{sub}</span>
                    </span>
                    <Chevron />
                  </button>
                ))}
                <span className="k-cap mt-1.5">Products</span>
                {focusImgs.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {focusImgs.slice(0, 8).map((src, i) => (
                      <span key={src + i} className={`g2-tray aspect-[3/4] overflow-hidden rounded-[10px] border border-[var(--k-line-2)] ${i >= 3 ? 'max-sm:hidden' : ''}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={cdnImg(src, 90)} alt="" loading="lazy" decoding="async" />
                      </span>
                    ))}
                    <button type="button" onClick={() => onOpen({ id: focus.id, title: focus.title })}
                      className="flex aspect-[3/4] items-center justify-center rounded-[10px] border border-[#F0D98A] bg-[var(--k-cream-3)] text-[12px] font-extrabold text-[var(--k-brown)]">
                      All {focus.productsCount}
                    </button>
                  </div>
                ) : (
                  <p className="k-ps">No product photos yet.</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-[10px] border-t border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-[18px] py-3">
                <HistoryButton area="collections" subjectId={focus.id} title={`${focus.title} — history`} size="sm" />
                <button type="button" className="k-btn k-btn--y ml-auto" onClick={() => onOpen({ id: focus.id, title: focus.title })}>
                  Open &amp; edit
                </button>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Sticky bulk-action bar */}
      <AnimatePresence>
        {selectMode && (
          <>
            <div className="fixed-bar-spacer" aria-hidden="true" />
            <motion.div
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ y: 80, opacity: 0, transition: { duration: 0.15 } }}
              className="fixed bottom-0 left-0 right-0 z-30 border-t pb-safe"
              style={{ background: 'var(--k-paper)', borderColor: 'var(--k-line)' }}
            >
              <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center gap-2 sm:gap-3">
                <span className="text-sm font-bold tabular-nums">{selected.size} selected</span>
                <button type="button" className="k-btn ml-auto" onClick={exitSelect}>Cancel</button>
                <button
                  type="button"
                  className="k-btn k-btn--y"
                  onClick={() => { if (selected.size && onBulkEdit) { onBulkEdit([...selected]); exitSelect() } }}
                  disabled={selected.size === 0}
                >
                  Edit {selected.size || ''} selected
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
