'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  GripVertical, ImagePlus, Layers, Link2, ListTree, Plus, RotateCcw, Trash2, Type, Undo2, UploadCloud,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Spinner } from '@/components/ui/Spinner'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { convertToWebP } from '@/lib/image-webp'
import { moveSpanInOrder, shopImageUrl, type NavKind, type NavRow } from '@/lib/nav-entries'

/** Staged order survives a reload, like the item editor's staged edits. */
const STASH = 'home-nav-order'
const loadStash = (): string[] | null => {
  try { const v = localStorage.getItem(STASH); return v ? (JSON.parse(v) as string[]) : null } catch { return null }
}

/**
 * The drawer's structure: every block, in order, at the depth the storefront
 * renders it. The editor above this handles an item's content; this handles
 * the shape — what exists, what contains what, and in what order.
 */

const KINDS: { kind: NavKind; label: string; hint: string; icon: typeof Layers }[] = [
  { kind: 'category_parent', label: 'Parent accordion', hint: 'A top-level group like SHOP WOMEN.', icon: Layers },
  { kind: 'category_sub', label: 'Sub accordion', hint: 'A dropdown inside a parent, like All Tops. Image optional.', icon: ListTree },
  { kind: 'category_item', label: 'Item', hint: 'A product row inside a sub accordion.', icon: Link2 },
  { kind: 'category_direct_link', label: 'Link with image', hint: 'A row inside a parent that carries a thumbnail.', icon: ImagePlus },
  { kind: 'secondary_link', label: 'Link without image', hint: 'A top-level row like PURE LINEN or CAREER.', icon: Link2 },
  { kind: 'text_accordion', label: 'Text accordion', hint: 'A top-level accordion of HTML links, like KNOW US BETTER.', icon: Type },
]

const TAKES_IMAGE: NavKind[] = ['category_sub', 'category_item', 'category_direct_link']
const TAKES_URL: NavKind[] = ['category_item', 'category_direct_link', 'secondary_link']
/** Kinds that live inside a parent, so the form must ask which one. */
const NEEDS_PARENT: NavKind[] = ['category_sub', 'category_item', 'category_direct_link']

const KIND_LABEL = (k: NavKind) => KINDS.find(x => x.kind === k)?.label ?? k

interface Props {
  /** Called after any structural change so the editor above can reload. */
  onChanged?: () => void
}

