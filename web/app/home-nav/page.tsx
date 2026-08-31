'use client'

import { useCallback, useEffect, useState } from 'react'
import { RotateCcw, Plus, Trash2, ImagePlus, Save, Tag as TagIcon, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { Tag } from '@/components/ui/Tag'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { convertToWebP } from '@/lib/image-webp'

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

export default function HomeNavPage() {
  const toast = useToast()
  const [tree, setTree] = useState<NavNode[] | null>(null)
  const [themeName, setThemeName] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [confirmRemove, setConfirmRemove] = useState<{ id: string; title: string } | null>(null)
  const [adding, setAdding] = useState<string | null>(null) // group id an add-form is open for
  const [addForm, setAddForm] = useState<{ title: string; handle: string; badge: string; imageRef: string; imageUrl: string }>({ title: '', handle: '', badge: 'NEW', imageRef: '', imageUrl: '' })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/shopify/home-nav')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      setTree(json.tree as NavNode[])
      setThemeName(json.theme ?? '')
      setEdits({})
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the drawer menu', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }, [toast])
  useEffect(() => { void load() }, [load])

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
      if (json.tree) { setTree(json.tree as NavNode[]) }
      toast.show(json.note ?? 'Saved', { tone: 'success' })
      return true
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
      return false
    } finally {
      setBusy(null)
    }
  }

  /** Converts to webp, uploads to Shopify Files, returns the shopify:// ref + preview url. */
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
    setEdits(e => ({ ...e, [id]: { ...e[id], ...patch } }))

  const saveItem = async (item: NavItemRow) => {
    const e = edits[item.id] ?? {}
    const ok = await post({
      action: 'update',
      blockId: item.id,
      title: e.title ?? item.title,
      handle: e.handle ?? handleOf(item.url),
      badge: e.badge ?? item.badge,
      ...(e.imageRef ? { imageRef: e.imageRef } : {}),
    }, `save:${item.id}`)
    if (ok) setEdits(ed => { const n = { ...ed }; delete n[item.id]; return n })
  }

  const dirty = (item: NavItemRow) => {
    const e = edits[item.id]
    if (!e) return false
    return (e.title !== undefined && e.title !== item.title)
      || (e.handle !== undefined && e.handle !== handleOf(item.url))
      || (e.badge !== undefined && e.badge !== item.badge)
      || e.imageRef !== undefined
  }

  return (
    <div className="mx-auto max-w-[1480px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-[var(--text-mid)]">
          The drawer menu behind the storefront hamburger, edited in place{themeName ? ` on ${themeName}` : ''}.
          Change a label, swap a badge (clear the field to remove it), replace an image, re-link a collection,
          add or remove items — every save writes the theme immediately.
        </p>
        <button type="button" onClick={() => void load()} disabled={loading || busy !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--brand-tint)]">
          {loading ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Reload
        </button>
      </div>

      {loading && tree === null && <div className="py-10 text-center"><Spinner /></div>}
      {tree !== null && tree.length === 0 && <EmptyState title="No drawer menu found" hint="mobile-app-nav has no groups." />}

      {(tree ?? []).map(n => (
        <section key={n.id} className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide">
              {n.path}
              <span className="ml-2 text-xs font-normal normal-case text-[var(--text-mid)]">{n.items.length} item(s)</span>
            </h2>
            <Button variant="secondary" disabled={busy !== null}
              onClick={() => { setAdding(adding === n.id ? null : n.id); setAddForm({ title: '', handle: '', badge: 'NEW', imageRef: '', imageUrl: '' }) }}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add item
            </Button>
          </div>

          {adding === n.id && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[var(--border-primary)] bg-[var(--bg-page-alt)] p-3">
              <label className="relative grid h-11 w-11 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-dashed border-[var(--border-primary)] bg-[var(--bg-white)]">
                {addForm.imageUrl
                  ? <img src={addForm.imageUrl} alt="" className="h-full w-full object-cover" />
                  : <ImagePlus className="h-4 w-4 text-[var(--text-mid)]" aria-hidden="true" />}
                <input type="file" accept="image/*" className="sr-only" disabled={busy !== null}
                  onChange={async ev => {
                    const f = ev.target.files?.[0]
                    ev.target.value = ''
                    if (!f) return
                    const up = await uploadImage(f, addForm.title, `add-img:${n.id}`)
                    if (up) setAddForm(fm => ({ ...fm, ...up }))
                  }} />
                {busy === `add-img:${n.id}` && <span className="absolute inset-0 grid place-items-center bg-[var(--bg-white)]/80"><Spinner /></span>}
              </label>
              <input className={`${inputClass} w-44 flex-1`} placeholder="Label" value={addForm.title}
                onChange={ev => setAddForm(fm => ({ ...fm, title: ev.target.value }))} />
              <CollectionPicker className="w-56 flex-1" value={addForm.handle} placeholder="Search collection…"
                onChange={handle => setAddForm(fm => ({ ...fm, handle }))} />
              <input className={`${inputClass} w-24`} placeholder="Badge" value={addForm.badge}
                onChange={ev => setAddForm(fm => ({ ...fm, badge: ev.target.value }))} />
              <Button disabled={busy !== null || !addForm.title.trim() || !addForm.handle.trim()}
                onClick={async () => {
                  const ok = await post({ action: 'add', target: n.id, ...addForm }, `add:${n.id}`)
                  if (ok) setAdding(null)
                }}>
                {busy === `add:${n.id}` ? <Spinner /> : <Plus className="h-4 w-4" aria-hidden="true" />} Add
              </Button>
            </div>
          )}

          <ul className="divide-y divide-[var(--border-soft)]">
            {n.items.map(item => {
              const e = edits[item.id] ?? {}
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-2.5 py-2.5">
                  <label className="relative grid h-11 w-11 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-[var(--border-soft)] bg-[var(--bg-page-alt)]">
                    {e.imageUrl
                      ? <img src={e.imageUrl} alt="" className="h-full w-full object-cover" />
                      : item.hasImage
                        ? <span className="text-[9px] font-bold text-[var(--text-mid)]">IMG</span>
                        : <AlertTriangle className="h-4 w-4 text-[var(--warning-mid,#b45309)]" aria-hidden="true" />}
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

                  <input className={`${inputClass} w-44 flex-1`} value={e.title ?? item.title}
                    onChange={ev => patchEdit(item.id, { title: ev.target.value })} />
                  <CollectionPicker className="w-56 flex-1" value={e.handle ?? handleOf(item.url)} placeholder="Search collection…"
                    onChange={handle => patchEdit(item.id, { handle })} />
                  <input className={`${inputClass} w-24`} placeholder="Badge" value={e.badge ?? item.badge}
                    onChange={ev => patchEdit(item.id, { badge: ev.target.value })} />

                  <div className="flex items-center gap-1.5">
                    {(e.badge ?? item.badge) && <Tag tone="success">{e.badge ?? item.badge}</Tag>}
                    <Button variant="secondary" disabled={busy !== null || !dirty(item)}
                      onClick={() => void saveItem(item)}>
                      {busy === `save:${item.id}` ? <Spinner /> : <Save className="h-4 w-4" aria-hidden="true" />} Save
                    </Button>
                    <button type="button" disabled={busy !== null}
                      onClick={() => setConfirmRemove({ id: item.id, title: e.title ?? item.title })}
                      className="rounded-lg p-2 text-[var(--text-mid)] hover:bg-[var(--bg-muted)]">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Remove {item.title}</span>
                    </button>
                  </div>
                </li>
              )
            })}
            {n.items.length === 0 && <li className="py-2.5 text-sm text-[var(--text-tertiary)]">empty</li>}
          </ul>
        </section>
      ))}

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
