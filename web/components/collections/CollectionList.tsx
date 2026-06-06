'use client'

import { useState, useEffect, useCallback } from 'react'
import type { CollectionSummary } from '@/lib/shopify-client'
import HelpTips from '@/components/ui/HelpTips'

const HELP_TIPS = [
  { icon: '🔍', text: 'Search collections by name; filter by Smart or Manual type.' },
  { icon: '🆕', text: 'New collection (admins): create a Smart collection with rules or a Manual one with hand-picked products.' },
  { icon: '🖼️', text: 'Open a collection to edit its banners, FAQ and "why you\'ll love this" images. Drag image files from your computer to upload; drag thumbnails to reorder; click to enlarge.' },
  { icon: '🧩', text: 'FAQ2 / metaobjects: click a chip to edit its content, or "Create new" to add one inline.' },
  { icon: '☑️', text: 'Select (admins) → tick collections → Edit selected to bulk-edit titles, descriptions, template and SEO; expand any row for its metafields.' },
  { icon: '✅', text: 'Saving asks for confirmation before writing to Shopify. Removing an image has a 10-second undo. Every change is logged + emailed.' },
]

interface Props {
  onOpen: (c: { id: string; title: string }) => void
  onCreate: () => void
  onBulkEdit?: (ids: string[]) => void
  canCreate?: boolean
}

function GridIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
    </svg>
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

  const inputStyle = { background: 'var(--bg-white)', borderColor: 'var(--border)', color: 'var(--text)' }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>Collections</h1>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text3)' }}>Create, find, and update collection metafields.</p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {canBulk && (
            <button
              onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors hover:opacity-80"
              style={selectMode ? { background: 'var(--text)', color: 'var(--bg-base)', borderColor: 'var(--text)' } : { borderColor: 'var(--border-mid)', color: 'var(--text2)' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
              {selectMode ? 'Cancel' : 'Select'}
            </button>
          )}
          {canCreate && (
            <button
              onClick={onCreate}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] hover:brightness-105"
              style={{ background: 'var(--accent)', color: 'var(--text-primary)' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
              New collection
            </button>
          )}
        </div>
      </div>

      {/* Search row */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text3)' }}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') load(q, type) }}
            placeholder="Search collections by name…"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2"
            style={{ ...inputStyle, ['--tw-ring-color' as string]: 'var(--accent-soft)' }}
          />
        </div>
        <select
          value={type}
          onChange={e => { const t = e.target.value as '' | 'smart' | 'custom'; setType(t); load(q, t) }}
          className="px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2"
          style={{ ...inputStyle, ['--tw-ring-color' as string]: 'var(--accent-soft)' }}
        >
          <option value="">All types</option>
          <option value="smart">Smart</option>
          <option value="custom">Manual</option>
        </select>
        <button onClick={() => load(q, type)} disabled={loading} className="px-5 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] disabled:opacity-50" style={{ background: 'var(--text)', color: 'var(--bg-base)' }}>
          {loading ? 'Searching…' : 'Search'}
        </button>
      </div>

      <HelpTips tips={HELP_TIPS} />

      {/* Section label */}
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text2)' }}>
          {searched ? 'Results' : 'Newest collections'}
        </h2>
        {searched && (
          <button onClick={() => { setQ(''); setType(''); load('', '') }} className="text-xs font-medium transition-colors hover:opacity-70" style={{ color: 'var(--text-link)' }}>Clear filters</button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</div>
      )}

      {/* Bento grid */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[4/5] rounded-2xl border animate-pulse" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border py-16 text-center" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
          <div className="inline-flex mb-3" style={{ color: 'var(--text3)' }}><GridIcon size={32} /></div>
          <p className="text-sm" style={{ color: 'var(--text2)' }}>No collections found.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {items.map((c, i) => {
            // First tile is a wide feature on desktop only, for bento rhythm.
            const feature = !searched && i === 0
            const isSel = selected.has(c.id)
            return (
              <button
                key={c.id}
                onClick={() => (selectMode ? toggleSel(c.id) : onOpen({ id: c.id, title: c.title }))}
                className={`group text-left rounded-xl sm:rounded-2xl border overflow-hidden flex flex-col transition-all duration-300 hover:-translate-y-0.5 ${feature ? 'lg:col-span-2 lg:row-span-2' : ''}`}
                style={{ background: 'var(--surface)', borderColor: isSel ? 'var(--accent)' : 'var(--border)', boxShadow: 'var(--shadow-sm)', outline: isSel ? '2px solid var(--accent)' : 'none' }}
              >
                <div className={`relative overflow-hidden aspect-[4/3] ${feature ? 'lg:aspect-auto lg:flex-1' : ''}`} style={{ background: 'var(--bg-muted)' }}>
                  {c.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.image} alt="" className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-105" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--text3)' }}><GridIcon size={feature ? 40 : 26} /></div>
                  )}
                  <span className="absolute top-2.5 left-2.5 text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ background: 'var(--accent-warm-tint)', color: 'var(--text)' }}>
                    {c.isSmart ? 'Smart' : 'Manual'}
                  </span>
                  {selectMode && (
                    <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full border-2 flex items-center justify-center" style={{ borderColor: isSel ? 'var(--accent)' : 'rgba(255,255,255,0.9)', background: isSel ? 'var(--accent)' : 'rgba(0,0,0,0.25)' }}>
                      {isSel && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                    </span>
                  )}
                </div>
                <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className={`font-semibold truncate text-xs sm:text-sm ${feature ? 'lg:text-base' : ''}`} style={{ color: 'var(--text)' }}>{c.title}</p>
                    <p className="text-[10px] sm:text-[11px] tabular-nums" style={{ color: 'var(--text3)' }}>{c.productsCount} products</p>
                  </div>
                  <svg className="shrink-0 opacity-0 -translate-x-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-x-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text2)' }}><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* Sticky bulk-action bar */}
      {selectMode && (
        <>
          <div className="h-16" />
          <div className="fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur" style={{ background: 'color-mix(in srgb, var(--bg-base) 88%, transparent)', borderColor: 'var(--border)' }}>
            <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
              <span className="text-sm font-medium" style={{ color: 'var(--text2)' }}>{selected.size} selected</span>
              <button onClick={exitSelect} className="ml-auto px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors hover:opacity-80" style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}>Cancel</button>
              <button
                onClick={() => { if (selected.size && onBulkEdit) { onBulkEdit([...selected]); exitSelect() } }}
                disabled={selected.size === 0}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: 'var(--accent)', color: 'var(--text-primary)' }}
              >
                Edit {selected.size || ''} selected
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