export function NavStructure({ onChanged }: Props) {
  const toast = useToast()
  const [rows, setRows] = useState<NavRow[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [confirm, setConfirm] = useState<NavRow | null>(null)
  /** Order being edited by dragging. Null while it matches the theme. */
  const [draft, setDraft] = useState<string[] | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)

  const [kind, setKind] = useState<NavKind>('secondary_link')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [badge, setBadge] = useState('')
  const [content, setContent] = useState('')
  const [parentId, setParentId] = useState('')
  const [imageRef, setImageRef] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/shopify/home-nav')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Could not read the drawer menu')
      const fresh = json.rows as NavRow[]
      setRows(fresh)
      // A staged order is only meaningful while it still names exactly the
      // blocks the theme has; otherwise someone else changed the menu.
      const staged = loadStash()
      const same = staged
        && staged.length === fresh.length
        && [...staged].sort().join() === fresh.map(r => r.id).sort().join()
      setDraft(same ? staged : null)
      if (staged && !same) localStorage.removeItem(STASH)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Load failed', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { void load() }, [load])

  const post = async (body: Record<string, unknown>, key: string, okMsg: string) => {
    setBusy(key)
    try {
      const res = await fetch('/api/shopify/home-nav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'That did not work')
      setRows(json.rows as NavRow[])
      toast.show(okMsg, { tone: 'success' })
      onChanged?.()
      return true
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
      return false
    } finally {
      setBusy(null)
    }
  }

  const pickImage = async (file: File) => {
    setBusy('image')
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
        body: JSON.stringify({ action: 'image', filename, mimeType: 'image/webp', base64, alt: title }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Upload failed')
      setImageRef(json.imageRef as string)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Upload failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const resetForm = () => {
    setTitle(''); setUrl(''); setBadge(''); setContent(''); setImageRef(''); setParentId('')
  }

  const submit = async () => {
    const ok = await post({
      action: 'add-block',
      kind, title,
      url: TAKES_URL.includes(kind) ? url : undefined,
      imageRef: TAKES_IMAGE.includes(kind) ? imageRef : undefined,
      badge: TAKES_URL.includes(kind) ? badge : undefined,
      content: kind === 'text_accordion' ? content : undefined,
      parentId: NEEDS_PARENT.includes(kind) ? (parentId || undefined) : undefined,
    }, 'add', `${KIND_LABEL(kind)} added`)
    if (ok) { resetForm(); setShowAdd(false) }
  }

  // A sub or a direct link nests under a parent; an item nests under a sub.
  const containers = (rows ?? []).filter(r =>
    kind === 'category_item' ? r.kind === 'category_sub' : r.kind === 'category_parent')

  const byId = new Map((rows ?? []).map(r => [r.id, r]))
  /** The order on screen: the staged one while dragging, else the theme's. */
  const order = draft ?? (rows ?? []).map(r => r.id)
  const view = order.map(id => byId.get(id)).filter((r): r is NavRow => !!r)
  const dirty = draft !== null

  const stage = (next: string[]) => {
    setDraft(next)
    try { localStorage.setItem(STASH, JSON.stringify(next)) } catch { /* private mode */ }
  }

  const discard = () => {
    setDraft(null)
    try { localStorage.removeItem(STASH) } catch { /* ignore */ }
  }

  /** Drops the dragged block (and everything it owns) just before `targetId`. */
  const dropBefore = (targetId: string) => {
    const from = order.indexOf(dragId ?? '')
    const to = order.indexOf(targetId)
    const me = byId.get(dragId ?? '')
    if (from === -1 || to === -1 || !me) return
    stage(moveSpanInOrder(order, from, me.span, to))
  }

  const submitOrder = async () => {
    if (!draft) return
    const ok = await post({ action: 'reorder', order: draft }, 'reorder', 'New order pushed to the theme')
    if (ok) discard()
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-sm font-bold">Structure &amp; order</h2>
          <p className="text-xs text-[var(--text-mid)]">
            Every row the drawer renders. Drag the handle to reorder within a group — a group carries
            whatever it contains. Nothing reaches the storefront until you Submit.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" className="text-xs" onClick={() => void load()} disabled={loading || busy !== null}>
            {loading ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Reload
          </Button>
          <Button size="sm" className="text-xs" onClick={() => setShowAdd(true)} disabled={busy !== null}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add
          </Button>
        </div>
      </header>

      {dirty && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] px-4 py-2.5 sm:px-5"
          style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
          <span className="text-xs font-semibold">
            Order changed and saved on this device. The storefront still shows the old order.
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="text-xs" onClick={discard} disabled={busy !== null}>
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Discard
            </Button>
            <Button size="sm" className="text-xs" onClick={() => void submitOrder()} loading={busy === 'reorder'} disabled={busy !== null}>
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" /> Submit to theme
            </Button>
          </div>
        </div>
      )}

      {loading && rows === null && <div className="py-10 text-center"><Spinner /></div>}

      <ul className="divide-y divide-[var(--border-soft)]">
        {view.map(r => {
          const img = shopImageUrl(r.imageRef)
          const dragging = dragId === r.id
          // Only a sibling is a legal target — a drop across depths would change
          // what contains what, which dragging should never do silently.
          const canDrop = dragId !== null && !dragging && byId.get(dragId)?.depth === r.depth
          return (
            <li
              key={r.id}
              onDragOver={e => { if (canDrop) { e.preventDefault(); setDropOn(r.id) } }}
              onDragLeave={() => setDropOn(cur => (cur === r.id ? null : cur))}
              onDrop={e => { if (canDrop) { e.preventDefault(); dropBefore(r.id) } setDragId(null); setDropOn(null) }}
              className="flex items-center gap-2 px-4 py-2 sm:px-5"
              style={{
                paddingLeft: `calc(1rem + ${r.depth * 1.25}rem)`,
                opacity: dragging ? 0.4 : 1,
                boxShadow: dropOn === r.id && canDrop ? 'inset 0 2px 0 0 var(--brand-primary)' : undefined,
                background: dragging ? 'var(--bg-page-alt)' : undefined,
              }}
            >
              <span
                draggable
                onDragStart={() => setDragId(r.id)}
                onDragEnd={() => { setDragId(null); setDropOn(null) }}
                title={r.span > 1 ? `Drag to reorder — carries ${r.span - 1} nested row(s)` : 'Drag to reorder'}
                aria-label={`Reorder ${r.title}`}
                className="flex-shrink-0 cursor-grab p-1 text-[var(--text-mid)] active:cursor-grabbing"
              >
                <GripVertical className="h-4 w-4" aria-hidden="true" />
              </span>

              {img
                ? <img src={img} alt="" className="h-7 w-7 flex-shrink-0 rounded object-cover" />
                : <span className="h-7 w-7 flex-shrink-0 rounded border border-dashed border-[var(--border-mid)]" aria-hidden="true" />}

              <span className={`min-w-0 flex-1 truncate text-sm ${r.depth === 0 ? 'font-bold uppercase tracking-wide' : r.depth === 1 ? 'font-semibold' : ''}`}>
                {r.title || <em className="text-[var(--text-mid)]">untitled</em>}
              </span>

              <span className="hidden flex-shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-mid)] sm:inline" style={{ background: 'var(--bg-muted)' }}>
                {KIND_LABEL(r.kind)}
              </span>
              {r.span > 1 && (
                <span className="flex-shrink-0 font-mono text-[10px] text-[var(--text-mid)]">+{r.span - 1}</span>
              )}

              <button
                type="button" aria-label={`Remove ${r.title}`} title="Remove"
                disabled={busy !== null || dirty} onClick={() => setConfirm(r)}
                className="rounded p-1 text-[var(--error-text)] disabled:opacity-25 hover:bg-[var(--error-bg)]"
              ><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
            </li>
          )
        })}
        {/* Dropping below the last row moves a block to the end of its group. */}
        {dragId && (
          <li
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault()
              const from = order.indexOf(dragId)
              const me = byId.get(dragId)
              if (from !== -1 && me) stage(moveSpanInOrder(order, from, me.span, order.length))
              setDragId(null); setDropOn(null)
            }}
            className="px-4 py-3 text-center text-xs text-[var(--text-mid)] sm:px-5"
            style={{ background: 'var(--bg-page-alt)' }}
          >
            Drop here to move to the end
          </li>
        )}
      </ul>

      {/* ── Add ── */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add to the drawer">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Type</label>
            <Select value={kind} onChange={e => { setKind(e.target.value as NavKind); setImageRef(''); setParentId('') }} className="w-full text-sm">
              {KINDS.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
            </Select>
            <p className="mt-1 text-xs text-[var(--text-mid)]">{KINDS.find(k => k.kind === kind)?.hint}</p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Label</label>
            <Input value={title} onChange={e => setTitle(e.target.value)} className="w-full text-sm" placeholder="e.g. PURE LINEN" />
          </div>

          {NEEDS_PARENT.includes(kind) && (
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Inside {kind === 'category_item' ? 'sub accordion' : 'parent accordion'}
              </label>
              <Select value={parentId} onChange={e => setParentId(e.target.value)} className="w-full text-sm">
                <option value="">— pick one —</option>
                {containers.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
              </Select>
            </div>
          )}

          {TAKES_URL.includes(kind) && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold">Collection or link</label>
                <CollectionPicker value={url} onChange={setUrl} className="w-full" />
                <p className="mt-1 text-xs text-[var(--text-mid)]">
                  A handle becomes a collection link; a full https:// or shopify:// url is kept as typed.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Badge (optional)</label>
                <Input value={badge} onChange={e => setBadge(e.target.value)} className="w-full text-sm" placeholder="NEW LAUNCH ALERT" />
              </div>
            </>
          )}

          {kind === 'text_accordion' && (
            <div>
              <label className="mb-1 block text-xs font-semibold">Links (HTML)</label>
              <textarea
                value={content} onChange={e => setContent(e.target.value)} rows={4}
                className="input w-full font-mono text-xs"
                placeholder={'<p><a href="/pages/about-us">About Us</a><br/><a href="/pages/contact-us">Contact Us</a></p>'}
              />
            </div>
          )}

          {TAKES_IMAGE.includes(kind) && (
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Image {kind === 'category_sub' ? '(optional)' : ''}
              </label>
              <div className="flex items-center gap-3">
                {imageRef
                  ? <img src={shopImageUrl(imageRef)} alt="" className="h-12 w-12 rounded object-cover" />
                  : <span className="flex h-12 w-12 items-center justify-center rounded border border-dashed border-[var(--border-mid)]"><ImagePlus className="h-4 w-4" aria-hidden="true" /></span>}
                <input type="file" accept="image/*" disabled={busy !== null}
                  onChange={e => { const f = e.target.files?.[0]; if (f) void pickImage(f); e.target.value = '' }}
                  className="text-xs" />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              onClick={() => void submit()}
              loading={busy === 'add'}
              disabled={busy !== null || !title.trim()
                || (TAKES_URL.includes(kind) && !url.trim())
                || (NEEDS_PARENT.includes(kind) && !parentId)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add to drawer
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={confirm !== null} onClose={() => setConfirm(null)} title={`Remove ${confirm?.title ?? ''}?`}>
        <p className="mb-3 text-sm text-[var(--text-mid)]">
          {confirm && confirm.span > 1
            ? `This also removes the ${confirm.span - 1} row(s) nested inside it.`
            : 'This removes the row from the live drawer menu.'}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button variant="danger" loading={busy === confirm?.id}
            onClick={async () => {
              if (!confirm) return
              await post({ action: 'remove-block', blockId: confirm.id }, confirm.id, `"${confirm.title}" removed`)
              setConfirm(null)
            }}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove
          </Button>
        </div>
      </Modal>
    </section>
  )
}
