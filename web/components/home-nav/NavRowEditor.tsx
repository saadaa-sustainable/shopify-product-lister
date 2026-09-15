'use client'

import { useState } from 'react'
import { ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { shopImageUrl, type NavKind, type NavRow } from '@/lib/nav-entries'
import { accordionLinks, collectionHandleOf, linksToHtml, parseNavUrl } from '@/lib/nav-link'
import type { BlockPatch } from '@/lib/nav-stage'

/** Which fields a kind actually carries, so the form never offers a setting the theme ignores. */
const TAKES_URL: NavKind[] = ['category_item', 'category_direct_link', 'secondary_link', 'category_sub']
const TAKES_IMAGE: NavKind[] = ['category_sub', 'category_item', 'category_direct_link']
const TAKES_BADGE: NavKind[] = ['category_item', 'category_direct_link', 'secondary_link']
const TAKES_CONTENT: NavKind[] = ['text_accordion']

interface Props {
  row: NavRow
  busy: boolean
  onPatch: (patch: BlockPatch) => void
  onUploadImage: (file: File) => Promise<string | null>
  onRemove: () => void
  onClose: () => void
}

/** Edits one row of the drawer, whatever its kind — parent, sub, item, link or text accordion. */
export function NavRowEditor({ row, busy, onPatch, onUploadImage, onRemove, onClose }: Props) {
  const [uploading, setUploading] = useState(false)
  const img = shopImageUrl(row.imageRef)
  const links = accordionLinks(row.content)

  const pick = async (file: File) => {
    setUploading(true)
    try {
      const ref = await onUploadImage(file)
      if (ref) onPatch({ imageRef: ref })
    } finally { setUploading(false) }
  }

  return (
    <div className="space-y-3 border-t px-4 py-3.5 sm:px-5" style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-page-alt)' }}>
      <div className="flex items-start gap-3">
        {TAKES_IMAGE.includes(row.kind) && (
          <label className="relative grid h-14 w-14 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-dashed"
            style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}
            title="Replace the thumbnail">
            {uploading ? <Spinner size={16} />
              : img ? <img src={img} alt="" className="h-full w-full object-cover" />
                : <ImagePlus className="h-4 w-4" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />}
            <input type="file" accept="image/*" hidden disabled={busy || uploading}
              onChange={e => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = '' }} />
          </label>
        )}

        <div className="min-w-0 flex-1 space-y-2.5">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Label</span>
            <Input value={row.title} onChange={e => onPatch({ title: e.target.value })} className="w-full text-sm" placeholder="Shown in the drawer" />
          </label>

          {TAKES_URL.includes(row.kind) && (() => {
            const target = parseNavUrl(row.url)
            // A page or app link must not be forced through a collection picker, which would
            // silently rewrite it into a collection handle.
            const picker = target.kind === 'collection' || target.kind === 'none'
            return (
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                  {picker ? 'Collection or url' : `Link (${target.kind})`}
                </span>
                {picker
                  ? <CollectionPicker value={collectionHandleOf(row.url)} onChange={h => onPatch({ url: h })} disabled={busy} />
                  : <Input value={row.url} onChange={e => onPatch({ url: e.target.value })} className="w-full font-mono text-xs" disabled={busy} />}
                <span className="mt-1 block text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  {picker
                    ? 'A handle becomes a collection link; a full https:// or shopify:// url is kept as typed.'
                    : 'Points at a page or an external url — edit it as text, or clear it to pick a collection instead.'}
                </span>
              </label>
            )
          })()}

          {TAKES_BADGE.includes(row.kind) && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Badge</span>
              <Input value={row.badge} onChange={e => onPatch({ badge: e.target.value })} className="w-full text-sm" placeholder="NEW — clear it to remove" />
            </label>
          )}

          {TAKES_CONTENT.includes(row.kind) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                  Links inside this accordion ({links.length})
                </span>
                <Button size="sm" variant="secondary" className="text-xs"
                  onClick={() => onPatch({ content: linksToHtml([...links, { label: 'New link', href: '/pages/' }]) })}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add link
                </Button>
              </div>

              {links.length === 0
                ? <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>No links yet. Add one above.</p>
                : links.map((l, i) => (
                  <div key={i} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_1fr_auto]"
                    style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-white)' }}>
                    <Input value={l.label} placeholder="Text shown" className="w-full text-sm"
                      onChange={e => onPatch({ content: linksToHtml(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x))) })} />
                    <Input value={l.href} placeholder="/pages/about-us" className="w-full font-mono text-xs"
                      onChange={e => onPatch({ content: linksToHtml(links.map((x, j) => (j === i ? { ...x, href: e.target.value } : x))) })} />
                    <button type="button" aria-label={`Remove ${l.label}`} title="Remove this link"
                      onClick={() => onPatch({ content: linksToHtml(links.filter((_, j) => j !== i)) })}
                      className="justify-self-start rounded p-1.5" style={{ color: 'var(--error-text)' }}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}

              {/* The markup stays reachable for anyone who needs it, and out of the way of
                  everyone who does not. */}
              <details>
                <summary className="cursor-pointer text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Edit the raw HTML</summary>
                <textarea value={row.content} onChange={e => onPatch({ content: e.target.value })} rows={4}
                  className="mt-1.5 w-full rounded-lg border px-2.5 py-2 font-mono text-xs"
                  style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }} />
              </details>
            </div>
          )}

          {(row.kind === 'category_parent' || row.kind === 'category_sub' || row.kind === 'text_accordion') && (
            <label className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={row.openByDefault} onChange={e => onPatch({ openByDefault: e.target.checked })} />
              Open by default in the drawer
            </label>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={onClose}><X className="h-3.5 w-3.5" aria-hidden="true" /> Done</Button>
        <Button size="sm" variant="ghost" onClick={onRemove} disabled={busy}>
          <Trash2 className="h-3.5 w-3.5" style={{ color: 'var(--error-text)' }} aria-hidden="true" /> Remove
        </Button>
        <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Staged only — nothing reaches the storefront until you Push.</span>
      </div>
    </div>
  )
}
