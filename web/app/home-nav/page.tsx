'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  RotateCcw, Plus, Trash2, Search, UploadCloud, Undo2, GripVertical, ChevronUp, ChevronDown,
  Eye, EyeOff, AlertTriangle, Pencil, CornerUpRight, Link2Off, FileText, Link2, PackageOpen,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Spinner } from '@/components/ui/Spinner'
import { Modal } from '@/components/ui/Modal'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { ResourceLinkPicker } from '@/components/home-nav/ResourceLinkPicker'
import { convertToWebP } from '@/lib/image-webp'
import { shopImageUrl, type NavKind, type NavRow } from '@/lib/nav-entries'
import { canDrop, filterRows } from '@/lib/nav-stage'
import { parseNavUrl, accordionLinks, linksToHtml, type AccordionLink } from '@/lib/nav-link'
import type { NavPush } from '@/lib/nav-history'
import { useNavStage } from '@/components/home-nav/useNavStage'
import { NavRowEditor } from '@/components/home-nav/NavRowEditor'
import { NavPreview } from '@/components/home-nav/NavPreview'
import { NavHistory } from '@/components/home-nav/NavHistory'
import { NavRankDialog, SortButton, HiddenByStock, KeepMarker } from '@/components/home-nav/NavRank'
import type { HiddenEntry, KeepEntry } from '@/lib/nav-rank'

const KINDS: { kind: NavKind; label: string; hint: string }[] = [
  { kind: 'category_parent', label: 'Parent accordion', hint: 'A top-level group like SHOP WOMEN.' },
  { kind: 'category_sub', label: 'Sub accordion', hint: 'A dropdown inside a parent, like All Tops.' },
  { kind: 'category_item', label: 'Item', hint: 'A row inside a sub accordion, with an image, a link and a badge.' },
  { kind: 'category_direct_link', label: 'Link with image', hint: 'A row directly under a parent (not inside a dropdown) that carries a thumbnail.' },
  { kind: 'secondary_link', label: 'Link without image', hint: 'A top-level row like PURE LINEN.' },
  { kind: 'text_accordion', label: 'Text accordion', hint: 'A top-level accordion of HTML links.' },
]
const KIND_LABEL = (k: NavKind) => KINDS.find(x => x.kind === k)?.label ?? k
/** Kinds that sit inside something, so the add form has to ask where. */
const NEEDS_PARENT: NavKind[] = ['category_sub', 'category_item', 'category_direct_link']

