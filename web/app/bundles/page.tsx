'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { LayoutGrid, List, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { CARD, CHIP, FIELD, TONE } from '@/lib/ui-chrome'
import { bundleReadiness, slotCountTabs, type Bundle } from '@/lib/bundles'
import BundleCreator from '@/components/bundles/BundleCreator'
import { BundleEditor } from '@/components/bundles/BundleEditor'
import { BundleStats, type StatFilter } from '@/components/bundles/BundleStats'
import { BundleCard, bundleIssues } from '@/components/bundles/BundleCard'
import { useUrlParam } from '@/lib/use-url-param'

type TabKey = 'all' | number
type View = 'card' | 'list'

const VIEW_KEY = 'bundles:view'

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

  if (bundles === null) {
    if (loadError) return <div role="alert" className="mx-auto max-w-lg px-4 py-20 text-center"><h2 className="text-xl font-semibold">Could not load bundles</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">{loadError}</p><Button className="mt-5" onClick={() => { setLoadError(''); void load(true) }}>Retry</Button></div>
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner />
      </div>
    )
  }

  if (bundleParam) {
    const selected = bundles.find(b => b.handle === bundleParam)
    const back = () => setBundleParam(null, { push: true })
    if (bundleParam === 'new') {
      return <div className="mx-auto w-full max-w-[1320px] px-4 py-5 sm:px-6">
        <button type="button" onClick={back} className="mb-4 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">← All bundles</button>
        <BundleCreator onDone={() => { void load(false); back() }} onCancel={back} />
      </div>
    }
    if (!selected) return <div className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h2 className="text-xl font-semibold">Bundle not found</h2>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">It may have changed since you opened this link.</p>
      <Button className="mt-5" onClick={back}>Back to bundles</Button>
    </div>
    return <BundleEditor key={selected.id} bundle={selected} onBack={back} onSaved={() => load(false)} />
  }

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 py-5 sm:px-6">
      <BundleStats bundles={bundles} active={stat} onFilter={setStat} />
      {loadError && <div role="alert" className="mt-4 rounded-lg border border-[var(--warning-bg)] bg-[var(--bg-page-alt)] p-3 text-sm">Refresh failed; showing last loaded bundles. {loadError} <button type="button" className="font-semibold underline" onClick={() => void load(true)}>Retry</button></div>}
      {unknownCount > 0 && <div role="status" className="mt-4 rounded-lg border border-[var(--warning-bg)] bg-[var(--bg-page-alt)] p-3 text-sm">{unknownCount} bundle {unknownCount === 1 ? 'status needs' : 'statuses need'} verification because Shopify returned incomplete product links or offer-map data. <button type="button" className="font-semibold underline" onClick={() => setStat('unknown')}>Review unverified</button></div>}

      {/* Toolbar */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip active={tab === 'all'} onClick={() => setTab('all')} label="All" count={bundles.length} />
          {tabs.map(n => (
            <Chip
              key={n}
              active={tab === n}
              onClick={() => setTab(n)}
              label={`Pick Any ${n}`}
              count={bundles.filter(b => b.slotCount === n).length}
            />
          ))}
        </div>

        <div className="ms-auto flex items-center gap-2">
          <div className="relative w-full min-w-[200px] sm:w-[280px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-[var(--text-tertiary)]" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search bundles or a product inside"
              aria-label="Search bundles"
              className={`${FIELD} pl-9`}
            />
          </div>

          <div
            role="group"
            aria-label="Layout"
            className="flex overflow-hidden rounded-lg border border-[var(--border-primary)]"
          >
            <ViewButton active={view === 'card'} onClick={() => chooseView('card')} label="Card view">
              <LayoutGrid className="h-4 w-4" />
            </ViewButton>
            <ViewButton active={view === 'list'} onClick={() => chooseView('list')} label="List view">
              <List className="h-4 w-4" />
            </ViewButton>
          </div>

          <Button onClick={() => setBundleParam('new', { push: true })} icon={<Plus className="h-4 w-4" />}>
            New bundle
          </Button>
        </div>
      </div>

      {(stat !== 'all' || q) && (
        <div className="mt-3 flex items-center gap-2 text-[12.5px] text-[var(--text-secondary)]">
          <span>
            {visible.length} of {bundles.length}
          </span>
          <button
            type="button"
            onClick={() => {
              setStat('all')
              setQ('')
            }}
            className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
          >
            <X className="h-3 w-3" />
            Clear filters
          </button>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="No bundles here"
            hint={
              stat !== 'all' || q
                ? 'Nothing matches these filters.'
                : tab === 'all'
                  ? 'No bundle metaobjects were found.'
                  : `Nothing uses ${tab} slots yet. Create one and it will appear here.`
            }
          />
        </div>
      ) : view === 'card' ? (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {visible.map(b => (
            <li key={b.id}>
              <BundleCard bundle={b} onOpen={() => setBundleParam(b.handle, { push: true })} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className={`${CARD} mt-4 divide-y divide-[var(--border-soft)] overflow-hidden`}>
          {visible.map(b => {
            const parent = b.parents[0]
            const issues = bundleIssues(b)
            return (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => setBundleParam(b.handle, { push: true })}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-page-alt)] sm:px-5"
                >
                  {parent?.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={parent.image} alt="" loading="lazy" className="h-11 w-9 flex-none rounded object-cover" />
                  ) : (
                    <span className="h-11 w-9 flex-none rounded bg-[var(--bg-page-alt)]" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                      {parent?.title ?? b.displayName}
                    </span>
                    <span className="block truncate text-[11.5px] text-[var(--text-tertiary)]">
                      Pick Any {b.slotCount} · {b.source === 'combo_family' ? `dynamic colours · ${b.styleCode || 'style code missing'}` : `${b.handles.length} colours`}
                    </span>
                  </span>
                  {issues.map(i => (
                    <span key={i.label} className={`${CHIP} ${TONE[i.tone]} hidden sm:inline-flex`}>
                      {i.label}
                    </span>
                  ))}
                </button>
              </li>
            )
          })}
        </ul>
      )}

    </div>
  )
}

function Chip({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean
  onClick: () => void
  label: string
  count: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
        active
          ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-white)]'
          : 'border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]'
      }`}
    >
      {label}
      <span className={`tabular-nums ${active ? 'opacity-70' : 'text-[var(--text-tertiary)]'}`}>{count}</span>
    </button>
  )
}

function ViewButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-[38px] w-[38px] items-center justify-center transition-colors ${
        active
          ? 'bg-[var(--text-primary)] text-[var(--bg-white)]'
          : 'bg-[var(--bg-white)] text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]'
      }`}
    >
      {children}
    </button>
  )
}
