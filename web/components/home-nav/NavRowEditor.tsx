'use client'

import { useState } from 'react'
import { ImagePlus, Trash2, X } from 'lucide-react'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { shopImageUrl, type NavKind, type NavRow } from '@/lib/nav-entries'
import { accordionLinks, collectionHandleOf, parseNavUrl } from '@/lib/nav-link'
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

          {TAKES_CONTENT.includes(row.kind) && accordionLinks(row.content).length > 0 && (
            <div>
              <span className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                Links inside this accordion ({accordionLinks(row.content).length})
              </span>
              <ul className="space-y-1 rounded-lg border p-2" style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-white)' }}>
                {accordionLinks(row.content).map((l, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="truncate" style={{ color: 'var(--text-primary)' }}>{l.label}</span>
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 truncate font-mono text-[11px] hover:underline" style={{ color: 'var(--text-link)' }}>{l.href}</a>
                  </li>
                ))}
              </ul>
              <span className="mt-1 block text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                Edit the HTML below to change them.
              </span>
            </div>
          )}

          {TAKES_CONTENT.includes(row.kind) && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Content (HTML)</span>
              <textarea value={row.content} onChange={e => onPatch({ content: e.target.value })} rows={4}
                className="w-full rounded-lg border px-2.5 py-2 font-mono text-xs"
                style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }} />
            </label>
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
