'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { CollectionSummary } from '@/lib/shopify-client'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui'
import HelpTips from '@/components/ui/HelpTips'
import { stagger, gridContainer } from '@/lib/motion'
import { cdnImg } from '@/lib/cdn'
import { Search, Sparkles, ImageIcon, Puzzle, CheckSquare, CheckCircle2 } from 'lucide-react'

const HELP_TIPS = [
  { icon: <Search className="w-4 h-4" />, text: 'Search collections by name; filter by Smart or Manual type.' },
  { icon: <Sparkles className="w-4 h-4" />, text: 'New collection (admins): create a Smart collection with rules or a Manual one with hand-picked products.' },
  { icon: <ImageIcon className="w-4 h-4" />, text: 'Open a collection to edit its banners, FAQ and "why you\'ll love this" images. Drag image files from your computer to upload; drag thumbnails to reorder; click to enlarge.' },
  { icon: <Puzzle className="w-4 h-4" />, text: 'FAQ2 / metaobjects: click a chip to edit its content, or "Create new" to add one inline.' },
  { icon: <CheckSquare className="w-4 h-4" />, text: 'Select (admins) → tick collections → Edit selected to bulk-edit titles, descriptions, template and SEO; expand any row for its metafields.' },
  { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Saving asks for confirmation before writing to Shopify. Removing an image has a 10-second undo. Every change is logged + emailed.' },
]

interface Props {
  onOpen: (c: { id: string; title: string }) => void
  onCreate: () => void
  onBulkEdit?: (ids: string[]) => void
  canCreate?: boolean
}

function GridIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function CheckboxIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  )
}

function ArrowRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M12 5l7 7-7 7" />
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight font-display" style={{ color: 'var(--text)' }}>Collections</h1>
          <span className="block mt-1 h-1 w-10 rounded-full" style={{ background: 'linear-gradient(90deg, var(--accent-amber), transparent)' }} aria-hidden="true" />
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text3)' }}>Create, find, and update collection metafields.</p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {canBulk && (
            <Button
              variant={selectMode ? 'primary' : 'secondary'}
              size="sm"
              icon={<CheckboxIcon />}
              onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
              aria-pressed={selectMode}
            >
              {selectMode ? 'Cancel' : 'Select'}
            </Button>
          )}
          {canCreate && (
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={onCreate}
            >
              New collection
            </Button>
          )}
        </div>
      </div>

      {/* Search row */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text3)' }} aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') load(q, type) }}
            placeholder="Search collections by name…"
            className="pl-9"
            aria-label="Search collections"
          />
        </div>
        <div className="sm:w-48 shrink-0">
          <Select
            value={type}
            onChange={e => { const t = e.target.value as '' | 'smart' | 'custom'; setType(t); load(q, t) }}
            aria-label="Filter by collection type"
          >
            <option value="">All types</option>
            <option value="smart">Smart</option>
            <option value="custom">Manual</option>
          </Select>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => load(q, type)}
          disabled={loading}
          loading={loading}
        >
          {loading ? 'Searching…' : 'Search'}
        </Button>
      </div>

      <HelpTips tips={HELP_TIPS} />

      {/* Section label */}
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text2)' }}>
          {searched ? 'Results' : 'Newest collections'}
        </h2>
        {searched && (
          <button
            onClick={() => { setQ(''); setType(''); load('', '') }}
            className="text-xs font-medium transition-colors hover:opacity-70"
            style={{ color: 'var(--text-link)' }}
          >
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }} role="alert">{error}</div>
      )}

      {/* Grid */}
      {loading ? (
        <div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4"
          aria-hidden="true"
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl sm:rounded-2xl border overflow-hidden flex flex-col"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <Skeleton width="100%" height="auto" borderRadius="0" className="aspect-[4/3]" />
              <div className="p-2.5 sm:p-3 space-y-1.5">
                <Skeleton width="70%" height="12px" />
                <Skeleton width="40%" height="10px" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
          <EmptyState
            icon={<GridIcon size={32} />}
            title={searched ? 'No collections match your search' : 'No collections found'}
            hint={searched ? 'Try a different name or clear the filters.' : undefined}
            action={searched ? (
              <Button variant="secondary" size="sm" onClick={() => { setQ(''); setType(''); load('', '') }}>
                Clear filters
              </Button>
            ) : undefined}
          />
        </div>
      ) : (
        <motion.div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4"
          variants={gridContainer(items.length)}
          initial="hidden"
          animate="visible"
        >
          {items.map((c) => {
            const isSel = selected.has(c.id)
            return (
              <motion.button
                key={c.id}
                variants={stagger.item}
                onClick={() => (selectMode ? toggleSel(c.id) : onOpen({ id: c.id, title: c.title }))}
                className="group solid-card text-left overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-1 active:scale-[0.98]"
                style={{
                  borderColor: isSel ? 'var(--accent)' : undefined,
                  outline: isSel ? '2px solid var(--accent)' : 'none',
                }}
                aria-pressed={selectMode ? isSel : undefined}
                aria-label={selectMode ? `${isSel ? 'Deselect' : 'Select'} ${c.title}` : `Open ${c.title}`}
              >
                <div className="relative aspect-[4/3] overflow-hidden" style={{ background: 'var(--bg-muted)' }}>
                  {c.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cdnImg(c.image, 280)} width={280} height={210} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  ) : (
                    <div
                      className="absolute inset-0 flex items-center justify-center"
                      style={{ color: 'var(--text-tertiary)', background: 'radial-gradient(circle at 50% 38%, var(--accent-warm-tint), transparent 72%)' }}
                    >
                      <GridIcon size={28} />
                    </div>
                  )}
                  <span className="absolute top-2.5 left-2.5">
                    <Badge>{c.isSmart ? 'Smart' : 'Manual'}</Badge>
                  </span>
                  {selectMode && (
                    <span
                      className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full border-2 flex items-center justify-center"
                      style={{
                        borderColor: isSel ? 'var(--accent)' : 'rgba(255,255,255,0.9)',
                        background: isSel ? 'var(--accent)' : 'rgba(0,0,0,0.25)',
                      }}
                      aria-hidden="true"
                    >
                      {isSel && (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--primary-foreground)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                      )}
                    </span>
                  )}
                </div>
                <div className="p-3 flex items-center justify-between gap-2" style={{ borderTop: '1px solid var(--border-soft)' }}>
                  <div className="min-w-0">
                    <p className="font-semibold truncate text-sm" style={{ color: 'var(--text-primary)' }}>{c.title}</p>
                    <p className="text-[11px] tabular-nums mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{c.productsCount} products</p>
                  </div>
                  <span className="shrink-0 opacity-0 -translate-x-1 transition-[transform,opacity] duration-200 group-hover:opacity-100 group-hover:translate-x-0" style={{ color: 'var(--text-secondary)' }}>
                    <ArrowRightIcon />
                  </span>
                </div>
              </motion.button>
            )
          })}
        </motion.div>
      )}

      {/* Sticky bulk-action bar */}
      <AnimatePresence>
        {selectMode && (
          <>
            <div className="h-16" />
            <motion.div
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ y: 80, opacity: 0, transition: { duration: 0.15 } }}
              className="fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur"
              style={{ background: 'color-mix(in srgb, var(--bg-base) 88%, transparent)', borderColor: 'var(--border)' }}
            >
              <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
                <span className="text-sm font-medium tabular-nums" style={{ color: 'var(--text2)' }}>{selected.size} selected</span>
                <Button variant="secondary" size="sm" className="ml-auto" onClick={exitSelect}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => { if (selected.size && onBulkEdit) { onBulkEdit([...selected]); exitSelect() } }}
                  disabled={selected.size === 0}
                >
                  Edit {selected.size || ''} selected
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
