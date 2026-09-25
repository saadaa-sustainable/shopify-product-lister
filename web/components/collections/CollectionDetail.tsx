'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion } from 'framer-motion'
import type { CollectionDetail as CollectionDetailData, CollectionMetafieldValue } from '@/lib/shopify-client'
import type { CollectionMetafieldDef } from '@/lib/collection-metafields'
import { parseMetafieldValue, serializeMetafieldValue, filterEditableDefs, editorForType } from '@/lib/collection-metafields'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { fadeInUp } from '@/lib/motion'
import { cdnImg } from '@/lib/cdn'
import MetafieldEditor, { type FieldState } from './MetafieldEditor'
import { HistoryButton } from '@/components/history/HistoryButton'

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

// Smart-collection rule → short chip text, e.g. "Tag = Women Topwear".
const RELATION: Record<string, string> = {
  EQUALS: '=', NOT_EQUALS: '≠', GREATER_THAN: '>', LESS_THAN: '<', STARTS_WITH: 'starts with', ENDS_WITH: 'ends with',
  CONTAINS: 'contains', NOT_CONTAINS: 'does not contain', IS_SET: 'is set', IS_NOT_SET: 'is not set',
}
function ruleLabel(r: { column: string; relation: string; condition: string }): string {
  const col = r.column.toLowerCase().replace(/_/g, ' ')
  const rel = RELATION[r.relation] ?? r.relation.toLowerCase().replace(/_/g, ' ')
  return `${col.charAt(0).toUpperCase()}${col.slice(1)} ${rel}${r.condition ? ` ${r.condition}` : ''}`
}

const PRODUCTS_COLLAPSED = 12

function ImagePlaceholderIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
  const [prodFilter, setProdFilter] = useState<'ALL' | 'ACTIVE' | 'DRAFT'>('ALL')
  const [showAllProducts, setShowAllProducts] = useState(false)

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
  const changedKeys = useMemo(() => new Set(changed.map(x => x.key)), [changed])

  // Put every field back to its loaded value — no refetch, uploads stay in Shopify Files.
  function discard() {
    setFields(prev => prev.map(f => ({ ...f, value: parseMetafieldValue(f.def.type, initial[`${f.def.namespace}.${f.def.key}`] || null) as string | string[] })))
  }

  // ⌘S / Ctrl+S opens the same confirm dialog as the Save button.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (changed.length && !saving) setConfirmOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [changed.length, saving])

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
        name: x.f.def.name,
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
      if (!upj.url) throw new Error('Image is still processing on Shopify. Try again in a moment.')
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

  const products = collection?.products ?? []
  const activeCount = products.filter(p => p.status === 'ACTIVE').length
  const draftCount = products.filter(p => p.status === 'DRAFT').length
  const filteredProducts = prodFilter === 'ALL' ? products : products.filter(p => p.status === prodFilter)
  const visibleProducts = showAllProducts ? filteredProducts : filteredProducts.slice(0, PRODUCTS_COLLAPSED)
  const cardStyle = { background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }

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
          {/* Header card: image thumb, identity, rules, actions */}
          <div className="rounded-2xl border p-4 sm:p-5 flex flex-wrap sm:flex-nowrap items-start gap-4" style={cardStyle}>
            <label
              onDragOver={e => { e.preventDefault(); setImgDrop(true) }}
              onDragLeave={() => setImgDrop(false)}
              onDrop={onImageDrop}
              className="group/img relative w-20 h-20 shrink-0 rounded-xl overflow-hidden flex items-center justify-center cursor-pointer focus-within:ring-2 focus-within:ring-[var(--ring)]"
              style={{ background: 'var(--bg-muted)', outline: imgDrop ? '2px dashed var(--brand-primary)' : 'none', outlineOffset: '-3px' }}
              aria-label={imgBusy ? 'Uploading image…' : collection.image ? 'Change collection image' : 'Add collection image'}
            >
              {collection.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cdnImg(collection.image, 80)} width={80} height={80} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
              ) : (
                <span style={{ color: 'var(--text3)' }}><ImagePlaceholderIcon /></span>
              )}
              <span
                className={`absolute inset-x-0 bottom-0 py-0.5 text-center text-[11px] font-semibold transition-opacity ${imgBusy || imgDrop || !collection.image ? 'opacity-100' : 'opacity-0 group-hover/img:opacity-100'}`}
                style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}
              >
                {imgBusy ? 'Uploading…' : imgDrop ? 'Drop' : collection.image ? 'Change' : 'Add'}
              </span>
              <input type="file" accept="image/*" className="sr-only" onChange={onImagePick} disabled={imgBusy} />
            </label>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold text-lg leading-tight" style={{ color: 'var(--text)' }}>{collection.title}</h2>
                <Badge tone="info">{collection.isSmart ? 'Smart' : 'Manual'}</Badge>
                <HistoryButton area="collections" subjectId={collection.id} title={`${collection.title} — history`} size="sm" />
              </div>
              <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text3)' }}>
                /{collection.handle} · Template: {collection.templateSuffix || 'Default'} · {collection.productsCount} products · Updated{' '}
                {new Date(collection.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
              {collection.ruleSet && collection.ruleSet.rules.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-xs" style={{ color: 'var(--text3)' }}>{collection.ruleSet.appliedDisjunctively ? 'Any of' : 'All of'}</span>
                  {collection.ruleSet.rules.map((r, i) => (
                    <span key={i} className="text-xs px-2 py-0.5 rounded-md" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>{ruleLabel(r)}</span>
                  ))}
                </div>
              )}
              {imgErr && <p className="text-xs mt-1" style={{ color: 'var(--error-text)' }}>{imgErr}</p>}
            </div>

            <div className="flex gap-2 w-full sm:w-auto shrink-0">
              <a
                href={liveUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 sm:flex-none text-center text-xs font-semibold px-3 py-2 rounded-lg border transition-colors hover:opacity-80"
                style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}
              >
                View on store
              </a>
              <a
                href={adminUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 sm:flex-none text-center text-xs font-semibold px-3 py-2 rounded-lg transition-colors hover:opacity-90"
                style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}
              >
                Edit in Shopify
              </a>
            </div>
          </div>

          {/* Metafields: banners first, then content | linked */}
          <div className="rounded-2xl border p-4 sm:p-6" style={cardStyle}>
            <div className="flex items-baseline justify-between mb-5">
              <h3 className="font-bold text-base" style={{ color: 'var(--text)' }}>Metafields</h3>
              {changed.length > 0 && <Badge tone="warning">{changed.length} unsaved</Badge>}
            </div>
            <MetafieldEditor fields={fields} previews={previews} refLabels={refLabels} collectionTitle={collection.title} changedKeys={changedKeys} onFieldChange={onFieldChange} onPreviews={p => setPreviews(prev => ({ ...prev, ...p }))} />
          </div>

          {/* Products: first 12 (two rows on desktop), expandable, Active/Draft filter */}
          <div className="rounded-2xl border p-4 sm:p-5" style={cardStyle}>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text2)' }}>Products</h3>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text3)' }}>
                {collection.productsCount} total{collection.productsCount > products.length ? `, first ${products.length} loaded` : ''}
              </span>
              <div className="ml-auto flex gap-1" role="group" aria-label="Filter products by status">
                {([['ALL', 'All', products.length], ['ACTIVE', 'Active', activeCount], ['DRAFT', 'Draft', draftCount]] as const).map(([k, label, n]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setProdFilter(k)}
                    aria-pressed={prodFilter === k}
                    className="text-xs font-medium px-2.5 py-1 rounded-lg border tabular-nums transition-colors"
                    style={prodFilter === k
                      ? { background: 'var(--text)', color: 'var(--bg-base)', borderColor: 'var(--text)' }
                      : { borderColor: 'var(--border)', color: 'var(--text2)' }}
                  >
                    {label} {n}
                  </button>
                ))}
              </div>
            </div>
            {filteredProducts.length === 0 ? (
              <p className="text-sm py-6 text-center" style={{ color: 'var(--text3)' }}>No products{prodFilter === 'ALL' ? ' in this collection' : ` with status ${prodFilter.toLowerCase()}`}.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {visibleProducts.map(p => {
                  const pos = products.indexOf(p) + 1
                  const tone = p.status === 'ACTIVE' ? 'var(--success-text)' : p.status === 'DRAFT' ? 'var(--warning-text)' : 'var(--text3)'
                  return (
                    <a
                      key={p.id}
                      href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(p.id)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="group flex flex-col rounded-xl border overflow-hidden transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                      title={`${p.title} — open in Shopify`}
                    >
                      <div className="aspect-[3/4] relative" style={{ background: 'var(--bg-muted)' }}>
                        {p.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={cdnImg(p.image, 240)} width={240} height={320} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs" style={{ color: 'var(--text3)' }}>No image</div>
                        )}
                        <span className="absolute top-2 left-2 min-w-6 h-6 px-1.5 rounded-md flex items-center justify-center text-[11px] font-bold tabular-nums" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }} aria-label={`Position ${pos}`}>
                          {pos}
                        </span>
                      </div>
                      <div className="p-2.5 flex flex-col gap-1.5 flex-1">
                        <p className="text-[12.5px] font-medium leading-snug line-clamp-2" style={{ color: 'var(--text)' }}>{p.title}</p>
                        <div className="mt-auto flex items-center gap-1.5 text-[11px] font-medium" style={{ color: tone }}>
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: tone }} aria-hidden="true" />
                          {p.status === 'ACTIVE' ? 'Active' : p.status === 'DRAFT' ? 'Draft' : p.status.charAt(0) + p.status.slice(1).toLowerCase()}
                          <span className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--text3)' }} aria-hidden="true">Open ↗</span>
                        </div>
                      </div>
                    </a>
                  )
                })}
              </div>
            )}
            {filteredProducts.length > PRODUCTS_COLLAPSED && (
              <button
                type="button"
                onClick={() => setShowAllProducts(v => !v)}
                className="mt-3 w-full text-xs font-semibold py-2 rounded-lg border transition-colors hover:opacity-80"
                style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}
              >
                {showAllProducts ? 'Show fewer' : `Show all ${filteredProducts.length}`}
              </button>
            )}
          </div>
        </motion.div>
      )}

      {/* Sticky save bar */}
      {!loading && collection && (
        <>
          <div className="fixed-bar-spacer" aria-hidden="true" />
          <div
            className="fixed bottom-0 left-0 right-0 z-30 border-t pb-safe"
            style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
          >
            <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center gap-2 sm:gap-3">
              {changed.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs" style={{ color: 'var(--text3)' }}>Unsaved:</span>
                  {changed.slice(0, 3).map(x => <Badge key={x.key} tone="warning">{x.f.def.name}</Badge>)}
                  {changed.length > 3 && <span className="text-xs" style={{ color: 'var(--text3)' }}>+{changed.length - 3} more</span>}
                </div>
              ) : saved ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--success-text)' }}>
                  <CheckIcon />
                  All changes saved
                </span>
              ) : (
                <span className="text-xs" style={{ color: 'var(--text3)' }}>No changes</span>
              )}
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                {changed.length > 0 && (
                  <Button variant="secondary" size="sm" onClick={discard} disabled={saving}>
                    Discard
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setConfirmOpen(true)}
                  disabled={saving || changed.length === 0}
                  loading={saving}
                  title="Save (⌘S)"
                >
                  {saving ? 'Saving…' : 'Save metafields'}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Confirmation modal — writes to Shopify only after explicit confirm */}
      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Write to Shopify?" width={448}>
        <p className="text-sm" style={{ color: 'var(--text2)' }}>
          This updates {changed.length} metafield{changed.length === 1 ? '' : 's'} on{' '}
          <span className="font-semibold" style={{ color: 'var(--text)' }}>{collection?.title}</span> in the live store.
        </p>
        <ul className="mt-3 max-h-44 overflow-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
          {changed.map(x => (
            <li key={x.key} className="px-3 py-2 text-sm flex items-center justify-between gap-2 border-b last:border-b-0" style={{ borderColor: 'var(--border-soft)' }}>
              <span style={{ color: 'var(--text)' }}>{x.f.def.name}</span>
              <span className="text-xs font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>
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
      </Modal>
    </div>
  )
}
