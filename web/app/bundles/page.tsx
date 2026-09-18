'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ExternalLink, Plus, Search, X } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { slotCountTabs, type Bundle, type BundleProduct } from '@/lib/bundles'
import BundleCreator from '@/components/bundles/BundleCreator'

const STORE_ADMIN = 'https://admin.shopify.com/store/saadaa-design'

type TabKey = 'all' | number

export default function BundlesPage() {
  const toast = useToast()
  const [bundles, setBundles] = useState<Bundle[] | null>(null)
  const [tab, setTab] = useState<TabKey>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  // Resolved contents, cached per bundle handle so reopening costs nothing.
  const [contents, setContents] = useState<Record<string, BundleProduct[]>>({})
  const [loadingContents, setLoadingContents] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const load = useCallback(() => {
    fetch('/api/shopify/bundles')
      .then(r => r.json())
      .then(d => { if (!d.error) setBundles(d.bundles) })
      .catch(() => { /* the initial load already surfaced any failure */ })
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch('/api/shopify/bundles')
      .then(r => r.json())
      .then(d => {
        if (cancelled) return
        if (d.error) throw new Error(d.error)
        setBundles(d.bundles)
      })
      .catch(e => {
        if (cancelled) return
        setBundles([])
        toast.show(e instanceof Error ? e.message : 'Could not load bundles', { tone: 'error' })
      })
    return () => { cancelled = true }
  }, [toast])

  const tabs = useMemo(() => slotCountTabs(bundles ?? []), [bundles])

  const visible = useMemo(() => {
    if (!bundles) return []
    const needle = q.trim().toLowerCase()
    return bundles.filter(b => {
      if (tab !== 'all' && b.slotCount !== tab) return false
      if (!needle) return true
      return (
        b.displayName.toLowerCase().includes(needle) ||
        b.handle.toLowerCase().includes(needle) ||
        b.parents.some(p => p.title.toLowerCase().includes(needle)) ||
        b.handles.some(h => h.includes(needle))
      )
    })
  }, [bundles, tab, q])

  const toggle = useCallback(async (bundle: Bundle) => {
    if (open === bundle.handle) { setOpen(null); return }
    setOpen(bundle.handle)
    if (contents[bundle.handle] || bundle.handles.length === 0) return

    setLoadingContents(bundle.handle)
    try {
      const res = await fetch(`/api/shopify/bundles/resolve?handles=${encodeURIComponent(bundle.handles.join(','))}`)
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setContents(prev => ({ ...prev, [bundle.handle]: data.products }))
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not resolve products', { tone: 'error' })
    } finally {
      setLoadingContents(null)
    }
  }, [open, contents, toast])

  if (bundles === null) {
    return <div className="flex items-center justify-center py-24"><Spinner /></div>
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <p className="max-w-3xl text-sm text-[var(--text-secondary)]">
        Every <strong>Pick Any N</strong> combo in the store. The number of slots is not set in the theme —
        it is the count of filled colour lists on the combo&apos;s <code>combo_config</code> metaobject, so a
        Pick Any 5 is simply one with five lists. Open a row to see the real products behind the handles.
      </p>

      <div className="mt-5">
        <button
          type="button"
          onClick={() => setCreating(v => !v)}
          aria-expanded={creating}
          className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--text-primary)] px-4 py-2 text-[13px] font-bold text-[var(--bg-white)]"
        >
          {creating ? <X size={15} /> : <Plus size={15} />}
          {creating ? 'Close' : 'New bundle'}
        </button>
      </div>

      {creating && (
        <div className="mt-4">
          <BundleCreator onCreated={load} />
        </div>
      )}

      {/* Tabs */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <TabButton active={tab === 'all'} onClick={() => setTab('all')}>
          All <span className="ml-1 opacity-60">{bundles.length}</span>
        </TabButton>
        {tabs.map(n => {
          const count = bundles.filter(b => b.slotCount === n).length
          return (
            <TabButton key={n} active={tab === n} onClick={() => setTab(n)}>
              Pick Any {n} <span className="ml-1 opacity-60">{count}</span>
            </TabButton>
          )
        })}
      </div>

      {/* Search */}
      <div className="relative mt-4">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search by combo name, handle, or a product inside it"
          aria-label="Search bundles"
          className="w-full rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-white)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        />
      </div>

      {visible.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="No bundles here"
            hint={
              tab === 'all'
                ? 'No combo_config metaobjects were found.'
                : `Nothing uses ${tab} slots yet. Create a combo with ${tab} filled colour lists and it will appear here.`
            }
          />
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {visible.map(bundle => (
            <li key={bundle.id} className="overflow-hidden rounded-[10px] border border-[var(--border-primary)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => toggle(bundle)}
                aria-expanded={open === bundle.handle}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-muted)]"
              >
                <span className="grid h-8 w-8 flex-none place-items-center rounded-[7px] bg-[var(--bg-muted)] font-mono text-[13px] font-bold text-[var(--text-primary)]">
                  {bundle.slotCount}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                    {bundle.displayName}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[11px] text-[var(--text-tertiary)]">
                    {bundle.handle} · {bundle.handles.length} products
                  </span>
                </span>
                <BundleFlags bundle={bundle} />
                <ChevronDown
                  size={16}
                  className={`flex-none text-[var(--text-tertiary)] transition-transform ${open === bundle.handle ? 'rotate-180' : ''}`}
                />
              </button>

              {open === bundle.handle && (
                <div className="border-t border-[var(--border-primary)] px-4 py-4">
                  <ParentList bundle={bundle} />
                  {loadingContents === bundle.handle ? (
                    <div className="py-6"><Spinner /></div>
                  ) : (
                    <SlotList bundle={bundle} products={contents[bundle.handle]} />
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        active
          ? 'rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--bg-white)]'
          : 'rounded-full border border-[var(--border-primary)] bg-[var(--bg-white)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)]'
      }
    >
      {children}
    </button>
  )
}

/** Warn about the two things that silently break a live bundle. */
function BundleFlags({ bundle }: { bundle: Bundle }) {
  const noParent = bundle.parents.length === 0
  const noOffer = bundle.parents.length > 0 && bundle.parents.every(p => !p.offerId)
  if (!noParent && !noOffer) return null
  return (
    <span className="hidden flex-none items-center gap-1 rounded-full bg-[var(--warning-soft,#fef3c7)] px-2.5 py-1 text-[11px] font-semibold text-[var(--warning-strong,#92400e)] sm:flex">
      <AlertTriangle size={12} />
      {noParent ? 'No bundle product' : 'Offer ID from theme'}
    </span>
  )
}

function ParentList({ bundle }: { bundle: Bundle }) {
  if (bundle.parents.length === 0) {
    return (
      <p className="mb-4 rounded-[8px] bg-[var(--bg-muted)] px-3 py-2 text-[13px] text-[var(--text-secondary)]">
        No product is using this combo on a Pick Any template yet.
      </p>
    )
  }
  return (
    <div className="mb-4 space-y-1.5">
      {bundle.parents.map(p => (
        <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          <a
            href={`${STORE_ADMIN}/products/${p.id.split('/').pop()}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)] underline-offset-2 hover:underline"
          >
            {p.title}
            <ExternalLink size={12} className="opacity-60" />
          </a>
          <span className="font-mono text-[11px] text-[var(--text-tertiary)]">{p.status}</span>
          <span className="font-mono text-[11px] text-[var(--text-tertiary)]">{p.templateSuffix}</span>
          <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
            {p.offerId
              ? `offer ${p.offerId}`
              : 'offer id from the theme’s built-in map'}
          </span>
        </div>
      ))}
    </div>
  )
}

function SlotList({ bundle, products }: { bundle: Bundle; products?: BundleProduct[] }) {
  const byHandle = useMemo(
    () => new Map((products ?? []).map(p => [p.handle, p])),
    [products],
  )

  return (
    <div className="space-y-4">
      {bundle.slots.map(slot => (
        <div key={slot.index}>
          <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
            Slot {slot.index} · {slot.choices.length} choices
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {slot.choices.map(choice => {
              const p = byHandle.get(choice.handle)
              return (
                <li
                  key={`${slot.index}-${choice.handle}`}
                  className="flex items-center gap-2.5 rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-2"
                >
                  {p?.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image} alt="" width={36} height={48} className="h-12 w-9 flex-none rounded-[4px] object-cover" />
                  ) : (
                    <span className="h-12 w-9 flex-none rounded-[4px] bg-[var(--bg-muted)]" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-[var(--text-primary)]">
                      {choice.color || '—'}
                    </span>
                    <span className="block truncate font-mono text-[10.5px] text-[var(--text-tertiary)]">
                      {p?.missing ? 'handle matches no product' : p?.title ?? choice.handle}
                    </span>
                    {p && !p.missing && (
                      <span className="mt-0.5 block font-mono text-[10.5px] text-[var(--text-tertiary)]">
                        {p.status} · stock {p.totalInventory ?? '—'}
                      </span>
                    )}
                  </span>
                  {p?.missing && <AlertTriangle size={14} className="flex-none text-[var(--danger-mid,#dc2626)]" />}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}
