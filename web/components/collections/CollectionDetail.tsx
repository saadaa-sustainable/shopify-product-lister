'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { CollectionDetail as CollectionDetailData, CollectionMetafieldValue } from '@/lib/shopify-client'
import type { CollectionMetafieldDef } from '@/lib/collection-metafields'
import { parseMetafieldValue, serializeMetafieldValue, filterEditableDefs, editorForType } from '@/lib/collection-metafields'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { fadeInUp } from '@/lib/motion'
import { cdnImg } from '@/lib/cdn'
import MetafieldEditor, { type FieldState } from './MetafieldEditor'

interface Props {
  id: string
  title: string
  onBack: () => void
}

const STORE_DOMAIN = 'saadaa.in'
const ADMIN_STORE = 'saadaa-design'

function numericId(gid: string): string {
  return gid.split('/').pop() ?? gid
}

function BackIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function ImagePlaceholderIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </svg>
  )
}

export default function CollectionDetail({ id, title, onBack }: Props) {
  const toast = useToast()
  const [collection, setCollection] = useState<CollectionDetailData | null>(null)
  const [fields, setFields] = useState<FieldState[]>([])
  const [initial, setInitial] = useState<Record<string, string>>({})
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [refLabels, setRefLabels] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [imgBusy, setImgBusy] = useState(false)
  const [imgErr, setImgErr] = useState<string | null>(null)
  const [imgDrop, setImgDrop] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/shopify/collections/${encodeURIComponent(id)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Load failed')
      const col: CollectionDetailData = data.collection
      const defs: CollectionMetafieldDef[] = filterEditableDefs(data.definitions as CollectionMetafieldDef[])
      setCollection(col)
      setPreviews(col.previews ?? {})
      setRefLabels(col.refLabels ?? {})

      const existing = new Map(col.metafields.map(m => [`${m.namespace}.${m.key}`, m]))
      const initialFields: FieldState[] = defs.map(def => {
        const cur = existing.get(`${def.namespace}.${def.key}`)
        return { def, value: parseMetafieldValue(def.type, cur?.value ?? null) as string | string[] }
      })
      setFields(initialFields)
      // Snapshot serialized values to detect changes later.
      const snap: Record<string, string> = {}
      for (const f of initialFields) snap[`${f.def.namespace}.${f.def.key}`] = serializeMetafieldValue(f.def.type, f.value)
      setInitial(snap)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  function onFieldChange(key: string, value: string | string[]) {
    setSaved(false)
    setFields(prev => prev.map(f => `${f.def.namespace}.${f.def.key}` === key ? { ...f, value } : f))
  }

  // Fields whose serialized value differs from the loaded snapshot. Includes
  // CLEARED fields (a set value emptied = a deletion); only skips the no-op case
  // where the field was empty and is still empty.
  const changed = useMemo(() => {
    const isEmpty = (v: string) => v === '' || v === '[]'
    return fields
      .map(f => ({ f, value: serializeMetafieldValue(f.def.type, f.value), key: `${f.def.namespace}.${f.def.key}` }))
      .filter(x => {
        const init = initial[x.key] ?? ''
        if (x.value === init) return false
        if (isEmpty(x.value) && isEmpty(init)) return false
        return true
      })
  }, [fields, initial])

  async function confirmSave() {
    setConfirmOpen(false)
    setSaving(true)
    setError(null)
    try {
      const metafields: CollectionMetafieldValue[] = changed.map(x => ({
        namespace: x.f.def.namespace,
        key: x.f.def.key,
        type: x.f.def.type,
        value: x.value,
      }))
      // Preview URLs of changed image metafields (for the notification email).
      const imageUrls: string[] = []
      for (const x of changed) {
        const kind = editorForType(x.f.def.type)
        if (kind === 'image' && typeof x.f.value === 'string' && previews[x.f.value]) imageUrls.push(previews[x.f.value])
        if (kind === 'multi_image' && Array.isArray(x.f.value)) for (const g of x.f.value) if (previews[g]) imageUrls.push(previews[g])
      }
      // Human-readable per-field summary for the changelog / email.
      const changeDetails = changed.map(x => {
        const kind = editorForType(x.f.def.type)
        let v: string
        if (x.value === '' || x.value === '[]') v = '(removed)'
        else if (kind === 'image') v = typeof x.f.value === 'string' && previews[x.f.value] ? previews[x.f.value] : '(image set)'
        else if (kind === 'multi_image') v = Array.isArray(x.f.value) ? `${x.f.value.length} image(s): ${x.f.value.map(g => previews[g] ?? g).join(', ')}` : ''
        else if (kind === 'page_ref' || kind === 'metaobject_ref' || kind === 'metaobject_ref_list' || kind === 'product_ref' || kind === 'product_ref_list') {
          const ids = Array.isArray(x.f.value) ? x.f.value : x.f.value ? [x.f.value as string] : []
          v = ids.map(g => refLabels[g] ?? g).join(', ')
        } else {
          v = String(x.f.value).slice(0, 100)
        }
        return `${x.f.def.name}: ${v}`
      }).join('  |  ')
      const res = await fetch('/api/shopify/collections/metafields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionId: id, collectionTitle: collection?.title ?? title, metafields, imageUrls, changeDetails }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Save failed')
      setSaved(true)
      // Re-baseline so the same edit isn't re-offered.
      setInitial(prev => { const next = { ...prev }; for (const x of changed) next[x.key] = x.value; return next })
      toast.show(`Saved ${changed.length} metafield${changed.length === 1 ? '' : 's'}`, { tone: 'success' })
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Save failed'
      setError(msg)
      toast.show(msg, { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  // Upload + set the collection's own image (WebP → Shopify Files → collectionUpdate).
  async function doUploadCollectionImage(file: File) {
    if (!collection) return
    setImgBusy(true)
    setImgErr(null)
    try {
      const { blob, filename } = await convertToWebP(file)
      const data = await fileToBase64(blob)
      const up = await fetch('/api/shopify/collections/upload-file', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, mimeType: 'image/webp', data }),
      })
      const upj = await up.json()
      if (!up.ok) throw new Error(upj.error || 'Upload failed')
      if (!upj.url) throw new Error('Image is still processing on Shopify — try again in a moment.')
      const r = await fetch('/api/shopify/collections/image', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionId: collection.id, imageSrc: upj.url, collectionTitle: collection.title }),
      })
      const rj = await r.json()
      if (!r.ok) throw new Error(rj.error || 'Update failed')
      setCollection(c => (c ? { ...c, image: upj.url } : c))
      toast.show('Collection image updated', { tone: 'success' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image update failed'
      setImgErr(msg)
      toast.show(msg, { tone: 'error' })
    } finally {
      setImgBusy(false)
    }
  }

  function onImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) doUploadCollectionImage(file)
  }
  function onImageDrop(e: React.DragEvent) {
    e.preventDefault()
    setImgDrop(false)
    const file = Array.from(e.dataTransfer.files ?? []).find(f => f.type.startsWith('image/'))
    if (file) doUploadCollectionImage(file)
  }

  const liveUrl = collection ? `https://${STORE_DOMAIN}/collections/${collection.handle}` : '#'
  const adminUrl = collection ? `https://admin.shopify.com/store/${ADMIN_STORE}/collections/${numericId(collection.id)}` : '#'

  return (
    <div className="space-y-5 pb-24">
      {/* Back link */}
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium transition-colors hover:opacity-70"
        style={{ color: 'var(--text2)' }}
        aria-label="Back to all collections"
      >
        <BackIcon />
        All collections
      </button>

      {loading && (
        <div className="flex items-center gap-3 px-4 py-8" style={{ color: 'var(--text3)' }}>
          <Spinner size={20} label="Loading collection" />
          <span className="text-sm">Loading collection…</span>
        </div>
      )}

      {error && !saving && (
        <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }} role="alert">
          {error}
        </div>
      )}

      {!loading && collection && (
        <motion.div variants={fadeInUp} initial="hidden" animate="visible" className="space-y-4">
          {/* Summary + products grid */}
          <div className="grid gap-4 lg:grid-cols-3 items-start">
            {/* Summary tile */}
            <div
              className="lg:col-span-1 rounded-2xl border overflow-hidden flex flex-col"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
            >
              <label
                onDragOver={e => { e.preventDefault(); setImgDrop(true) }}
                onDragLeave={() => setImgDrop(false)}
                onDrop={onImageDrop}
                className="group/img aspect-square relative flex items-center justify-center cursor-pointer transition-colors"
                style={{ background: 'var(--bg-muted)', outline: imgDrop ? '2px dashed var(--accent)' : 'none', outlineOffset: '-4px' }}
                aria-label={imgBusy ? 'Uploading image…' : collection.image ? 'Change collection image' : 'Add collection image'}
              >
                {collection.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cdnImg(collection.image, 400)} width={400} height={400} alt="" loading="lazy" decoding="async" className="w-full h-full object-contain" />
                ) : (
                  <div className="flex flex-col items-center gap-1.5" style={{ color: 'var(--text3)' }}>
                    <ImagePlaceholderIcon />
                    <span className="text-xs font-medium">{imgDrop ? 'Drop to upload' : 'Add image — click or drop'}</span>
                  </div>
                )}
                {/* Hover overlay */}
                <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover/img:opacity-100" style={{ background: 'rgba(0,0,0,0.35)' }}>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg" style={{ background: 'var(--bg-white)', color: 'var(--text)' }}>
                    {imgBusy ? (
                      <Spinner size={13} label="Uploading" />
                    ) : (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                    )}
                    {imgBusy ? 'Uploading…' : imgDrop ? 'Drop to upload' : collection.image ? 'Change image' : 'Add image'}
                  </span>
                </div>
                <span className="absolute top-3 left-3">
                  <Badge>{collection.isSmart ? 'Smart' : 'Manual'}</Badge>
                </span>
                <input type="file" accept="image/*" className="hidden" onChange={onImagePick} disabled={imgBusy} />
              </label>

              {imgErr && <p className="px-4 pt-2 text-xs" style={{ color: 'var(--error-text)' }}>{imgErr}</p>}

              <div className="p-4 flex-1 flex flex-col">
                <h2 className="font-bold text-lg leading-tight" style={{ color: 'var(--text)' }}>{collection.title}</h2>
                <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text3)' }}>{collection.productsCount} products · /{collection.handle}</p>
                <div className="flex gap-2 mt-auto pt-4">
                  <a
                    href={liveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 text-center text-xs font-semibold py-2 rounded-lg border transition-colors hover:opacity-80"
                    style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}
                  >
                    View on store
                  </a>
                  <a
                    href={adminUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 text-center text-xs font-semibold py-2 rounded-lg transition-colors hover:opacity-90"
                    style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}
                  >
                    Edit in Shopify
                  </a>
                </div>
              </div>
            </div>

            {/* Products tile */}
            <div
              className="lg:col-span-2 rounded-2xl border p-4 sm:p-5"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
            >
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text2)' }}>Products in this collection</h3>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--text3)' }}>{collection.productsCount} total</span>
              </div>
              {collection.products.length === 0 ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text3)' }}>No products in this collection.</p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {collection.products.map(p => (
                    <a
                      key={p.id}
                      href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(p.id)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="group block"
                      title={p.title}
                    >
                      <div className="aspect-[3/4] rounded-lg overflow-hidden relative" style={{ background: 'var(--bg-muted)' }}>
                        {p.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={cdnImg(p.image, 160)} width={160} height={213} alt={p.title} loading="lazy" decoding="async" className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px]" style={{ color: 'var(--text3)' }}>no image</div>
                        )}
                        <span
                          className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
                          style={{
                            background: p.status === 'ACTIVE' ? 'var(--success-mid)' : p.status === 'DRAFT' ? 'var(--warning-mid)' : 'var(--text3)',
                            boxShadow: '0 0 0 2px var(--surface)',
                          }}
                          title={p.status}
                          aria-label={`Status: ${p.status}`}
                        />
                      </div>
                      <p className="text-[11px] mt-1 leading-tight line-clamp-2 transition-colors group-hover:opacity-100" style={{ color: 'var(--text2)' }}>{p.title}</p>
                    </a>
                  ))}
                  {collection.productsCount > collection.products.length && (
                    <div className="aspect-[3/4] rounded-lg flex items-center justify-center text-xs font-semibold tabular-nums" style={{ background: 'var(--bg-muted)', color: 'var(--text3)' }}>
                      +{collection.productsCount - collection.products.length}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Metafields panel */}
          <div
            className="rounded-2xl border p-4 sm:p-6"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
          >
            <div className="flex items-baseline justify-between mb-5">
              <h3 className="font-bold text-base" style={{ color: 'var(--text)' }}>Metafields</h3>
              {changed.length > 0 && (
                <Badge>{changed.length} unsaved</Badge>
              )}
            </div>
            <MetafieldEditor fields={fields} previews={previews} refLabels={refLabels} collectionTitle={collection.title} onFieldChange={onFieldChange} onPreviews={setPreviews} />
          </div>
        </motion.div>
      )}

      {/* Sticky save bar */}
      {!loading && collection && (
        <div
          className="fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur"
          style={{ background: 'color-mix(in srgb, var(--bg-base) 88%, transparent)', borderColor: 'var(--border)' }}
        >
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
            <span className="text-xs" style={{ color: 'var(--text3)' }}>
              {changed.length > 0 ? `${changed.length} field${changed.length === 1 ? '' : 's'} ready to write` : saved ? 'All changes saved' : 'No changes'}
            </span>
            {saved && changed.length === 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--success-text)' }}>
                <CheckIcon />
                Saved
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              {changed.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={load}
                  disabled={saving}
                >
                  Clear changes
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => setConfirmOpen(true)}
                disabled={saving || changed.length === 0}
                loading={saving}
              >
                {saving ? 'Saving…' : 'Save metafields'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation modal — writes to Shopify only after explicit confirm */}
      <AnimatePresence>
        {confirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.15 } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setConfirmOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Shopify write"
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.12 } }}
              className="w-full max-w-md rounded-2xl border p-5 sm:p-6"
              style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-xl)' }}
              onClick={e => e.stopPropagation()}
            >
              <h3 className="font-bold text-base" style={{ color: 'var(--text)' }}>Write to Shopify?</h3>
              <p className="text-sm mt-1" style={{ color: 'var(--text2)' }}>
                This updates {changed.length} metafield{changed.length === 1 ? '' : 's'} on{' '}
                <span className="font-semibold" style={{ color: 'var(--text)' }}>{collection?.title}</span> in the live store.
              </p>
              <ul className="mt-3 max-h-44 overflow-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
                {changed.map(x => (
                  <li key={x.key} className="px-3 py-2 text-sm flex items-center justify-between gap-2 border-b last:border-b-0" style={{ borderColor: 'var(--border-soft)' }}>
                    <span style={{ color: 'var(--text)' }}>{x.f.def.name}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--text2)' }}>
                      {x.f.def.type.replace('_field', '').replace('list.', '[]')}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex gap-2.5 mt-5">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => setConfirmOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" className="flex-1" onClick={confirmSave}>
                  Confirm &amp; write
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