export default function HomeNavPage() {
  const toast = useToast()
  const [live, setLive] = useState<NavRow[]>([])
  const [theme, setTheme] = useState('')
  const [owner, setOwner] = useState('')
  const [history, setHistory] = useState<NavPush[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [moveTarget, setMoveTarget] = useState<NavRow | null>(null)
  /** The accordion whose own + button was pressed — the add dialog opens scoped to it. */
  const [addInto, setAddInto] = useState<NavRow | null>(null)
  const [deadLinks, setDeadLinks] = useState<string[]>([])
  /** Collections the storefront renders as empty, so the theme skips the row entirely. */
  const [emptyLinks, setEmptyLinks] = useState<string[]>([])
  /** "Sort by best sellers + stock": its dialog, the rows it hid, the rows it must never hide. */
  const [showRank, setShowRank] = useState(false)
  const [rankHidden, setRankHidden] = useState<HiddenEntry[]>([])
  const [rankKeep, setRankKeep] = useState<KeepEntry[]>([])

  const stage = useNavStage(live, owner, theme)
  const rows = stage.rows
  const shown = useMemo(() => filterRows(rows, query), [rows, query])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/shopify/home-nav', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Could not read the drawer menu')
      setLive(json.rows as NavRow[])
      setTheme(json.theme ?? '')
      setHistory((json.history ?? []) as NavPush[])
      setOwner(json.owner ?? 'me')
      setRankHidden((json.rankHidden ?? []) as HiddenEntry[])
      setRankKeep((json.rankKeep ?? []) as KeepEntry[])
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the drawer menu', { tone: 'error' })
    } finally { setLoading(false) }
  }, [toast])

  useEffect(() => { void load() }, [load])

  // Which links no longer resolve. Collections and pages are checked separately, and
  // anything the editor cannot verify (an app url, a product) is left alone.
  useEffect(() => {
    if (!live.length) return
    const targets = live.map(r => parseNavUrl(r.url))
    const collections = targets.filter(t => t.kind === 'collection').map(t => t.handle)
    const pages = targets.filter(t => t.kind === 'page').map(t => t.handle)
    if (!collections.length && !pages.length) return
    fetch('/api/shopify/home-nav', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'check-links', collections, pages }),
    }).then(r => r.json()).then(d => {
      setDeadLinks(d.missing ?? [])
      setEmptyLinks(d.empty ?? [])
    }).catch(() => {})
  }, [live])

  const uploadImage = async (file: File): Promise<string | null> => {
    try {
      const { blob, filename } = await convertToWebP(file)
      const base64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(new Error('Could not read that file'))
        r.readAsDataURL(blob)
      })
      const res = await fetch('/api/shopify/home-nav', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'image', filename, mimeType: 'image/webp', base64, alt: '' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Upload failed')
      return json.imageRef as string
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Upload failed', { tone: 'error' })
      return null
    }
  }

  const push = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/shopify/home-nav', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'push', stage: stage.stage }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Push failed')
      stage.discard()
      setLive(json.rows as NavRow[])
      setHistory((json.history ?? []) as NavPush[])
      toast.show('Drawer updated on the theme', { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Push failed', { tone: 'error' })
    } finally { setBusy(false) }
  }

  /** A rank write came back with the fresh menu. */
  const rankApplied = (json: { rows: unknown; history?: unknown; rankHidden?: HiddenEntry[]; rankKeep?: KeepEntry[] }) => {
    setLive(json.rows as NavRow[])
    if (json.history) setHistory(json.history as NavPush[])
    if (json.rankHidden) setRankHidden(json.rankHidden)
    if (json.rankKeep) setRankKeep(json.rankKeep)
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-3 py-4 sm:px-6 sm:py-5 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm" style={{ color: 'var(--text-mid)' }}>
          The drawer menu behind the storefront hamburger{theme ? `, on ${theme}` : ''}. Add, edit, reorder and
          remove any row — <b>everything stages here</b> and one <b>Push</b> writes the lot, so a delete is
          undoable until you push it.
        </p>
        <div className="flex flex-wrap gap-2">
          <SortButton onClick={() => setShowRank(true)} disabled={loading || busy || !live.length} />
          <Button variant="secondary" size="sm" className="text-xs" onClick={() => setShowPreview(p => !p)}>
            {showPreview ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
            {showPreview ? 'Hide preview' : 'Preview'}
          </Button>
          <Button variant="secondary" size="sm" className="text-xs" onClick={() => void load()} disabled={loading || busy}>
            {loading ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Reload
          </Button>
          <Button size="sm" className="text-xs" onClick={() => setShowAdd(true)} disabled={busy}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add
          </Button>
        </div>
      </div>

      {stage.stale.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
          style={{ borderColor: 'color-mix(in srgb, var(--error-mid) 40%, transparent)', background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          <span>{stage.stale.length} staged change(s) point at rows that are no longer in the menu. Reload and redo those, or Discard.</span>
        </div>
      )}

      {stage.dirty && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
          style={{ borderColor: 'color-mix(in srgb, var(--warning-mid) 45%, transparent)', background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
          <span className="text-xs font-semibold">
            {stage.pending} staged change{stage.pending === 1 ? '' : 's'} on this device. The storefront still shows the old menu.
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="text-xs" onClick={stage.discard} disabled={busy}>
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Discard
            </Button>
            <Button size="sm" className="text-xs" onClick={() => void push()} loading={busy} disabled={busy}>
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" /> Push to theme
            </Button>
          </div>
        </div>
      )}

      {showPreview && <NavPreview rows={rows} emptyCollections={emptyLinks} />}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
        <Input value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${rows.length} rows by label, url or badge…`} className="w-full pl-9 text-sm" />
      </div>

      {loading && !live.length && <div className="py-10 text-center"><Spinner /></div>}
      {!loading && !rows.length && <EmptyState title="No drawer menu found" hint="mobile-app-nav has no blocks." />}

      {rows.length > 0 && (
        <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
          <ul className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
            {shown.map(r => {
              const img = shopImageUrl(r.imageRef)
              const removed = stage.isRemoved(r.id)
              const dragging = dragId === r.id
              const droppable = dragId !== null && canDrop(rows, dragId, r.id)
              const target = parseNavUrl(r.url)
              const dead = (target.kind === 'collection' || target.kind === 'page') && deadLinks.includes(target.handle)
              const links = r.kind === 'text_accordion' ? accordionLinks(r.content) : []
              // Every way a row can exist in the file and never reach a shopper. The theme
              // applies the empty-collection skip to items AND to in-parent image links.
              const skippable = r.kind === 'category_item' || r.kind === 'category_direct_link'
              const emptyCollection = skippable && target.kind === 'collection' && emptyLinks.includes(target.handle)
              // A dropdown whose every child is skipped still renders, as an empty dropdown.
              const emptyGroup = r.kind === 'category_sub' && (() => {
                const at = rows.findIndex(x => x.id === r.id)
                const kids = rows.slice(at + 1, at + r.span)
                if (!kids.length) return true
                return kids.every(k => {
                  const t = parseNavUrl(k.url)
                  return k.disabled || (t.kind === 'collection' && emptyLinks.includes(t.handle))
                })
              })()
              const hidden = r.disabled || emptyCollection
              const reason = r.disabled ? 'Turned off in the theme, so shoppers never see it.'
                : emptyCollection ? `The drawer skips this row: the collection "${target.handle}" has no products visible on the storefront.`
                : emptyGroup ? 'Every row inside this dropdown is hidden or empty, so it opens onto nothing.'
                : ''
              return (
                <li key={r.id}>
                  <div
                    onDragOver={e => { if (droppable) { e.preventDefault(); setDropOn(r.id) } }}
                    onDragLeave={() => setDropOn(c => (c === r.id ? null : c))}
                    onDrop={e => { if (droppable && dragId) { e.preventDefault(); stage.move(dragId, r.id) } setDragId(null); setDropOn(null) }}
                    className="flex items-center gap-2 px-4 py-2 sm:px-5"
                    style={{
                      paddingLeft: `calc(1rem + ${r.depth * 1.25}rem)`,
                      opacity: dragging ? 0.4 : removed ? 0.45 : 1,
                      boxShadow: dropOn === r.id && droppable ? 'inset 0 2px 0 0 var(--brand-primary)' : undefined,
                      background: stage.isAdded(r.id) ? 'var(--success-bg)' : stage.isEdited(r.id) ? 'var(--warning-bg)' : undefined,
                    }}
                  >
                    <span draggable={!removed} onDragStart={() => setDragId(r.id)} onDragEnd={() => { setDragId(null); setDropOn(null) }}
                      title={r.span > 1 ? `Drag to reorder — carries ${r.span - 1} nested row(s)` : 'Drag to reorder'}
                      aria-label={`Reorder ${r.title}`}
                      className="flex-shrink-0 cursor-grab p-1 active:cursor-grabbing" style={{ color: 'var(--text-mid)' }}>
                      <GripVertical className="h-4 w-4" aria-hidden="true" />
                    </span>

                    <span className="flex flex-shrink-0 flex-col">
                      <button type="button" aria-label={`Move ${r.title} up`} title="Move up" disabled={removed}
                        onClick={() => stage.bump(r.id, 'up')} className="p-0.5 disabled:opacity-25" style={{ color: 'var(--text-mid)' }}>
                        <ChevronUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button type="button" aria-label={`Move ${r.title} down`} title="Move down" disabled={removed}
                        onClick={() => stage.bump(r.id, 'down')} className="p-0.5 disabled:opacity-25" style={{ color: 'var(--text-mid)' }}>
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>

                    {img
                      ? <img src={img} alt="" className="h-7 w-7 flex-shrink-0 rounded object-cover" style={{ opacity: hidden ? 0.5 : 1 }} />
                      : <span className="h-7 w-7 flex-shrink-0 rounded border border-dashed" style={{ borderColor: 'var(--border-mid)' }} aria-hidden="true" />}

                    <button type="button" onClick={() => setEditing(editing === r.id ? null : r.id)} disabled={removed}
                      className={`min-w-0 flex-1 truncate text-left text-sm ${r.depth === 0 ? 'font-bold uppercase tracking-wide' : r.depth === 1 ? 'font-semibold' : ''}`}
                      style={{ textDecoration: removed ? 'line-through' : undefined, color: hidden ? 'var(--text-tertiary)' : undefined }}>
                      {r.title || <em style={{ color: 'var(--text-mid)' }}>untitled</em>}
                    </button>

                    {dead && (
                      <span className="inline-flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
                        title={`The ${target.kind} "${target.handle}" no longer exists in Shopify`}>
                        <Link2Off className="h-3 w-3" aria-hidden="true" /> dead {target.kind}
                      </span>
                    )}
                    {r.kind === 'text_accordion' && (
                      <span className="inline-flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--bg-muted)', color: 'var(--text-mid)' }}>
                        <FileText className="h-3 w-3" aria-hidden="true" /> {links.length} link{links.length === 1 ? '' : 's'}
                      </span>
                    )}
                    {r.disabled && (
                      <span className="inline-flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--bg-muted)', color: 'var(--text-mid)' }} title="Turned off in the theme — not shown to shoppers">
                        <EyeOff className="h-3 w-3" aria-hidden="true" /> hidden
                      </span>
                    )}
                    {emptyGroup && !r.disabled && (
                      <span className="inline-flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }} title={reason}>
                        <PackageOpen className="h-3 w-3" aria-hidden="true" /> opens onto nothing
                      </span>
                    )}
                    {emptyCollection && (
                      <span className="inline-flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}
                        title={reason}>
                        <PackageOpen className="h-3 w-3" aria-hidden="true" /> not shown · empty
                      </span>
                    )}
                    {(() => {
                      const kept = rankKeep.find(k => k.blockId === r.id)
                      return kept ? <KeepMarker entry={kept} onRemoved={setRankKeep} /> : null
                    })()}
                    {/* The drawer paints each badge from the block's own colours, so the editor does too. */}
                    {r.badge && (
                      <span className="flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                        style={{ background: r.badgeBg || '#06c167', color: r.badgeFg || '#ffffff' }}>{r.badge}</span>
                    )}
                    <span className="hidden flex-shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] sm:inline" style={{ background: 'var(--bg-muted)', color: 'var(--text-mid)' }}>
                      {KIND_LABEL(r.kind)}
                    </span>
                    {r.span > 1 && <span className="flex-shrink-0 font-mono text-[10px]" style={{ color: 'var(--text-mid)' }}>+{r.span - 1}</span>}

                    {(r.kind === 'category_parent' || r.kind === 'category_sub' || r.kind === 'text_accordion') && !removed && (
                      <button type="button" title={`Add inside ${r.title}`} aria-label={`Add inside ${r.title}`}
                        onClick={() => {
                          if (r.kind === 'text_accordion') {
                            stage.edit(r.id, { content: linksToHtml([...accordionLinks(r.content), { label: 'New link', href: '/pages/' }]) })
                            setEditing(r.id)
                          } else setAddInto(r)
                        }}
                        className="rounded p-1" style={{ color: 'var(--text-link)' }}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {r.depth > 0 && !removed && (
                      <button type="button" title="Move into another group" aria-label={`Move ${r.title} into another group`}
                        onClick={() => setMoveTarget(r)} className="rounded p-1" style={{ color: 'var(--text-mid)' }}>
                        <CornerUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {!removed && (
                      <button type="button" title={r.disabled ? 'Show on the storefront' : 'Hide from the storefront'}
                        aria-label={r.disabled ? `Show ${r.title}` : `Hide ${r.title}`}
                        onClick={() => stage.edit(r.id, { disabled: !r.disabled })}
                        className="rounded p-1" style={{ color: r.disabled ? 'var(--text-link)' : 'var(--text-mid)' }}>
                        {r.disabled ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
                      </button>
                    )}
                    {!removed && (
                      <button type="button" title="Edit" aria-label={`Edit ${r.title}`}
                        onClick={() => setEditing(editing === r.id ? null : r.id)} className="rounded p-1" style={{ color: 'var(--text-mid)' }}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {removed
                      ? <Button size="sm" variant="ghost" className="text-xs" onClick={() => stage.restore(r.id)}>
                          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Undo
                        </Button>
                      : <button type="button" title="Remove" aria-label={`Remove ${r.title}`} onClick={() => stage.remove(r.id)}
                          className="rounded p-1" style={{ color: 'var(--error-text)' }}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>}
                  </div>

                  {reason && !removed && (
                    <p className="flex items-start gap-1.5 px-4 pb-1.5 text-[11px] sm:px-5"
                      style={{ paddingLeft: `calc(1rem + ${r.depth * 1.25}rem + 3.25rem)`, color: 'var(--text-tertiary)' }}>
                      <AlertTriangle className="mt-0.5 h-3 w-3 flex-shrink-0" aria-hidden="true" /> {reason}
                    </p>
                  )}

                  {/* A text accordion's links are not theme blocks, but they are rows to a
                      reader, so the tree draws them as rows and edits them as rows. */}
                  {r.kind === 'text_accordion' && !removed && links.map((l, i) => (
                    <AccordionLinkRow
                      key={`${r.id}-${i}`}
                      link={l}
                      first={i === 0}
                      last={i === links.length - 1}
                      onChange={next => stage.edit(r.id, { content: linksToHtml(links.map((x, j) => (j === i ? next : x))) })}
                      onRemove={() => stage.edit(r.id, { content: linksToHtml(links.filter((_, j) => j !== i)) })}
                      onMove={dir => {
                        const to = dir === 'up' ? i - 1 : i + 1
                        if (to < 0 || to >= links.length) return
                        const next = [...links]
                        ;[next[i], next[to]] = [next[to], next[i]]
                        stage.edit(r.id, { content: linksToHtml(next) })
                      }}
                    />
                  ))}

                  {editing === r.id && !removed && (
                    <NavRowEditor
                      row={r} busy={busy}
                      onPatch={patch => stage.edit(r.id, patch)}
                      onUploadImage={uploadImage}
                      onRemove={() => { stage.remove(r.id); setEditing(null) }}
                      onClose={() => setEditing(null)}
                    />
                  )}
                </li>
              )
            })}
            {dragId && (
              <li onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); stage.move(dragId, null); setDragId(null); setDropOn(null) }}
                className="px-4 py-3 text-center text-xs sm:px-5" style={{ background: 'var(--bg-page-alt)', color: 'var(--text-mid)' }}>
                Drop here to move to the end
              </li>
            )}
          </ul>
          {query && shown.length === 0 && (
            <p className="px-4 py-6 text-center text-sm" style={{ color: 'var(--text-mid)' }}>Nothing matches “{query}”.</p>
          )}
        </div>
      )}

      <HiddenByStock entries={rankHidden} blocked={stage.dirty} onChanged={rankApplied} />

      <NavHistory history={history} />

      <NavRankDialog open={showRank} onClose={() => setShowRank(false)} blocked={stage.dirty} onApplied={rankApplied} />

      <AddDialog
        open={showAdd || !!addInto}
        rows={rows}
        into={addInto}
        onClose={() => { setShowAdd(false); setAddInto(null) }}
        onUploadImage={uploadImage}
        onAdd={a => {
          stage.add(a)
          setShowAdd(false); setAddInto(null)
          toast.show(`${KIND_LABEL(a.kind)} staged`, { tone: 'success' })
        }}
      />

      <Modal open={!!moveTarget} onClose={() => setMoveTarget(null)} title={`Move “${moveTarget?.title ?? ''}” into…`}>
        <p className="mb-3 text-xs" style={{ color: 'var(--text-mid)' }}>
          Dragging only reorders within a group, so re-parenting is a deliberate choice. Everything nested under this row moves with it.
        </p>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {rows
            .filter(r => (moveTarget?.depth === 2 ? r.kind === 'category_sub' : r.kind === 'category_parent'))
            .filter(r => r.id !== moveTarget?.id)
            .map(r => (
              <button key={r.id} type="button"
                onClick={() => {
                  if (moveTarget && stage.moveInto(moveTarget.id, r.id)) toast.show(`Moved into ${r.title}`, { tone: 'success' })
                  else toast.show('That move is not possible', { tone: 'error' })
                  setMoveTarget(null)
                }}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--brand-tint)]">
                {r.title || 'untitled'}
              </button>
            ))}
        </div>
      </Modal>
    </div>
  )
}

/**
 * One link inside a text accordion, drawn and edited like any other row. The links live in a
 * blob of HTML in the theme, which nobody outside engineering should have to read or type.
 */
function AccordionLinkRow({ link, first, last, onChange, onRemove, onMove }: {
  link: AccordionLink
  first: boolean
  last: boolean
  onChange: (next: AccordionLink) => void
  onRemove: () => void
  onMove: (dir: 'up' | 'down') => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="flex items-center gap-2 border-t px-4 py-1.5 sm:px-5"
        style={{ borderColor: 'var(--border-soft)', paddingLeft: 'calc(1rem + 1.25rem)', background: 'var(--bg-page-alt)' }}>
        <span className="flex flex-shrink-0 flex-col">
          <button type="button" aria-label={`Move ${link.label} up`} title="Move up" disabled={first}
            onClick={() => onMove('up')} className="p-0.5 disabled:opacity-25" style={{ color: 'var(--text-mid)' }}>
            <ChevronUp className="h-3 w-3" aria-hidden="true" />
          </button>
          <button type="button" aria-label={`Move ${link.label} down`} title="Move down" disabled={last}
            onClick={() => onMove('down')} className="p-0.5 disabled:opacity-25" style={{ color: 'var(--text-mid)' }}>
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>

        <Link2 className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />

        <button type="button" onClick={() => setOpen(o => !o)} className="min-w-0 flex-1 truncate text-left text-[13px]"
          style={{ color: 'var(--text-primary)' }}>
          {link.label || <em style={{ color: 'var(--text-mid)' }}>untitled link</em>}
        </button>

        <span className="hidden max-w-[16rem] flex-shrink-0 truncate font-mono text-[11px] sm:inline" style={{ color: 'var(--text-tertiary)' }}>
          {link.href}
        </span>

        <button type="button" title="Edit" aria-label={`Edit ${link.label}`} onClick={() => setOpen(o => !o)}
          className="rounded p-1" style={{ color: 'var(--text-mid)' }}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button type="button" title="Remove" aria-label={`Remove ${link.label}`} onClick={onRemove}
          className="rounded p-1" style={{ color: 'var(--error-text)' }}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {open && (
        <div className="grid gap-2 border-t px-4 py-3 sm:grid-cols-2 sm:px-5"
          style={{ borderColor: 'var(--border-soft)', paddingLeft: 'calc(1rem + 2.5rem)', background: 'var(--bg-page-alt)' }}>
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Text shown</span>
            <Input value={link.label} onChange={e => onChange({ ...link, label: e.target.value })} className="w-full text-sm" placeholder="About Us" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Goes to</span>
            <ResourceLinkPicker value={link.href} format="path" onChange={href => onChange({ ...link, href })} />
          </label>
        </div>
      )}
    </>
  )
}

/** Adds one staged row. Its wording follows the kind, so "inside" never asks for the wrong thing. */
function AddDialog({ open, rows, into, onClose, onAdd, onUploadImage }: {
  open: boolean
  rows: NavRow[]
  /** Opened from an accordion's own + button: the container is fixed and the kind defaults to it. */
  into: NavRow | null
  onClose: () => void
  onAdd: (a: { kind: NavKind; title: string; url?: string; badge?: string; imageRef?: string; content?: string; parentId?: string }) => void
  onUploadImage: (file: File) => Promise<string | null>
}) {
  const [kind, setKind] = useState<NavKind>('category_item')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [badge, setBadge] = useState('')
  const [parentId, setParentId] = useState('')
  const [imageRef, setImageRef] = useState('')
  const [uploading, setUploading] = useState(false)

  // Opening from a parent offers what a parent holds; from a sub, only items.
  useEffect(() => {
    if (!into) return
    setKind(into.kind === 'category_sub' ? 'category_item' : 'category_sub')
    setParentId(into.id)
  }, [into])

  // The theme has one image-carrying row per level: an Item inside a sub accordion, a Link with
  // image directly under a parent. Offering the wrong one for where you are only produced a
  // container list that looked broken, so the Type list follows the container.
  const kindsHere = into?.kind === 'category_sub'
    ? KINDS.filter(k => k.kind === 'category_item')
    : into?.kind === 'category_parent'
      ? KINDS.filter(k => k.kind === 'category_sub' || k.kind === 'category_direct_link')
      : KINDS

  const needsParent = NEEDS_PARENT.includes(kind)
  // An item lives in a sub accordion; a sub or an in-parent link lives in a parent.
  const containerKind: NavKind = kind === 'category_item' ? 'category_sub' : 'category_parent'
  const containers = rows.filter(r => r.kind === containerKind)
  const containerLabel = containerKind === 'category_sub' ? 'Inside sub accordion' : 'Inside parent accordion'
  const valid = title.trim() && (!needsParent || parentId)

  const reset = () => { setTitle(''); setUrl(''); setBadge(''); setParentId(''); setImageRef('') }

  return (
    <Modal open={open} onClose={onClose} title="Add to the drawer">
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold">Type</span>
          <Select value={kind} onChange={e => { setKind(e.target.value as NavKind); if (!into) setParentId(''); setImageRef('') }} className="w-full text-sm">
            {kindsHere.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
          </Select>
          <span className="mt-1 block text-xs" style={{ color: 'var(--text-mid)' }}>{KINDS.find(k => k.kind === kind)?.hint}</span>
          {kind === 'category_direct_link' && !into && (
            <span className="mt-1 block text-xs" style={{ color: 'var(--warning-text)' }}>
              A link with image sits directly under a parent such as SHOP WOMEN. To put an image row inside a
              dropdown like All Bottoms, add an <b>Item</b> instead — items carry an image too.
            </span>
          )}
          {into?.kind === 'category_sub' && (
            <span className="mt-1 block text-xs" style={{ color: 'var(--text-mid)' }}>
              Rows inside a dropdown are items. An item has an image, a link and a badge — the same as a link with image.
            </span>
          )}
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold">Label</span>
          <Input value={title} onChange={e => setTitle(e.target.value)} className="w-full text-sm" placeholder="e.g. PURE LINEN" />
        </label>

        {needsParent && into && parentId === into.id ? (
          <p className="rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>
            Adding inside <b>{into.title || 'untitled'}</b>.
          </p>
        ) : needsParent && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold">{containerLabel}</span>
            <Select value={parentId} onChange={e => setParentId(e.target.value)} className="w-full text-sm">
              <option value="">— pick one —</option>
              {containers.map(c => <option key={c.id} value={c.id}>{c.title || 'untitled'}</option>)}
            </Select>
            {containers.length === 0 && (
              <span className="mt-1 block text-xs" style={{ color: 'var(--error-text)' }}>
                There is no {containerKind === 'category_sub' ? 'sub accordion' : 'parent accordion'} to put this in yet — add one first.
              </span>
            )}
          </label>
        )}

        {kind !== 'category_parent' && kind !== 'text_accordion' && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Link</span>
            <ResourceLinkPicker value={url} onChange={setUrl} />
          </label>
        )}

        {kind === 'text_accordion' && (
          <p className="rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--bg-surface)', color: 'var(--text-mid)' }}>
            Add the accordion first, then add its links from the row — each one is a label and a
            destination, no HTML to write.
          </p>
        )}

        {kind !== 'category_parent' && kind !== 'text_accordion' && kind !== 'secondary_link' && (
          <>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Badge (optional)</span>
              <Input value={badge} onChange={e => setBadge(e.target.value)} className="w-full text-sm" placeholder="NEW LAUNCH ALERT" />
            </label>
            <div>
              <span className="mb-1 block text-xs font-semibold">Image</span>
              {/* Show the uploaded image itself — "Image ready" alone gave no way to check it was the right one. */}
              <div className="flex items-center gap-3">
                {imageRef && shopImageUrl(imageRef) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={shopImageUrl(imageRef)} alt="Uploaded image" width={48} height={64}
                    className="h-16 w-12 shrink-0 rounded-lg border object-cover" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-muted)' }} />
                )}
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--border-primary)' }}>
                  {uploading ? <Spinner size={14} /> : imageRef ? 'Replace image' : 'Choose file'}
                  <input type="file" accept="image/*" hidden onChange={async e => {
                    const f = e.target.files?.[0]; e.target.value = ''
                    if (!f) return
                    setUploading(true)
                    const ref = await onUploadImage(f)
                    if (ref) setImageRef(ref)
                    setUploading(false)
                  }} />
                </label>
                {imageRef && !uploading && (
                  <button type="button" onClick={() => setImageRef('')}
                    className="text-xs font-semibold hover:opacity-75" style={{ color: 'var(--error-text)' }}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" size="md" onClick={() => { reset(); onClose() }}>Cancel</Button>
          <Button size="md" disabled={!valid}
            onClick={() => {
              onAdd({
                kind, title: title.trim(),
                url: url.trim() || undefined,
                badge: badge.trim() || undefined,
                imageRef: imageRef || undefined,
                content: undefined,
                parentId: needsParent ? parentId : undefined,
              })
              reset()
            }}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add to drawer
          </Button>
        </div>
      </div>
    </Modal>
  )
}
