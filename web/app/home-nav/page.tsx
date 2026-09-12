'use client'

import { useCallback, useEffect, useState } from 'react'
import { RotateCcw, Plus, Trash2, ImagePlus, Save, Tag as TagIcon, AlertTriangle, ChevronDown, ChevronRight, UploadCloud, GripVertical } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { convertToWebP } from '@/lib/image-webp'
import { shopImageUrl } from '@/lib/nav-entries'
import { NavStructure } from '@/components/home-nav/NavStructure'
import { useNavOrder } from '@/components/home-nav/useNavOrder'
import type { NavRow } from '@/lib/nav-entries'

interface NavItemRow {
  id: string
  title: string
  url: string
  badge: string
  hasImage: boolean
  imageRef: string
}

interface NavNode {
  id: string
  parent: string
  label: string
  path: string
  items: NavItemRow[]
}

/** Per-item unsaved edits; the tree from the server stays pristine. */
interface Edit {
  title?: string
  handle?: string
  badge?: string
  imageRef?: string
  imageUrl?: string
}

const inputClass =
  'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

const handleOf = (url: string) => url.replace(/^.*\/collections\//, '')

/** Staged edits survive a reload — Save keeps work here; only Push writes the theme. */
const STASH_KEY = 'home-nav-staged'
const loadStash = (): Record<string, Edit> => {
  try { return JSON.parse(localStorage.getItem(STASH_KEY) ?? '{}') } catch { return {} }
}
const saveStash = (edits: Record<string, Edit>) => {
  try { localStorage.setItem(STASH_KEY, JSON.stringify(edits)) } catch { /* private mode */ }
}

/** Same look as the storefront's little green NEW pill. */
function BadgePill({ text }: { text: string }) {
  if (!text) return null
  return (
    <span className="rounded bg-[#06c167] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
      {text}
    </span>
  )
}

export default function HomeNavPage() {
  const toast = useToast()
  const [tree, setTree] = useState<NavNode[] | null>(null)
  const [themeName, setThemeName] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, Edit>>(() => (typeof window === 'undefined' ? {} : loadStash()))
  const [confirmRemove, setConfirmRemove] = useState<{ id: string; title: string } | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [addForm, setAddForm] = useState<{ title: string; handle: string; badge: string; imageRef: string; imageUrl: string }>({ title: '', handle: '', badge: 'NEW', imageRef: '', imageUrl: '' })
  // Item rows drag into the same staged order the structure panel uses, so the
  // two views on this page can never show a different sequence.
  const [rows, setRows] = useState<NavRow[]>([])
  const [dragItem, setDragItem] = useState<string | null>(null)
  const [dropItem, setDropItem] = useState<string | null>(null)
  const [openParents, setOpenParents] = useState<Set<string>>(new Set())
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set())
  const [editingItem, setEditingItem] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/shopify/home-nav')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      const t = json.tree as NavNode[]
      setTree(t)
      setRows((json.rows ?? []) as NavRow[])
      setThemeName(json.theme ?? '')
      // First visit: open the first parent, like the storefront drawer does.
      setOpenParents(prev => (prev.size ? prev : new Set(t.slice(0, 1).map(n => n.parent))))
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the drawer menu', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }, [toast])
  const navOrder = useNavOrder(() => void load())

  useEffect(() => { void load() }, [load])
  useEffect(() => { if (rows.length) navOrder.adopt(rows) }, [rows])  // eslint-disable-line react-hooks/exhaustive-deps

  const post = async (body: object, busyKey: string): Promise<boolean> => {
    setBusy(busyKey)
    try {
      const res = await fetch('/api/shopify/home-nav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')
      if (json.tree) setTree(json.tree as NavNode[])
      toast.show(json.note ?? 'Saved', { tone: 'success' })
      return true
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
      return false
    } finally {
      setBusy(null)
    }
  }

  const uploadImage = async (file: File, alt: string, busyKey: string): Promise<{ imageRef: string; imageUrl: string } | null> => {
    setBusy(busyKey)
    try {
      const { blob, filename } = await convertToWebP(file)
      const base64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(new Error('Could not read that file'))
        r.readAsDataURL(blob)
      })
      const res = await fetch('/api/shopify/home-nav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'image', filename, mimeType: 'image/webp', base64, alt }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Upload failed')
      return { imageRef: json.imageRef as string, imageUrl: json.imageUrl as string }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Upload failed', { tone: 'error' })
      return null
    } finally {
      setBusy(null)
    }
  }

  const patchEdit = (id: string, patch: Edit) =>
    setEdits(e => { const n = { ...e, [id]: { ...e[id], ...patch } }; saveStash(n); return n })

  const payloadFor = (item: NavItemRow, e: Edit) => ({
    blockId: item.id,
    title: e.title ?? item.title,
    handle: e.handle ?? handleOf(item.url),
    badge: e.badge ?? item.badge,
    ...(e.imageRef ? { imageRef: e.imageRef } : {}),
  })

  const clearEdit = (ids: string[]) =>
    setEdits(ed => { const n = { ...ed }; ids.forEach(id => delete n[id]); saveStash(n); return n })

  /** Save = stage locally only. Survives reload; nothing reaches Shopify. */
  const stageItem = (item: NavItemRow) => {
    setEdits(ed => { saveStash(ed); return ed })
    setEditingItem(null)
    toast.show(`${(edits[item.id]?.title ?? item.title)} staged — use Push to write it to the theme`, { tone: 'info' })
  }

  const saveAll = () => {
    setEdits(ed => { saveStash(ed); return ed })
    toast.show(`${stagedItems.length} item(s) staged locally`, { tone: 'info' })
  }

  /** Push = write ONE item to the theme. */
  const pushItem = async (item: NavItemRow) => {
    const e = edits[item.id] ?? {}
    const ok = await post({ action: 'update', ...payloadFor(item, e) }, `push:${item.id}`)
    if (ok) {
      clearEdit([item.id])
      setEditingItem(null)
    }
  }

  /** Push All = every staged edit in one theme write. */
  const pushAll = async () => {
    const items = stagedItems.map(({ item, e }) => payloadFor(item, e))
    const ok = await post({ action: 'update-many', items }, 'push-all')
    if (ok) clearEdit(items.map(i => i.blockId))
  }

  const dirty = (item: NavItemRow) => {
    const e = edits[item.id]
    if (!e) return false
    return (e.title !== undefined && e.title !== item.title)
      || (e.handle !== undefined && e.handle !== handleOf(item.url))
      || (e.badge !== undefined && e.badge !== item.badge)
      || e.imageRef !== undefined
  }

  const toggle = (set: Set<string>, key: string) => {
    const n = new Set(set)
    if (n.has(key)) n.delete(key)
    else n.add(key)
    return n
  }

  // parent -> its groups, preserving order
  const parents: { parent: string; groups: NavNode[] }[] = []
  for (const n of tree ?? []) {
    const last = parents[parents.length - 1]
    if (last && last.parent === n.parent) last.groups.push(n)
    else parents.push({ parent: n.parent, groups: [n] })
  }

  const thumbFor = (item: NavItemRow, e: Edit) =>
    e.imageUrl || shopImageUrl(item.imageRef)

  const allItems = (tree ?? []).flatMap(n => n.items)
  const stagedItems = allItems.filter(dirty).map(item => ({ item, e: edits[item.id] ?? {} }))

  // Items are rendered in the staged order so a drag shows immediately here and
  // in the structure panel; both read the same navOrder.
  const orderIndex = new Map(navOrder.effective(rows).map((id, i) => [id, i]))
  const liveIndex = new Map(rows.map((r, i) => [r.id, i]))
  /** A row sitting somewhere other than where the theme has it. */
  const moved = (id: string) =>
    navOrder.dirty && orderIndex.get(id) !== liveIndex.get(id)
  const orderItems = (items: NavNode['items']) =>
    [...items].sort((a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0))

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-3 py-4 sm:px-6 sm:py-5 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-[var(--text-mid)]">
          The drawer menu behind the storefront hamburger, edited in place{themeName ? ` on ${themeName}` : ''}.
          Tap an item to edit — label, collection, badge (clear it to remove), image. <b>Save</b> stages the change
          locally (it survives a reload); nothing reaches the storefront until you <b>Push</b> it, one item or all at once.
        </p>
        <button type="button" onClick={() => void load()} disabled={loading || busy !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--brand-tint)]">
          {loading ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Reload
        </button>
      </div>

      {loading && tree === null && <div className="py-10 text-center"><Spinner /></div>}
      {tree !== null && tree.length === 0 && <EmptyState title="No drawer menu found" hint="mobile-app-nav has no groups." />}

      <NavStructure order={navOrder} onChanged={() => void load()} />

      {parents.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)]">
          {parents.map(({ parent, groups }) => {
            const pOpen = openParents.has(parent)
            const count = groups.reduce((a, g) => a + g.items.length, 0)
            return (
              <div key={parent} className="border-b border-[var(--border-soft)] last:border-b-0">
                {/* ── parent: SHOP WOMEN / SHOP MEN — the drawer's top accordions ── */}
                <button type="button" onClick={() => setOpenParents(s => toggle(s, parent))}
                  className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-[var(--bg-page-alt)] sm:px-5">
                  <span className="text-sm font-bold uppercase tracking-wider">{parent}</span>
                  <span className="flex items-center gap-2 text-xs text-[var(--text-mid)]">
                    {count} items
                    {pOpen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
                  </span>
                </button>

                {pOpen && groups.map(g => {
                  const gOpen = openGroups.has(g.id)
                  return (
                    <div key={g.id} className="border-t border-[var(--border-soft)]">
                      {/* ── sub-group: All Tops / All Bottoms ── */}
                      <div className="flex items-center justify-between bg-[var(--bg-page-alt)] px-4 py-2 pl-7 sm:px-5 sm:pl-9">
                        <button type="button" onClick={() => setOpenGroups(s => toggle(s, g.id))}
                          className="flex flex-1 items-center gap-2 text-left text-sm font-semibold">
                          {gOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
                          {g.label}
                          <span className="text-xs font-normal text-[var(--text-mid)]">{g.items.length}</span>
                        </button>
                        <button type="button" disabled={busy !== null}
                          onClick={() => {
                            setOpenGroups(s => new Set(s).add(g.id))
                            setAdding(adding === g.id ? null : g.id)
                            setAddForm({ title: '', handle: '', badge: 'NEW', imageRef: '', imageUrl: '' })
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[var(--text-mid)] hover:bg-[var(--bg-muted)]">
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add
                        </button>
                      </div>

                      {gOpen && adding === g.id && (
                        <div className="hscroll flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] bg-[var(--brand-tint)] px-4 py-3 pl-7 sm:pl-9">
                          <label className="relative grid h-10 w-10 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-dashed border-[var(--border-primary)] bg-[var(--bg-white)]">
                            {addForm.imageUrl
                              ? <img src={addForm.imageUrl} alt="" className="h-full w-full object-cover" />
                              : <ImagePlus className="h-4 w-4 text-[var(--text-mid)]" aria-hidden="true" />}
                            <input type="file" accept="image/*" className="sr-only" disabled={busy !== null}
                              onChange={async ev => {
                                const f = ev.target.files?.[0]
                                ev.target.value = ''
                                if (!f) return
                                const up = await uploadImage(f, addForm.title, `add-img:${g.id}`)
                                if (up) setAddForm(fm => ({ ...fm, ...up }))
                              }} />
                            {busy === `add-img:${g.id}` && <span className="absolute inset-0 grid place-items-center bg-[var(--bg-white)]/80"><Spinner /></span>}
                          </label>
                          <input className={`${inputClass} w-40 flex-1`} placeholder="Label" value={addForm.title}
                            onChange={ev => setAddForm(fm => ({ ...fm, title: ev.target.value }))} />
                          <CollectionPicker className="w-52 flex-1" value={addForm.handle} placeholder="Search collection…"
                            onChange={handle => setAddForm(fm => ({ ...fm, handle }))} />
                          <input className={`${inputClass} w-20`} placeholder="Badge" value={addForm.badge}
                            onChange={ev => setAddForm(fm => ({ ...fm, badge: ev.target.value }))} />
                          <Button size="sm" disabled={busy !== null || !addForm.title.trim() || !addForm.handle.trim()}
                            onClick={async () => {
                              const ok = await post({ action: 'add', target: g.id, ...addForm }, `add:${g.id}`)
                              if (ok) setAdding(null)
                            }}>
                            {busy === `add:${g.id}` ? <Spinner /> : <Plus className="h-4 w-4" aria-hidden="true" />} Add
                          </Button>
                        </div>
                      )}

                      {gOpen && orderItems(g.items).map(item => {
                        const e = edits[item.id] ?? {}
                        const thumb = thumbFor(item, e)
                        const isEditing = editingItem === item.id
                        return (
                          <div
                            key={item.id}
                            className="border-t border-[var(--border-soft)]"
                            onDragOver={e => { if (dragItem && dragItem !== item.id) { e.preventDefault(); setDropItem(item.id) } }}
                            onDragLeave={() => setDropItem(cur => (cur === item.id ? null : cur))}
                            onDrop={e => {
                              if (dragItem && dragItem !== item.id) { e.preventDefault(); navOrder.move(rows, dragItem, item.id) }
                              setDragItem(null); setDropItem(null)
                            }}
                            style={{
                              opacity: dragItem === item.id ? 0.4 : 1,
                              boxShadow: dropItem === item.id ? 'inset 0 2px 0 0 var(--brand-primary)' : undefined,
                            }}
                          >
                            <div className="flex items-center">
                            <span
                              draggable
                              onDragStart={() => setDragItem(item.id)}
                              onDragEnd={() => { setDragItem(null); setDropItem(null) }}
                              title="Drag to reorder inside this group"
                              aria-label={`Reorder ${item.title}`}
                              className="shrink-0 cursor-grab pl-4 text-[var(--text-mid)] active:cursor-grabbing sm:pl-5"
                            >
                              <GripVertical className="h-4 w-4" aria-hidden="true" />
                            </span>
                            {/* ── item row, styled like the drawer's own rows ── */}
                            <button type="button"
                              onClick={() => setEditingItem(isEditing ? null : item.id)}
                              className={`flex w-full items-center gap-3 px-4 py-2 pl-3 text-left hover:bg-[var(--bg-page-alt)] sm:px-5 sm:pl-3 ${isEditing ? 'bg-[var(--bg-page-alt)]' : ''}`}>
                              {thumb
                                ? <img src={thumb} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" loading="lazy" />
                                : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-[var(--bg-muted)]">
                                    <AlertTriangle className="h-4 w-4 text-[var(--warning-mid,#b45309)]" aria-hidden="true" />
                                  </span>}
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                  <span className="truncate text-sm">{e.title ?? item.title}</span>
                                  <BadgePill text={e.badge ?? item.badge} />
                                </span>
                                <span className="block truncate text-xs text-[var(--text-mid)]">/{e.handle ?? handleOf(item.url)}</span>
                              </span>
                              {dirty(item) && <span className="rounded-full bg-[var(--warning-bg,#fef6e7)] px-2 py-0.5 text-[10px] font-bold text-[var(--warning-mid,#b45309)]">STAGED</span>}
                              {moved(item.id) && <span className="rounded-full bg-[var(--warning-bg,#fef6e7)] px-2 py-0.5 text-[10px] font-bold text-[var(--warning-mid,#b45309)]">MOVED</span>}
                              {isEditing ? <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-mid)]" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mid)]" aria-hidden="true" />}
                            </button>
                            </div>

                            {isEditing && (
                              <div className="hscroll flex flex-wrap items-center gap-2 border-t border-dashed border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-4 py-3 pl-7 sm:pl-9">
                                <label className="relative grid h-10 w-10 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-[var(--border-soft)] bg-[var(--bg-white)]">
                                  {thumb
                                    ? <img src={thumb} alt="" className="h-full w-full object-cover" />
                                    : <ImagePlus className="h-4 w-4 text-[var(--text-mid)]" aria-hidden="true" />}
                                  <input type="file" accept="image/*" className="sr-only" disabled={busy !== null}
                                    onChange={async ev => {
                                      const f = ev.target.files?.[0]
                                      ev.target.value = ''
                                      if (!f) return
                                      const up = await uploadImage(f, e.title ?? item.title, `img:${item.id}`)
                                      if (up) patchEdit(item.id, up)
                                    }} />
                                  {busy === `img:${item.id}` && <span className="absolute inset-0 grid place-items-center bg-[var(--bg-white)]/80"><Spinner /></span>}
                                </label>
                                <input className={`${inputClass} w-40 flex-1`} value={e.title ?? item.title} placeholder="Label"
                                  onChange={ev => patchEdit(item.id, { title: ev.target.value })} />
                                <CollectionPicker className="w-52 flex-1" value={e.handle ?? handleOf(item.url)} placeholder="Search collection…"
                                  onChange={handle => patchEdit(item.id, { handle })} />
                                <input className={`${inputClass} w-20`} value={e.badge ?? item.badge} placeholder="Badge"
                                  onChange={ev => patchEdit(item.id, { badge: ev.target.value })} />
                                <Button size="sm" variant="secondary" disabled={busy !== null || !dirty(item)} onClick={() => stageItem(item)}>
                                  <Save className="h-4 w-4" aria-hidden="true" /> Save
                                </Button>
                                <Button size="sm" disabled={busy !== null || !dirty(item)} onClick={() => void pushItem(item)}>
                                  {busy === `push:${item.id}` ? <Spinner /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />} Push
                                </Button>
                                <button type="button" disabled={busy !== null}
                                  onClick={() => setConfirmRemove({ id: item.id, title: e.title ?? item.title })}
                                  className="rounded-lg p-2 text-[var(--text-mid)] hover:bg-[var(--bg-muted)]">
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                  <span className="sr-only">Remove {item.title}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                      {gOpen && g.items.length === 0 && adding !== g.id && (
                        <p className="border-t border-[var(--border-soft)] px-4 py-2 pl-7 text-sm text-[var(--text-tertiary)] sm:pl-9">empty</p>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}

      {(stagedItems.length > 0 || navOrder.dirty) && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-4 py-3 shadow-lg">
          <p className="text-sm font-semibold">
            {navOrder.dirty && (
              <span className="mr-3 inline-flex items-center gap-2">
                Order changed
                <button type="button" onClick={navOrder.discard}
                  className="text-xs font-normal text-[var(--text-mid)] underline">Discard order</button>
              </span>
            )}
            {stagedItems.length > 0 && <>{stagedItems.length} item(s) staged</>} — nothing is live until you push
            {stagedItems.length > 0 && (
              <button type="button" onClick={() => clearEdit(stagedItems.map(x => x.item.id))}
                className="ml-3 text-xs font-normal text-[var(--text-mid)] underline">Discard all</button>
            )}
          </p>
          <div className="flex gap-2">
            {navOrder.dirty && (
              <Button disabled={busy !== null || navOrder.submitting} onClick={() => void navOrder.submit()}>
                {navOrder.submitting ? <Spinner /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
                Submit order
              </Button>
            )}
            {stagedItems.length > 0 && (
              <>
                <Button variant="secondary" disabled={busy !== null} onClick={saveAll}>
                  <Save className="h-4 w-4" aria-hidden="true" /> Save All
                </Button>
                <Button disabled={busy !== null} onClick={() => void pushAll()}>
                  {busy === 'push-all' ? <Spinner /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
                  Push All ({stagedItems.length})
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      <Modal open={confirmRemove !== null} onClose={() => setConfirmRemove(null)} title="Remove from the drawer menu?">
        <p className="text-sm">
          <TagIcon className="mr-1 inline h-4 w-4" aria-hidden="true" />
          <b>{confirmRemove?.title}</b> disappears from the storefront menu immediately. The collection and its
          products are untouched.
        </p>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirmRemove(null)}>Cancel</Button>
          <Button onClick={async () => {
            if (!confirmRemove) return
            const target = confirmRemove
            setConfirmRemove(null)
            await post({ action: 'remove', blockId: target.id }, `remove:${target.id}`)
          }}>Remove</Button>
        </div>
      </Modal>
    </div>
  )
}
