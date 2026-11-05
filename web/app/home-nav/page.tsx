'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  RotateCcw, Plus, Trash2, Search, UploadCloud, Undo2, GripVertical, ChevronUp, ChevronDown,
  Eye, EyeOff, AlertTriangle, Pencil, CornerUpRight, Link2Off, FileText, Link2, PackageOpen,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Glyph, PageHero } from '@/components/kit'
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
import './home-nav.css'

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
  // The phone preview is part of the page now (it was a toggle-on extra); the toggle still hides it.
  const [showPreview, setShowPreview] = useState(true)
  const [activeTab, setActiveTab] = useState('tree')
  /** The drawer's bottom badge text, so the phone preview matches the storefront. */
  const [trustText, setTrustText] = useState('')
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
      setTrustText(json.trustText ?? '')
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

  // Hero staging card: real drawer thumbnails, badged rows first (they are what shoppers notice).
  const heroThumbs = rows.filter(r => r.imageRef && shopImageUrl(r.imageRef))
    .sort((a, b) => Number(!!b.badge) - Number(!!a.badge)).slice(0, 5)

  const tabs = [
    { id: 'tree', label: 'Menu tree' },
    ...(showPreview ? [{ id: 'preview', label: 'Live preview' }] : []),
    { id: 'hidden', label: 'Hidden by stock', count: rankHidden.length || undefined },
    ...(history.length ? [{ id: 'history', label: 'Push history', count: history.length }] : []),
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHero
        glyph="menu"
        kicker="Catalog · Storefront drawer"
        title="Home Nav"
        count={loading && !live.length ? undefined : `${rows.length} rows`}
        text={<>The hamburger menu shoppers open on saadaa.in{theme ? ` (${theme})` : ''}. Add, edit, reorder and remove any row — <b>everything stages here</b> and the phone shows it exactly; one <b>Push</b> writes the lot, so a delete is undoable until you push it.</>}
        actions={<>
          <SortButton onClick={() => setShowRank(true)} disabled={loading || busy || !live.length} />
          <button type="button" className="k-btn" onClick={() => setShowPreview(p => !p)}>
            {showPreview ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            {showPreview ? 'Hide preview' : 'Preview'}
          </button>
          <button type="button" className="k-btn" onClick={() => void load()} disabled={loading || busy}>
            {loading ? <Spinner size={16} /> : <RotateCcw className="h-4 w-4" aria-hidden="true" />} Reload
          </button>
          <button type="button" className="k-btn k-btn--y" onClick={() => setShowAdd(true)} disabled={busy}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add
          </button>
        </>}
        art={
          <div className="hn-stage">
            <span className="k-cap">Staging</span>
            <div className="flex items-baseline gap-2.5">
              <span className="text-[34px] font-semibold leading-none tabular-nums">{stage.pending}</span>
              <span className="text-[13px] text-[var(--k-ink-3)]">change{stage.pending === 1 ? '' : 's'} waiting to push</span>
            </div>
            {heroThumbs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {heroThumbs.map(r => (
                  <span key={r.id} className="flex w-[52px] flex-col items-center gap-1.5" title={r.title}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${shopImageUrl(r.imageRef)}?width=120`} alt={r.title} width={44} height={58} className="hn-thumb k-rise" />
                    {r.badge
                      ? <span className="max-w-full truncate rounded-[3px] px-[4px] py-[2px] text-[9px] font-semibold leading-tight" style={{ background: r.badgeBg || '#06c167', color: r.badgeFg || '#fff' }}>{r.badge}</span>
                      : <span className="max-w-full truncate text-[10px] text-[var(--k-mute)]">{r.title}</span>}
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="k-btn" onClick={stage.discard} disabled={busy || !stage.dirty}>
                <Undo2 className="h-4 w-4" aria-hidden="true" /> Discard
              </button>
              <button type="button" className="k-btn k-btn--k" onClick={() => void push()} disabled={busy || !stage.dirty}>
                {busy ? <Spinner size={16} /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />} Push to theme
              </button>
            </div>
          </div>
        }
      />

      {stage.stale.length > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-[14px] border px-3.5 py-2.5 text-[13px]"
          style={{ borderColor: 'color-mix(in srgb, var(--error-mid) 40%, transparent)', background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>{stage.stale.length} staged change(s) point at rows that are no longer in the menu. Reload and redo those, or Discard.</span>
        </div>
      )}

      {/* Sticky: section jumps, and — once something is staged — Discard / Push stay in reach while scrolling the tree. */}
      <nav className="k-tabs items-center" aria-label="On this page">
        {tabs.map(t => (
          <a key={t.id} href={`#${t.id}`} className={activeTab === t.id ? 'k-tab on' : 'k-tab'} aria-current={activeTab === t.id ? 'location' : undefined}
            onClick={() => setActiveTab(t.id)}>
            {t.label}{t.count != null && <span className="opacity-60 tabular-nums">{t.count}</span>}
          </a>
        ))}
        {stage.dirty && (
          <span className="ml-auto flex flex-none items-center gap-1.5 pl-2">
            <span className="hidden whitespace-nowrap text-[12px] font-semibold text-[var(--k-brown)] sm:inline">{stage.pending} staged · storefront unchanged</span>
            <button type="button" className="k-btn !min-h-9 !px-3 !text-[12.5px]" onClick={stage.discard} disabled={busy}>Discard</button>
            <button type="button" className="k-btn k-btn--k !min-h-9 !px-3 !text-[12.5px]" onClick={() => void push()} disabled={busy}>
              {busy ? <Spinner size={14} /> : <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />} Push
            </button>
          </span>
        )}
      </nav>

      <div className="flex flex-wrap items-start gap-[18px]">
        <section id="tree" className="flex min-w-0 flex-[999_1_480px] scroll-mt-16 flex-col gap-3" aria-label="Menu tree">
          <label className="k-search">
            <Search className="h-4 w-4 flex-none" aria-hidden="true" />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${rows.length} rows by label, url or badge…`} aria-label="Search rows" />
          </label>

          {loading && !live.length && <div className="k-panel flex justify-center py-10"><Spinner /></div>}
          {!loading && !rows.length && <div className="k-panel"><EmptyState title="No drawer menu found" hint="mobile-app-nav has no blocks." /></div>}

          {rows.length > 0 && (
            <div className="k-panel overflow-hidden !p-0">
              <ul>
                {shown.map((r, idx) => {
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
                  const indent = `calc(12px + ${r.depth * 22}px)`
                  return (
                    <li key={r.id} className={idx ? 'border-t border-[var(--k-line-4)]' : ''}>
                      <div
                        onDragOver={e => { if (droppable) { e.preventDefault(); setDropOn(r.id) } }}
                        onDragLeave={() => setDropOn(c => (c === r.id ? null : c))}
                        onDrop={e => { if (droppable && dragId) { e.preventDefault(); stage.move(dragId, r.id) } setDragId(null); setDropOn(null) }}
                        className="nv-row"
                        style={{
                          paddingLeft: indent,
                          opacity: dragging ? 0.4 : removed ? 0.45 : 1,
                          boxShadow: dropOn === r.id && droppable ? 'inset 0 2px 0 0 var(--k-y)' : undefined,
                          background: stage.isAdded(r.id) ? 'var(--success-bg)' : stage.isEdited(r.id) ? 'var(--k-cream-3)' : r.depth === 0 ? 'var(--k-chip-bg)' : undefined,
                        }}
                      >
                        <span className="flex min-w-0 flex-[1_1_220px] items-center gap-2">
                          <span draggable={!removed} onDragStart={() => setDragId(r.id)} onDragEnd={() => { setDragId(null); setDropOn(null) }}
                            title={r.span > 1 ? `Drag to reorder — carries ${r.span - 1} nested row(s)` : 'Drag to reorder'}
                            aria-label={`Reorder ${r.title}`}
                            className="hidden flex-shrink-0 cursor-grab text-[var(--k-mute-2)] active:cursor-grabbing sm:inline-flex">
                            <GripVertical className="h-4 w-4" aria-hidden="true" />
                          </span>

                          <span className="flex flex-shrink-0 flex-col">
                            <button type="button" aria-label={`Move ${r.title} up`} title="Move up" disabled={removed}
                              onClick={() => stage.bump(r.id, 'up')} className="nv-step">
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button type="button" aria-label={`Move ${r.title} down`} title="Move down" disabled={removed}
                              onClick={() => stage.bump(r.id, 'down')} className="nv-step">
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </span>

                          {img
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={`${img}?width=80`} alt="" width={28} height={40} className="h-10 w-7 flex-shrink-0 rounded-md border border-[var(--k-line-2)] bg-white object-contain" style={{ opacity: hidden ? 0.5 : 1 }} />
                            : r.kind !== 'category_parent' && r.kind !== 'text_accordion' && r.kind !== 'secondary_link'
                              ? <span className="h-10 w-7 flex-shrink-0 rounded-md border border-dashed border-[var(--k-line)]" aria-hidden="true" />
                              : null}

                          <button type="button" onClick={() => setEditing(editing === r.id ? null : r.id)} disabled={removed}
                            className={`min-w-0 flex-1 text-left leading-snug [overflow-wrap:anywhere] ${r.depth === 0 ? 'text-[12.5px] font-semibold uppercase tracking-[.06em]' : r.depth === 1 ? 'text-[14px] font-semibold' : 'text-[14px] font-medium'}`}
                            style={{ textDecoration: removed ? 'line-through' : undefined, color: hidden ? 'var(--k-mute-2)' : 'var(--k-ink)' }}>
                            {r.title || <em className="text-[var(--k-mute)]">untitled</em>}
                          </button>
                        </span>

                        <span className="flex flex-wrap items-center gap-1.5">
                          {dead && (
                            <span className="nv-chip nv-chip--bad" title={`The ${target.kind} "${target.handle}" no longer exists in Shopify`}>
                              <Link2Off className="h-3 w-3" aria-hidden="true" /> dead {target.kind}
                            </span>
                          )}
                          {r.kind === 'text_accordion' && (
                            <span className="nv-chip"><FileText className="h-3 w-3" aria-hidden="true" /> {links.length} link{links.length === 1 ? '' : 's'}</span>
                          )}
                          {r.disabled && (
                            <span className="nv-chip" title="Turned off in the theme — not shown to shoppers"><EyeOff className="h-3 w-3" aria-hidden="true" /> hidden</span>
                          )}
                          {emptyGroup && !r.disabled && (
                            <span className="nv-chip nv-chip--warn" title={reason}><PackageOpen className="h-3 w-3" aria-hidden="true" /> opens onto nothing</span>
                          )}
                          {emptyCollection && (
                            <span className="nv-chip nv-chip--warn" title={reason}><PackageOpen className="h-3 w-3" aria-hidden="true" /> not shown · empty</span>
                          )}
                          {(() => {
                            const kept = rankKeep.find(k => k.blockId === r.id)
                            return kept ? <KeepMarker entry={kept} onRemoved={setRankKeep} /> : null
                          })()}
                          {/* The drawer paints each badge from the block's own colours, so the editor does too. */}
                          {r.badge && (
                            <span className="rounded-[3px] px-[4px] py-[2px] text-[9.5px] font-semibold uppercase leading-tight"
                              style={{ background: r.badgeBg || '#06c167', color: r.badgeFg || '#ffffff' }}>{r.badge}</span>
                          )}
                          <span className="hidden whitespace-nowrap text-[11.5px] text-[var(--k-mute-2)] md:inline">
                            {KIND_LABEL(r.kind)}{r.span > 1 && ` · +${r.span - 1}`}
                          </span>
                        </span>

                        <span className="ml-auto flex flex-none items-center gap-0.5">
                          {(r.kind === 'category_parent' || r.kind === 'category_sub' || r.kind === 'text_accordion') && !removed && (
                            <button type="button" title={`Add inside ${r.title}`} aria-label={`Add inside ${r.title}`}
                              onClick={() => {
                                if (r.kind === 'text_accordion') {
                                  stage.edit(r.id, { content: linksToHtml([...accordionLinks(r.content), { label: 'New link', href: '/pages/' }]) })
                                  setEditing(r.id)
                                } else setAddInto(r)
                              }}
                              className="nv-ic text-[var(--k-brown)]">
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                          {r.depth > 0 && !removed && (
                            <button type="button" title="Move into another group" aria-label={`Move ${r.title} into another group`}
                              onClick={() => setMoveTarget(r)} className="nv-ic">
                              <CornerUpRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                          {!removed && (
                            <button type="button" title={r.disabled ? 'Show on the storefront' : 'Hide from the storefront'}
                              aria-label={r.disabled ? `Show ${r.title}` : `Hide ${r.title}`}
                              onClick={() => stage.edit(r.id, { disabled: !r.disabled })}
                              className={r.disabled ? 'nv-ic text-[var(--k-brown)]' : 'nv-ic'}>
                              {r.disabled ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
                            </button>
                          )}
                          {!removed && (
                            <button type="button" title="Edit" aria-label={`Edit ${r.title}`}
                              onClick={() => setEditing(editing === r.id ? null : r.id)} className="nv-ic">
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                          {removed
                            ? <button type="button" className="k-btn !min-h-9 !px-3 !text-[12.5px]" onClick={() => stage.restore(r.id)}>
                                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Undo
                              </button>
                            : <button type="button" title="Remove" aria-label={`Remove ${r.title}`} onClick={() => stage.remove(r.id)}
                                className="nv-ic text-[var(--k-rust)]">
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>}
                        </span>
                      </div>

                      {reason && !removed && (
                        <p className="flex items-start gap-1.5 pb-2 pr-3 text-[11.5px] text-[var(--k-mute)]" style={{ paddingLeft: `calc(${indent} + 44px)` }}>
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
                    className="border-t border-[var(--k-line-4)] bg-[var(--k-cream-4)] px-4 py-3 text-center text-[12px] text-[var(--k-mute)]">
                    Drop here to move to the end
                  </li>
                )}
              </ul>
              {query && shown.length === 0 && (
                <p className="px-4 py-6 text-center text-[13px] text-[var(--k-mute)]">Nothing matches “{query}”.</p>
              )}
            </div>
          )}
        </section>

        {showPreview && (
          <aside id="preview" className="hn-aside" aria-label="Live preview">
            <span className="k-cap self-start">Live preview · exactly as on saadaa.in</span>
            <NavPreview rows={rows} emptyCollections={emptyLinks} trustText={trustText} />
          </aside>
        )}
      </div>

      <section id="hidden" className="scroll-mt-16">
        {rankHidden.length > 0
          ? <HiddenByStock entries={rankHidden} blocked={stage.dirty} onChanged={rankApplied} />
          : (
            <div className="k-panel flex flex-wrap items-center gap-3.5">
              <span className="k-chip"><Glyph kind="alert" size={22} /></span>
              <span className="flex min-w-0 flex-[1_1_240px] flex-col gap-[4px]">
                <span className="text-[14.5px] font-semibold">Hidden by stock</span>
                <span className="text-[13px] text-[var(--k-mute)]">Nothing is hidden right now. Sort by best sellers + stock hides links whose products are all at 0 stock and lists them here, with a way back.</span>
              </span>
            </div>
          )}
      </section>

      {history.length > 0 && <section id="history" className="scroll-mt-16"><NavHistory history={history} /></section>}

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
