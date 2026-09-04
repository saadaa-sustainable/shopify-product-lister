'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  ChevronDown, ChevronUp, ImagePlus, Layers, Link2, ListTree, Plus, RotateCcw, Trash2, Type,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Spinner } from '@/components/ui/Spinner'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { convertToWebP } from '@/lib/image-webp'
import { shopImageUrl, type NavKind, type NavRow } from '@/lib/nav-entries'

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
      setRows(json.rows as NavRow[])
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

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-sm font-bold">Structure &amp; order</h2>
          <p className="text-xs text-[var(--text-mid)]">
            Every row the drawer renders. Arrows reorder within a group and carry whatever the row
            contains. Changes here go straight to the theme.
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

      {loading && rows === null && <div className="py-10 text-center"><Spinner /></div>}

      <ul className="divide-y divide-[var(--border-soft)]">
        {(rows ?? []).map((r, i, all) => {
          const prev = all.slice(0, i).reverse().find(x => x.depth <= r.depth)
          const next = all.slice(i + 1).find(x => x.depth <= r.depth)
          const canUp = prev?.depth === r.depth
          const canDown = next?.depth === r.depth
          const img = shopImageUrl(r.imageRef)
          return (
            <li
              key={r.id}
              className="flex items-center gap-2 px-4 py-2 hover:bg-[var(--bg-page-alt)] sm:px-5"
              style={{ paddingLeft: `calc(1rem + ${r.depth * 1.25}rem)` }}
            >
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
                type="button" aria-label={`Move ${r.title} up`} title="Move up"
                disabled={!canUp || busy !== null}
                onClick={() => void post({ action: 'move', blockId: r.id, dir: 'up' }, r.id, `"${r.title}" moved up`)}
                className="rounded p-1 disabled:opacity-25 hover:bg-[var(--brand-tint)]"
              ><ChevronUp className="h-4 w-4" aria-hidden="true" /></button>
              <button
                type="button" aria-label={`Move ${r.title} down`} title="Move down"
                disabled={!canDown || busy !== null}
                onClick={() => void post({ action: 'move', blockId: r.id, dir: 'down' }, r.id, `"${r.title}" moved down`)}
                className="rounded p-1 disabled:opacity-25 hover:bg-[var(--brand-tint)]"
              ><ChevronDown className="h-4 w-4" aria-hidden="true" /></button>
              <button
                type="button" aria-label={`Remove ${r.title}`} title="Remove"
                disabled={busy !== null} onClick={() => setConfirm(r)}
                className="rounded p-1 text-[var(--error-text)] disabled:opacity-25 hover:bg-[var(--error-bg)]"
              ><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
            </li>
          )
        })}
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
