'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { LayoutGrid, List, Plus, Search, X } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { PageHero, StickyTabs } from '@/components/kit'
import { cdnImg } from '@/lib/cdn'
import { bundleReadiness, slotCountTabs, type Bundle } from '@/lib/bundles'
import BundleCreator from '@/components/bundles/BundleCreator'
import { BundleEditor } from '@/components/bundles/BundleEditor'
import { BundleStats, type StatFilter } from '@/components/bundles/BundleStats'
import { BundleCard, bundleIssues, rupees } from '@/components/bundles/BundleCard'
import { useBundleMedia } from '@/components/bundles/bundle-media'
import { useUrlParam } from '@/lib/use-url-param'

type TabKey = 'all' | number
type View = 'card' | 'list'

const VIEW_KEY = 'bundles:view'
const HERO_TEXT = 'Pick Any N combos: which products the shopper picks from, what the pack costs, and what still needs setting up before it can sell.'

export default function BundlesPage() {
  return <Suspense fallback={<div className="flex justify-center py-24"><Spinner /></div>}><BundlesScreen /></Suspense>
}

function BundlesScreen() {
  const toast = useToast()
  const [bundles, setBundles] = useState<Bundle[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState<TabKey>('all')
  const [stat, setStat] = useState<StatFilter>('all')
  const [q, setQ] = useState('')
  const [view, setView] = useState<View>('card')
  const [bundleParam, setBundleParam] = useUrlParam('bundle')
  const media = useBundleMedia(bundles)

  // Remember the layout per person; it is a preference, not state worth a round trip.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY)
      if (saved === 'card' || saved === 'list') setView(saved)
    } catch {
      /* private mode — the default view is fine */
    }
  }, [])

  const chooseView = useCallback((v: View) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* not worth telling anyone about */
    }
  }, [])

  const load = useCallback(
    (announce: boolean) =>
      fetch('/api/shopify/bundles')
        .then(r => r.json())
        .then(d => {
          if (d.error) throw new Error(d.error)
          setBundles(d.bundles)
          setLoadError('')
        })
        .catch(e => {
          const message = e instanceof Error ? e.message : 'Could not load bundles'
          setLoadError(message)
          if (announce) toast.show(message, { tone: 'error' })
        }),
    [toast],
  )

  useEffect(() => {
    load(true)
  }, [load])

  const tabs = useMemo(() => slotCountTabs(bundles ?? []), [bundles])
  const unknownCount = useMemo(() => (bundles ?? []).filter(b => bundleReadiness(b) === 'unknown').length, [bundles])

  const visible = useMemo(() => {
    if (!bundles) return []
    const needle = q.trim().toLowerCase()
    return bundles.filter(b => {
      if (tab !== 'all' && b.slotCount !== tab) return false
      if (stat === 'no-parent' && (b.parentLinksComplete === false || b.parents.length > 0)) return false
      if (stat === 'sellable' && bundleReadiness(b) !== 'ready') return false
      if (stat === 'attention' && bundleReadiness(b) === 'ready') return false
      if (stat === 'unknown' && bundleReadiness(b) !== 'unknown') return false
      if (!needle) return true
      return (
        b.displayName.toLowerCase().includes(needle) ||
        b.handle.toLowerCase().includes(needle) ||
        (b.styleCode ?? '').toLowerCase().includes(needle) ||
        b.parents.some(p => p.title.toLowerCase().includes(needle)) ||
        b.handles.some(h => h.includes(needle))
      )
    })
  }, [bundles, tab, stat, q])

  const newButton = (
    <button type="button" className="k-btn k-btn--y" onClick={() => setBundleParam('new', { push: true })}>
      <Plus className="h-4 w-4" aria-hidden /> New bundle
    </button>
  )

  if (bundles === null) {
    return (
      <>
        <PageHero glyph="box" kicker="Catalog · Bundles" title="Bundles" text={HERO_TEXT} actions={newButton} />
        {loadError ? (
          <div role="alert" className="k-panel mx-auto w-full max-w-lg text-center">
            <h2 className="k-pt">Could not load bundles</h2>
            <p className="k-ps mt-2 block">{loadError}</p>
            <button type="button" className="k-btn mt-4" onClick={() => { setLoadError(''); void load(true) }}>Retry</button>
          </div>
        ) : (
          <div className="flex items-center justify-center py-16"><Spinner /></div>
        )}
      </>
    )
  }

  if (bundleParam) {
    const selected = bundles.find(b => b.handle === bundleParam)
    const back = () => setBundleParam(null, { push: true })
    if (bundleParam === 'new') {
      return <div className="w-full">
        <button type="button" onClick={back} className="k-btn mb-4">← All bundles</button>
        <BundleCreator onDone={() => { void load(false); back() }} onCancel={back} />
      </div>
    }
    if (!selected) return <div className="k-panel mx-auto max-w-3xl text-center">
      <h2 className="k-pt">Bundle not found</h2>
      <p className="k-ps mt-2 block">It may have changed since you opened this link.</p>
      <button type="button" className="k-btn mt-4" onClick={back}>Back to bundles</button>
    </div>
    return <BundleEditor key={selected.id} bundle={selected} onBack={back} onSaved={() => load(false)} />
  }

  const filtered = stat !== 'all' || !!q

  return (
    <>
      <PageHero
        glyph="box"
        kicker="Catalog · Bundles"
        title="Bundles"
        count={bundles.length}
        text={HERO_TEXT}
        actions={newButton}
        art={<HeroArt bundles={bundles} media={media} tabs={tabs} />}
      />

      <BundleStats bundles={bundles} active={stat} onFilter={setStat} />

      {(loadError || unknownCount > 0) && (
        <div className="flex flex-col gap-2">
          {loadError && <div role="alert" className="k-row !block !bg-[var(--k-cream-3)] text-[13px]">Refresh failed; showing last loaded bundles. {loadError} <button type="button" className="font-semibold text-[var(--k-brown)] underline" onClick={() => void load(true)}>Retry</button></div>}
          {unknownCount > 0 && <div role="status" className="k-row !block !bg-[var(--k-cream-3)] text-[13px]">{unknownCount} bundle {unknownCount === 1 ? 'status needs' : 'statuses need'} verification because Shopify returned incomplete product links or offer-map data. <button type="button" className="font-semibold text-[var(--k-brown)] underline" onClick={() => setStat('unknown')}>Review unverified</button></div>}
        </div>
      )}

      <StickyTabs
        label="Bundle size"
        value={String(tab)}
        onChange={id => setTab(id === 'all' ? 'all' : Number(id))}
        items={[
          { id: 'all', label: 'All', count: bundles.length },
          ...tabs.map(n => ({ id: String(n), label: `Pick Any ${n}`, count: bundles.filter(b => b.slotCount === n).length })),
        ]}
      />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="k-search min-w-0 flex-[1_1_240px]">
            <Search className="h-[15px] w-[15px] flex-none" aria-hidden />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search bundles or a product inside" aria-label="Search bundles" />
          </label>
          <div role="group" aria-label="Layout" className="flex gap-1 rounded-[14px] border border-[var(--k-line-4)] bg-[var(--k-track)] p-1">
            <ViewButton active={view === 'card'} onClick={() => chooseView('card')} label="Card view"><LayoutGrid className="h-4 w-4" /></ViewButton>
            <ViewButton active={view === 'list'} onClick={() => chooseView('list')} label="List view"><List className="h-4 w-4" /></ViewButton>
          </div>
        </div>

        {filtered && (
          <div className="flex items-center gap-2 text-[12.5px] text-[var(--k-mute)]">
            <span>{visible.length} of {bundles.length}</span>
            <button type="button" onClick={() => { setStat('all'); setQ('') }} className="inline-flex min-h-[32px] items-center gap-1 font-semibold text-[var(--k-brown)] underline-offset-2 hover:underline">
              <X className="h-3 w-3" /> Clear filters
            </button>
          </div>
        )}

        {visible.length === 0 ? (
          <div className="k-panel">
            <EmptyState
              title="No bundles here"
              hint={filtered ? 'Nothing matches these filters.' : tab === 'all' ? 'No bundle metaobjects were found.' : `Nothing uses ${tab} slots yet. Create one and it will appear here.`}
            />
          </div>
        ) : view === 'card' ? (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 2xl:grid-cols-5">
            {visible.map(b => (
              <li key={b.id} className="min-w-0">
                <BundleCard bundle={b} photos={media[b.id] ?? []} onOpen={() => setBundleParam(b.handle, { push: true })} />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="k-panel flex flex-col gap-2 !p-2.5">
            {visible.map(b => {
              const parent = b.parents[0]
              const issues = bundleIssues(b)
              const thumb = media[b.id]?.[0] ?? parent?.image
              return (
                <li key={b.id}>
                  <button type="button" onClick={() => setBundleParam(b.handle, { push: true })} className="k-row w-full !p-2.5 text-left">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cdnImg(thumb, 40)} alt="" loading="lazy" className="h-12 w-10 flex-none rounded-lg border border-[var(--k-line-2)] bg-[var(--k-paper)] object-contain" />
                    ) : (
                      <span className="h-12 w-10 flex-none rounded-lg bg-[var(--k-cream-3)]" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold leading-snug">{parent?.title ?? b.displayName}</span>
                      <span className="block text-[11.5px] text-[var(--k-mute)]">
                        Pick Any {b.slotCount} · {b.source === 'combo_family' ? `dynamic colours · ${b.styleCode || 'style code missing'}` : `${b.handles.length} colours`}
                      </span>
                    </span>
                    {issues.map(i => (
                      <span key={i.label} className="k-st hidden sm:inline-flex" style={{ color: i.tone === 'error' ? 'var(--k-rust)' : 'var(--k-brown)' }}>{i.label}</span>
                    ))}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}

/** Ribbon colours for the sizes in use, smallest first (spec palette); extra sizes reuse the last. */
const RIBBON = ['#F0C61E', '#E0B21A', '#C9A882', '#B25A2B', '#8C5A2B']

/**
 * Hero art: one real bundle (its member photos, price and colour count) above a ribbon
 * of how many bundles use each size. Plain flex — nothing absolutely positioned — so it
 * fits its content at every width.
 */
function HeroArt({ bundles, media, tabs }: { bundles: Bundle[]; media: Record<string, string[]>; tabs: number[] }) {
  const reduce = useReducedMotion()
  const featured = useMemo(() => {
    const priced = bundles.filter(b => bundleReadiness(b) === 'ready' && rupees(b.parents[0]?.price))
    return priced.find(b => b.slotCount === 3) ?? priced[0] ?? bundles.find(b => b.parents[0]) ?? bundles[0]
  }, [bundles])
  const sizes = tabs.map(n => ({ n, count: bundles.filter(b => b.slotCount === n).length })).filter(s => s.count > 0)
  const photos = (featured && media[featured.id]) || []
  const parent = featured?.parents[0]
  const price = rupees(parent?.price)
  const compare = rupees(parent?.compareAtPrice)

  return (
    <div className="flex w-full flex-col gap-[18px]">
      {featured && (
        <div className="flex items-center gap-4 sm:gap-[18px]">
          {photos.length > 0 && (
            <div className="flex flex-none gap-2">
              {photos.slice(0, 3).map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={cdnImg(src, 76)} alt={`${parent?.title ?? featured.displayName} — choice ${i + 1}`}
                  className="aspect-[4/5] w-[60px] rounded-xl border-2 border-[var(--k-paper)] bg-[var(--k-paper)] object-contain shadow-[0_14px_24px_-16px_rgba(140,90,43,.6)] sm:w-[76px]" />
              ))}
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="k-cap">Pick any {featured.slotCount}</span>
            {price && (
              <span className="flex flex-wrap items-baseline gap-2">
                <span className="text-[24px] font-semibold leading-none">₹{price}</span>
                {compare && compare !== price && <s className="text-[12.5px] text-[var(--k-mute-2)]">₹{compare}</s>}
              </span>
            )}
            <span className="text-[12px] leading-[1.45] text-[var(--k-ink-3)]">
              {parent?.title ?? featured.displayName} · {featured.source === 'combo_family' ? `colours follow ${featured.styleCode || 'style code'}` : `${featured.handles.length} colours to choose from`}
            </span>
          </div>
        </div>
      )}
      {sizes.length > 0 && (
        <div>
          <span className="k-cap mb-2 block">{bundles.length} bundles by size</span>
          <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-[7px]">
            {sizes.map((s, i) => (
              <motion.span
                key={s.n}
                className="block origin-left"
                style={{ flex: `${s.count} 1 0`, background: RIBBON[Math.min(i, RIBBON.length - 1)] }}
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.8, ease: [0.05, 0.7, 0.1, 1], delay: 0.3 + i * 0.08 }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-[10.5px] font-semibold text-[var(--k-ink-3)]">
            {sizes.map(s => <span key={s.n}>Pick {s.n} · {s.count}</span>)}
          </div>
        </div>
      )}
    </div>
  )
}

function ViewButton({ active, onClick, label, children }: { active: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={active} className={`k-tab w-10 justify-center !px-0 [@media(pointer:coarse)]:w-11 ${active ? 'on' : ''}`}>
      {children}
    </button>
  )
}
