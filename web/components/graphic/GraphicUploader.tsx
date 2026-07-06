'use client'

import { useState, useCallback, useRef, useEffect, useLayoutEffect, Fragment } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import HelpTips from '@/components/ui/HelpTips'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import ProgressOverlay from '@/components/ui/ProgressOverlay'
import type { ProgressItem } from '@/components/ui/ProgressOverlay'
import { spring, fadeUp, fadeScale, listItem, stagger } from '@/lib/motion'
import { useBrand } from '@/context/brand'
import {
  IconImage, IconSearch, IconX, IconPlus, IconArrowRight,
  IconUpload, IconCheck, IconAlert, IconLoader, IconTrash,
} from '@/components/ui/icons'

const HELP_TIPS = [
  { icon: 'search', text: 'Use filters to search products by tag, title, status, or vendor.' },
  { icon: 'image', text: 'Hold and drag thumbnails to reorder them (works on mobile too).' },
  { icon: 'search', text: 'Click any thumbnail to view it full-screen. Press Esc to close.' },
  { icon: 'trash', text: 'Click the X to delete. You have 10 seconds to Undo before it commits to Shopify.' },
  { icon: 'check', text: 'Click "Select" to enter bulk-delete mode — tick multiple images, then delete them all.' },
  { icon: 'upload', text: 'Drop new images into the dashed zone (or click to browse) to upload them to Shopify.' },
]

type FilterField = 'tag' | 'title' | 'status' | 'vendor' | 'product_type'
type FilterOperator = 'contains_all' | 'contains_any' | 'equals' | 'not_contains'

interface FilterRule {
  id: string
  field: FilterField
  operator: FilterOperator
  value: string
}

const FIELDS: { value: FilterField; label: string }[] = [
  { value: 'tag', label: 'Tag' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'product_type', label: 'Product Type' },
]

const OPERATORS: { value: FilterOperator; label: string }[] = [
  { value: 'contains_all', label: 'contains all of' },
  { value: 'contains_any', label: 'contains any of' },
  { value: 'equals', label: 'equals' },
  { value: 'not_contains', label: 'does not contain' },
]

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

interface ProductImage {
  gid: string
  id: string
  url: string
}

interface Product {
  id: string
  title: string
  handle: string
  image: string | null
  images: ProductImage[]
}

interface UploadState {
  status: 'idle' | 'uploading' | 'done' | 'error'
  count: number
  total?: number
  error?: string
}

interface DeleteConfirm { productId: string; imgId: string; productTitle: string }
interface BulkDeleteConfirm { productId: string; count: number; productTitle: string }
interface UploadConfirm { productId: string; files: File[]; productTitle: string }
interface ReorderConfirm { productId: string; fromIndex: number; toIndex: number; productTitle: string }
interface UploadRun { productId: string; total: number; startedAt: number }

interface UndoToast {
  id: string
  productId: string
  img: ProductImage
  timer: ReturnType<typeof setTimeout>
}

/* select styling shared by the filter dropdowns (tokens only) */
const selectStyle: React.CSSProperties = {
  background: 'var(--bg-white)',
  borderColor: 'var(--border-primary)',
  color: 'var(--text-primary)',
}

export default function GraphicUploader() {
  const brand = useBrand()
  const [filters, setFilters] = useState<FilterRule[]>([
    { id: genId(), field: 'tag', operator: 'contains_all', value: '' },
  ])
  const [products, setProducts] = useState<Product[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [uploadStates, setUploadStates] = useState<Record<string, UploadState>>({})
  const [productImages, setProductImages] = useState<Record<string, ProductImage[]>>({})
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Record<string, boolean>>({})
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm | null>(null)
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState<BulkDeleteConfirm | null>(null)
  const [uploadConfirm, setUploadConfirm] = useState<UploadConfirm | null>(null)
  const [reorderConfirm, setReorderConfirm] = useState<ReorderConfirm | null>(null)
  const [reorderBusy, setReorderBusy] = useState(false)
  const [uploadRun, setUploadRun] = useState<UploadRun | null>(null)
  const [uploadItems, setUploadItems] = useState<ProgressItem[]>([])
  const [undoToasts, setUndoToasts] = useState<UndoToast[]>([])
  const [bulkMode, setBulkMode] = useState<Record<string, boolean>>({})
  const [selectedIds, setSelectedIds] = useState<Record<string, Set<string>>>({})
  const dragFrom = useRef<{ productId: string; index: number } | null>(null)
  const undoToastsRef = useRef(undoToasts)
  undoToastsRef.current = undoToasts

  // Esc key closes lightbox
  useEffect(() => {
    if (!lightbox) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null) }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [lightbox])

  // Cleanup pending delete timers on unmount
  useEffect(() => {
    return () => { undoToastsRef.current.forEach(t => clearTimeout(t.timer)) }
  }, [])

  const addRule = () => {
    setFilters(f => [...f, { id: genId(), field: 'tag', operator: 'contains_all', value: '' }])
  }

  const removeRule = (id: string) => {
    if (filters.length <= 1) return
    setFilters(f => f.filter(r => r.id !== id))
  }

  const updateRule = (id: string, updates: Partial<FilterRule>) => {
    setFilters(f => f.map(r => (r.id === id ? { ...r, ...updates } : r)))
  }

  async function search() {
    const validFilters = filters.filter(f => f.value.trim())
    if (!validFilters.length) {
      setSearchError('Add at least one filter with a value')
      return
    }

    setSearching(true)
    setSearchError(null)
    try {
      const res = await fetch('/api/shopify/search-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: validFilters, includeImages: true }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Search failed')
      const prods: Product[] = data.products ?? []
      setProducts(prods)
      const imgMap: Record<string, ProductImage[]> = {}
      for (const p of prods) imgMap[p.id] = p.images ?? []
      setProductImages(imgMap)
    } catch (e) {
      setProducts([])
      setSearchError(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setSearching(false)
    }
  }

  async function loadRecentProducts() {
    setSearching(true)
    setSearchError(null)
    try {
      const res = await fetch('/api/shopify/products?q=')
      const data = await res.json()
      const prods: Product[] = data.products ?? []
      setProducts(prods)
      const imgMap: Record<string, ProductImage[]> = {}
      for (const p of prods) imgMap[p.id] = p.images ?? []
      setProductImages(imgMap)
    } catch {
      setProducts([])
    } finally {
      setSearching(false)
    }
  }

  const handleFiles = useCallback(async (productId: string, files: File[]) => {
    const imageFiles = files.filter(f => f.type.startsWith('image/'))
    if (!imageFiles.length) return

    setUploadRun({ productId, total: imageFiles.length, startedAt: Date.now() })
    setUploadItems([])
    setUploadStates(s => ({ ...s, [productId]: { status: 'uploading', count: 0, total: imageFiles.length } }))
    let uploaded = 0

    for (const file of imageFiles) {
      setUploadItems(list => [...list, { label: file.name, status: 'active' as const }])
      try {
        const { blob, filename: webpName } = await convertToWebP(file)
        const base64 = await fileToBase64(blob)
        const res = await fetch('/api/shopify/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId, attachment: base64, filename: webpName }),
        })
        if (res.ok) {
          uploaded++
          setUploadStates(s => ({ ...s, [productId]: { ...s[productId], count: uploaded } }))
          setUploadItems(list => list.map((it, idx) => (idx === list.length - 1 ? { ...it, status: 'done' as const } : it)))
          const data = await res.json()
          if (data.id && data.src) {
            setProductImages(p => ({
              ...p,
              [productId]: [
                ...(p[productId] ?? []),
                { gid: `gid://shopify/ProductImage/${data.id}`, id: String(data.id), url: data.src },
              ],
            }))
          }
        } else {
          const err = await res.json()
          setUploadItems(list => list.map((it, idx) => (idx === list.length - 1 ? { ...it, status: 'error' as const } : it)))
          setUploadStates(s => ({ ...s, [productId]: { status: 'error', count: uploaded, total: imageFiles.length, error: String(err.error) } }))
          setUploadRun(null)
          return
        }
      } catch (e) {
        setUploadItems(list => list.map((it, idx) => (idx === list.length - 1 ? { ...it, status: 'error' as const } : it)))
        setUploadStates(s => ({ ...s, [productId]: { status: 'error', count: uploaded, total: imageFiles.length, error: String(e) } }))
        setUploadRun(null)
        return
      }
    }

    setUploadStates(s => ({ ...s, [productId]: { status: 'done', count: uploaded, total: imageFiles.length } }))
    setUploadRun(null)
  }, [])

  /** Confirm gate (spec §7.1) — collects the batch, opens the dialog. */
  function requestUpload(productId: string, files: File[]) {
    const imageFiles = files.filter(f => f.type.startsWith('image/'))
    if (!imageFiles.length) return
    const product = products.find(p => p.id === productId)
    setUploadConfirm({ productId, files: imageFiles, productTitle: product?.title ?? '' })
  }

  function confirmUpload() {
    if (!uploadConfirm) return
    const { productId, files } = uploadConfirm
    setUploadConfirm(null)
    handleFiles(productId, files)
  }

  function onFilePick(productId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (files.length) requestUpload(productId, files)
    e.target.value = ''
  }

  function onDropZone(productId: string, e: React.DragEvent) {
    e.preventDefault()
    if (dragFrom.current) return
    requestUpload(productId, Array.from(e.dataTransfer.files))
  }

  function onDragStartImage(productId: string, index: number) {
    dragFrom.current = { productId, index }
  }

  function onDragEndImage() {
    dragFrom.current = null
  }

  /** Confirm gate (spec §7.1) — capture the drop, apply on confirm. */
  function onDropImage(productId: string, toIndex: number) {
    if (!dragFrom.current || dragFrom.current.productId !== productId) return
    const fromIndex = dragFrom.current.index
    if (fromIndex === toIndex) return
    const product = products.find(p => p.id === productId)
    setReorderConfirm({ productId, fromIndex, toIndex, productTitle: product?.title ?? '' })
  }

  async function confirmReorder() {
    if (!reorderConfirm) return
    const { productId, fromIndex, toIndex } = reorderConfirm

    // Placeholder shows BEFORE item at toIndex in the original array.
    // After splice(fromIndex,1) all indices > fromIndex shift down by 1,
    // so the gap is now at toIndex-1 when dragging forward.
    const actualTo = fromIndex < toIndex ? toIndex - 1 : toIndex

    const imgs = [...(productImages[productId] ?? [])]
    const [moved] = imgs.splice(fromIndex, 1)
    if (!moved) { setReorderConfirm(null); return }
    imgs.splice(actualTo, 0, moved)
    setReorderBusy(true)
    setProductImages(p => ({ ...p, [productId]: imgs }))

    try {
      await fetch('/api/shopify/reorder-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, imageId: moved.id, position: actualTo + 1 }),
      })
    } finally {
      setReorderBusy(false)
      setReorderConfirm(null)
    }
  }

  async function commitDelete(productId: string, imgId: string) {
    const key = `${productId}:${imgId}`
    setDeleting(d => ({ ...d, [key]: true }))
    try {
      await fetch('/api/shopify/delete-image', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, imageId: imgId }),
      })
    } finally {
      setDeleting(d => { const n = { ...d }; delete n[key]; return n })
    }
  }

  function initiateDelete(productId: string, imgId: string) {
    const img = productImages[productId]?.find(i => i.id === imgId)
    if (!img) return

    setProductImages(p => ({ ...p, [productId]: (p[productId] ?? []).filter(i => i.id !== imgId) }))
    setUploadStates(s => { const n = { ...s }; delete n[productId]; return n })

    const toastId = `${productId}:${imgId}:${Date.now()}`
    const timer = setTimeout(() => {
      commitDelete(productId, imgId)
      setUndoToasts(t => t.filter(x => x.id !== toastId))
    }, 10000)

    setUndoToasts(t => [...t, { id: toastId, productId, img, timer }])
  }

  function undoDelete(toastId: string) {
    const toast = undoToasts.find(t => t.id === toastId)
    if (!toast) return
    clearTimeout(toast.timer)
    setProductImages(p => ({
      ...p,
      [toast.productId]: [...(p[toast.productId] ?? []), toast.img],
    }))
    setUndoToasts(t => t.filter(x => x.id !== toastId))
  }

  function toggleBulkMode(productId: string) {
    setBulkMode(m => ({ ...m, [productId]: !m[productId] }))
    setSelectedIds(s => ({ ...s, [productId]: new Set() }))
  }

  function toggleSelect(productId: string, imgId: string) {
    setSelectedIds(s => {
      const set = new Set(s[productId] ?? [])
      if (set.has(imgId)) set.delete(imgId)
      else set.add(imgId)
      return { ...s, [productId]: set }
    })
  }

  // Show confirm dialog before bulk deleting
  function requestBulkDelete(productId: string) {
    const count = selectedIds[productId]?.size ?? 0
    if (!count) return
    const product = products.find(p => p.id === productId)
    setBulkDeleteConfirm({ productId, count, productTitle: product?.title ?? '' })
  }

  function confirmBulkDelete() {
    if (!bulkDeleteConfirm) return
    const { productId } = bulkDeleteConfirm
    const ids = selectedIds[productId]
    if (ids?.size) {
      for (const imgId of ids) initiateDelete(productId, imgId)
    }
    setSelectedIds(s => ({ ...s, [productId]: new Set() }))
    setBulkMode(m => ({ ...m, [productId]: false }))
    setBulkDeleteConfirm(null)
  }

  const hasResults = products.length > 0
  const uploadCount = uploadConfirm?.files.length ?? 0
  const reorderTo = reorderConfirm
    ? (reorderConfirm.fromIndex < reorderConfirm.toIndex ? reorderConfirm.toIndex - 1 : reorderConfirm.toIndex)
    : 0
  const runProduct = uploadRun ? products.find(p => p.id === uploadRun.productId) : null
  const activeUploadItem = uploadItems.find(i => i.status === 'active')

  return (
    <>
      {/* §7.1 — Upload batch confirmation */}
      <ConfirmDialog
        open={!!uploadConfirm}
        title={`Upload ${uploadCount} image${uploadCount !== 1 ? 's' : ''} to Shopify?`}
        message={`This writes to the LIVE ${brand.label} store.`}
        details={uploadConfirm ? [
          `${uploadCount} image${uploadCount !== 1 ? 's' : ''}`,
          `Product: ${uploadConfirm.productTitle || uploadConfirm.productId}`,
          `Store: ${brand.storeDomain}`,
          'Auto-converted to WebP (max 100 KB each)',
        ] : undefined}
        confirmLabel={`Upload ${uploadCount} image${uploadCount !== 1 ? 's' : ''}`}
        onConfirm={confirmUpload}
        onCancel={() => setUploadConfirm(null)}
      />

      {/* §7.1 — Single image delete confirmation */}
      <ConfirmDialog
        open={!!deleteConfirm}
        title="Delete image from Shopify?"
        message={`This removes the image from the LIVE ${brand.label} store.`}
        details={deleteConfirm ? [
          `Product: ${deleteConfirm.productTitle}`,
          `Store: ${brand.storeDomain}`,
          '10s undo window after confirm',
        ] : undefined}
        confirmLabel="Delete image"
        danger
        onConfirm={() => {
          if (!deleteConfirm) return
          initiateDelete(deleteConfirm.productId, deleteConfirm.imgId)
          setDeleteConfirm(null)
        }}
        onCancel={() => setDeleteConfirm(null)}
      />

      {/* §7.1 — Bulk delete confirmation */}
      <ConfirmDialog
        open={!!bulkDeleteConfirm}
        title={`Delete ${bulkDeleteConfirm?.count ?? 0} image${(bulkDeleteConfirm?.count ?? 0) !== 1 ? 's' : ''} from Shopify?`}
        message={`This removes the selected images from the LIVE ${brand.label} store.`}
        details={bulkDeleteConfirm ? [
          `${bulkDeleteConfirm.count} image${bulkDeleteConfirm.count !== 1 ? 's' : ''}`,
          `Product: ${bulkDeleteConfirm.productTitle}`,
          `Store: ${brand.storeDomain}`,
          'Each has a 10s undo window',
        ] : undefined}
        confirmLabel={`Delete ${bulkDeleteConfirm?.count ?? 0}`}
        danger
        onConfirm={confirmBulkDelete}
        onCancel={() => setBulkDeleteConfirm(null)}
      />

      {/* §7.1 — Reorder apply confirmation */}
      <ConfirmDialog
        open={!!reorderConfirm}
        title="Apply new image order?"
        message={`This reorders images on the LIVE ${brand.label} store.`}
        details={reorderConfirm ? [
          `Product: ${reorderConfirm.productTitle}`,
          `Position ${reorderConfirm.fromIndex + 1} → ${reorderTo + 1}`,
          `Store: ${brand.storeDomain}`,
        ] : undefined}
        confirmLabel="Apply reorder"
        loading={reorderBusy}
        onConfirm={confirmReorder}
        onCancel={() => setReorderConfirm(null)}
      />

      {/* §7.2 — Batched upload progress */}
      <ProgressOverlay
        open={!!uploadRun}
        title={runProduct ? `Uploading images — ${runProduct.title}` : 'Uploading images'}
        current={uploadRun ? (uploadStates[uploadRun.productId]?.count ?? 0) : 0}
        total={uploadRun?.total ?? 0}
        phase={activeUploadItem ? `Uploading ${activeUploadItem.label}` : undefined}
        items={uploadItems}
        startedAt={uploadRun?.startedAt}
      />

      {/* Lightbox */}
      <AnimatePresence>
        {lightbox && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Image preview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 flex items-center justify-center p-4"
            style={{
              zIndex: 'var(--z-modal)' as unknown as number,
              background: 'color-mix(in srgb, var(--bg-base) 88%, transparent)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
            }}
            onClick={() => setLightbox(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <motion.img
              variants={fadeScale}
              initial="hidden"
              animate="visible"
              src={lightbox}
              alt=""
              className="rounded-xl object-contain"
              style={{ maxWidth: '92vw', maxHeight: '88vh', boxShadow: 'var(--shadow-xl)' }}
              onClick={e => e.stopPropagation()}
            />
            <button
              className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full cursor-pointer transition hover:opacity-80"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-primary)',
                color: 'var(--text-primary)',
                boxShadow: 'var(--shadow-sm)',
              }}
              onClick={() => setLightbox(null)}
              aria-label="Close"
            >
              <IconX size={16} />
            </button>
            <p className="absolute bottom-5 microlabel" aria-hidden="true">Press Esc to close</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Undo toast stack */}
      <div
        className="fixed bottom-4 sm:bottom-6 right-3 sm:right-6 left-3 sm:left-auto flex flex-col gap-2 pointer-events-none"
        style={{ zIndex: 'var(--z-overlay)' as unknown as number }}
      >
        <AnimatePresence initial={false}>
          {undoToasts.map(toast => (
            <motion.div
              key={toast.id}
              variants={listItem}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, y: 8, transition: { duration: 0.18 } }}
              className="panel flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 relative overflow-hidden pointer-events-auto"
              style={{ minWidth: '180px', boxShadow: 'var(--shadow-md)' }}
            >
              <IconTrash size={14} style={{ color: 'var(--text-tertiary)' }} className="flex-shrink-0" />
              <span className="text-xs sm:text-sm flex-1" style={{ color: 'var(--text-primary)' }}>Image deleted</span>
              <button
                onClick={() => undoDelete(toast.id)}
                className="text-xs sm:text-sm font-semibold transition hover:opacity-70 flex-shrink-0 cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                Undo
              </button>
              {/* 10s countdown rail (transform-only animation) */}
              <motion.div
                className="absolute bottom-0 left-0 h-[2px] w-full"
                style={{ background: 'var(--accent)', transformOrigin: 'left' }}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 10, ease: 'linear' }}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="space-y-5">
        {/* Multi-Filter Search */}
        <motion.section variants={fadeUp} initial="hidden" animate="visible" className="panel panel-hud p-3 sm:p-5">
          <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-4">
            <div
              className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-ring)', color: 'var(--accent-text)' }}
            >
              <IconImage size={16} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-semibold text-xs sm:text-base" style={{ color: 'var(--text-primary)' }}>Product Images</h2>
              <p className="microlabel mt-0.5">Search · tag · title · status</p>
            </div>
          </div>

          <div className="space-y-2 sm:space-y-3">
            {filters.map((rule) => (
              <div key={rule.id} className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
                <div className="flex gap-1.5 sm:gap-2">
                  <select
                    value={rule.field}
                    onChange={e => updateRule(rule.id, { field: e.target.value as FilterField })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-[10px] border text-xs sm:text-sm min-h-[44px]"
                    style={selectStyle}
                  >
                    {FIELDS.map(f => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>

                  <select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as FilterOperator })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-[10px] border text-xs sm:text-sm min-h-[44px]"
                    style={selectStyle}
                  >
                    {OPERATORS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>

                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="sm:hidden p-2 rounded-lg hover:opacity-80 transition cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--error-text)', background: 'var(--error-bg)' }}
                      title="Remove rule"
                      aria-label="Remove rule"
                    >
                      <IconX size={14} />
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5 sm:gap-2 flex-1">
                  <input
                    type="text"
                    value={rule.value}
                    onChange={e => updateRule(rule.id, { value: e.target.value })}
                    placeholder="Keywords..."
                    className="input flex-1"
                    onKeyDown={e => { if (e.key === 'Enter') search() }}
                  />

                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="hidden sm:flex p-2.5 rounded-lg hover:opacity-80 transition items-center justify-center cursor-pointer"
                      style={{ color: 'var(--error-text)' }}
                      title="Remove rule"
                      aria-label="Remove rule"
                    >
                      <IconX size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3 mt-3 sm:mt-4">
            <button
              onClick={addRule}
              className="btn-ghost text-xs sm:text-sm flex items-center justify-center gap-1.5"
              style={{ color: 'var(--accent-text)' }}
            >
              <IconPlus size={14} /> Add rule
            </button>
            <button
              onClick={search}
              disabled={searching}
              className="btn-primary w-full sm:w-auto text-xs sm:text-sm flex items-center justify-center gap-2"
            >
              {searching && <span className="spin inline-flex"><IconLoader size={14} /></span>}
              {searching ? 'Searching…' : 'Search'}
            </button>
          </div>

          {searchError && (
            <div className="tag tag-error mt-2 sm:mt-3">
              <IconAlert size={12} className="flex-shrink-0" />
              <span>{searchError}</span>
            </div>
          )}

          {!hasResults && !searching && (
            <button
              onClick={loadRecentProducts}
              className="microlabel mt-2 sm:mt-3 flex items-center gap-1 transition hover:opacity-70 cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              Show recent <IconArrowRight size={12} />
            </button>
          )}

          <HelpTips tips={HELP_TIPS} />
        </motion.section>

        {/* Loading skeletons — shaped like the product cards */}
        {searching && (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="panel overflow-hidden">
                <div className="px-2 sm:px-4 py-2 sm:py-3 flex items-center gap-2 sm:gap-3 border-b" style={{ borderColor: 'var(--border-soft)' }}>
                  <div className="skeleton w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex-shrink-0" />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="skeleton h-3 w-3/4" />
                    <div className="skeleton h-2.5 w-1/2" />
                  </div>
                </div>
                <div className="p-2 sm:p-4 space-y-2">
                  <div className="flex gap-1.5">
                    <div className="skeleton w-16 h-16 sm:w-24 sm:h-24 rounded-lg" />
                    <div className="skeleton w-16 h-16 sm:w-24 sm:h-24 rounded-lg" />
                  </div>
                  <div className="skeleton h-[70px] rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Product grid */}
        {!searching && hasResults && (
          <motion.div
            variants={stagger(0.05)}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4"
          >
            {products.map(p => (
              <motion.div key={p.id} variants={fadeUp} whileHover={{ y: -2 }} transition={spring} className="min-w-0 h-full">
                <ProductImageCard
                  product={p}
                  state={uploadStates[p.id]}
                  existingImages={productImages[p.id] ?? []}
                  deletingIds={deleting}
                  productId={p.id}
                  bulkMode={bulkMode[p.id] ?? false}
                  selectedImgIds={selectedIds[p.id] ?? new Set()}
                  onDropZone={e => onDropZone(p.id, e)}
                  onFilePick={e => onFilePick(p.id, e)}
                  onImageClick={url => setLightbox(url)}
                  onDragStartImage={i => onDragStartImage(p.id, i)}
                  onDragEndImage={onDragEndImage}
                  onDropImage={i => onDropImage(p.id, i)}
                  onDeleteImage={imgId => setDeleteConfirm({ productId: p.id, imgId, productTitle: p.title })}
                  onToggleBulkMode={() => toggleBulkMode(p.id)}
                  onToggleSelect={imgId => toggleSelect(p.id, imgId)}
                  onBulkDelete={() => requestBulkDelete(p.id)}
                />
              </motion.div>
            ))}
          </motion.div>
        )}

        {/* Empty state */}
        {!hasResults && !searching && filters.some(f => f.value.trim()) && (
          <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            className="panel flex flex-col items-center gap-2 text-center py-12 px-4"
          >
            <IconSearch size={26} style={{ color: 'var(--text-tertiary)' }} />
            <p className="microlabel">No matches</p>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No products found matching your filters
            </p>
          </motion.div>
        )}
      </div>
    </>
  )
}

function ProductImageCard({
  product, state, existingImages, deletingIds, productId,
  bulkMode, selectedImgIds,
  onDropZone, onFilePick, onImageClick,
  onDragStartImage, onDragEndImage, onDropImage, onDeleteImage,
  onToggleBulkMode, onToggleSelect, onBulkDelete,
}: {
  product: Product
  state?: UploadState
  existingImages: ProductImage[]
  deletingIds: Record<string, boolean>
  productId: string
  bulkMode: boolean
  selectedImgIds: Set<string>
  onDropZone: (e: React.DragEvent) => void
  onFilePick: (e: React.ChangeEvent<HTMLInputElement>) => void
  onImageClick: (url: string) => void
  onDragStartImage: (index: number) => void
  onDragEndImage: () => void
  onDropImage: (toIndex: number) => void
  onDeleteImage: (imageId: string) => void
  onToggleBulkMode: () => void
  onToggleSelect: (imgId: string) => void
  onBulkDelete: () => void
}) {
  const inputId = `file-${product.id}`
  const isDone = state?.status === 'done'
  const isUploading = state?.status === 'uploading'
  const isError = state?.status === 'error'
  const [dragOver, setDragOver] = useState<number | null>(null)
  const [draggingFrom, setDraggingFrom] = useState<number | null>(null)
  const selectedCount = selectedImgIds.size

  // Refs for touch drag (avoids stale closure in non-passive listener)
  const imagesContainerRef = useRef<HTMLDivElement>(null)
  const touchStateRef = useRef<{ fromIndex: number } | null>(null)
  const dragOverRef = useRef<number | null>(null)
  const bulkModeRef = useRef(bulkMode)
  const callbacksRef = useRef({ onDragStartImage, onDragEndImage, onDropImage })
  const existingImagesRef = useRef(existingImages)
  const deletingIdsRef = useRef(deletingIds)

  // Keep refs in sync with latest props
  useLayoutEffect(() => {
    bulkModeRef.current = bulkMode
    callbacksRef.current = { onDragStartImage, onDragEndImage, onDropImage }
    existingImagesRef.current = existingImages
    deletingIdsRef.current = deletingIds
  })

  // Touch drag: non-passive listeners attached directly to avoid browser passive-listener restriction
  useEffect(() => {
    const container = imagesContainerRef.current
    if (!container) return

    function getIndexFromPoint(x: number, y: number): number {
      const el = document.elementFromPoint(x, y)
      const wrapper = el?.closest('[data-drag-index]')
      if (!wrapper) return -1
      return parseInt(wrapper.getAttribute('data-drag-index') ?? '-1')
    }

    function onTouchStart(e: TouchEvent) {
      if (bulkModeRef.current) return
      const touch = e.touches[0]
      const idx = getIndexFromPoint(touch.clientX, touch.clientY)
      if (idx < 0) return
      const img = existingImagesRef.current[idx]
      if (!img || deletingIdsRef.current[`${productId}:${img.id}`]) return
      touchStateRef.current = { fromIndex: idx }
      dragOverRef.current = null
      setDraggingFrom(idx)
      callbacksRef.current.onDragStartImage(idx)
    }

    let rafId: number | null = null
    function onTouchMove(e: TouchEvent) {
      if (!touchStateRef.current) return
      e.preventDefault() // must be non-passive to work
      const touch = e.touches[0]
      const x = touch.clientX
      const y = touch.clientY
      if (rafId !== null) return
      rafId = requestAnimationFrame(() => {
        rafId = null
        const idx = getIndexFromPoint(x, y)
        if (idx >= 0 && idx !== dragOverRef.current) {
          dragOverRef.current = idx
          setDragOver(idx)
        }
      })
    }

    function onTouchEnd() {
      if (!touchStateRef.current) return
      const fromIndex = touchStateRef.current.fromIndex
      const toIndex = dragOverRef.current
      touchStateRef.current = null
      dragOverRef.current = null
      if (toIndex !== null && toIndex !== fromIndex) {
        callbacksRef.current.onDropImage(toIndex)
      }
      callbacksRef.current.onDragEndImage()
      setDraggingFrom(null)
      setDragOver(null)
    }

    container.addEventListener('touchstart', onTouchStart, { passive: true })
    container.addEventListener('touchmove', onTouchMove, { passive: false })
    container.addEventListener('touchend', onTouchEnd, { passive: true })
    container.addEventListener('touchcancel', onTouchEnd, { passive: true })

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      container.removeEventListener('touchstart', onTouchStart)
      container.removeEventListener('touchmove', onTouchMove)
      container.removeEventListener('touchend', onTouchEnd)
      container.removeEventListener('touchcancel', onTouchEnd)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]) // Only re-attach if productId changes; callbacks/state accessed via refs

  return (
    <div className="panel overflow-hidden flex flex-col h-full">
      {/* Product header */}
      <div className="px-2 sm:px-4 py-2 sm:py-3 border-b flex items-center gap-2 sm:gap-3" style={{ borderColor: 'var(--border-soft)' }}>
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt={product.title} className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg object-cover flex-shrink-0" />
        ) : (
          <div
            className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background: 'var(--bg-muted)', color: 'var(--text-tertiary)' }}
          >
            <IconImage size={16} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{product.title}</p>
          <p className="mono-num text-[10px] sm:text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{product.handle}</p>
        </div>
        {existingImages.length > 0 && (
          <button
            onClick={onToggleBulkMode}
            className="flex-shrink-0 text-[10px] sm:text-xs font-medium px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md border transition hover:opacity-80 cursor-pointer"
            style={bulkMode
              ? { background: 'var(--accent)', color: 'var(--on-accent)', borderColor: 'var(--accent)' }
              : { background: 'var(--bg-muted)', color: 'var(--text-secondary)', borderColor: 'var(--border-mid)' }
            }
          >
            {bulkMode ? 'Done' : 'Select'}
          </button>
        )}
      </div>

      {/* Bulk action bar */}
      {bulkMode && (
        <div className="px-2 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between border-b" style={{ borderColor: 'var(--border-soft)', background: 'var(--accent-soft)' }}>
          <span className="mono-num text-[10px] sm:text-xs font-medium" style={{ color: 'var(--text-mid)' }}>
            {selectedCount} selected
          </span>
          {selectedCount > 0 && (
            <button
              onClick={onBulkDelete}
              className="mono-num text-[10px] sm:text-xs font-semibold px-2 sm:px-3 py-0.5 sm:py-1 rounded-md transition hover:opacity-85 active:scale-95 cursor-pointer flex items-center gap-1"
              style={{ background: 'var(--error-mid)', color: 'var(--sidebar-text)' }}
            >
              <IconTrash size={11} /> Delete {selectedCount}
            </button>
          )}
        </div>
      )}

      {/* Empty gallery state */}
      {existingImages.length === 0 && (
        <div
          className="mx-2 sm:mx-4 mt-2 sm:mt-3 rounded-lg px-2 sm:px-4 py-2 sm:py-3 flex flex-col items-center gap-1 text-center"
          style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-soft)' }}
        >
          <IconImage size={16} style={{ color: 'var(--text-tertiary)' }} />
          <p className="microlabel">No images yet</p>
          <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>Drop files below to upload.</p>
        </div>
      )}

      {existingImages.length > 0 && (
        <div className="px-2 sm:px-4 pt-2 sm:pt-3 pb-1">
          <p className="microlabel mb-1.5 sm:mb-2">
            <span className="mono-num">{existingImages.length}</span> image{existingImages.length !== 1 ? 's' : ''} · {bulkMode ? 'tap to select' : 'drag to reorder'}
          </p>
          {/* Images flex container — touch listeners attached via ref */}
          <div
            ref={imagesContainerRef}
            className="flex flex-wrap gap-1 sm:gap-1.5"
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(null) }}
          >
            <AnimatePresence initial={false}>
              {existingImages.map((img, i) => {
                const isDeleting = deletingIds[`${productId}:${img.id}`]
                const isSelected = selectedImgIds.has(img.id)
                const isDragSource = draggingFrom === i
                const showPlaceholder = draggingFrom !== null && dragOver === i && draggingFrom !== i
                return (
                  <Fragment key={img.gid}>
                    {/* Drag-reorder placeholder slot */}
                    {showPlaceholder && (
                      <div
                        className="w-16 h-16 sm:w-28 sm:h-28 rounded-md sm:rounded-lg border-2 border-dashed flex-shrink-0 flex items-center justify-center"
                        style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}
                        onDragOver={e => e.preventDefault()}
                        onDrop={e => { e.preventDefault(); setDragOver(null); onDropImage(i) }}
                      >
                        <span className="mono-num text-sm sm:text-xl font-bold pointer-events-none" style={{ color: 'var(--accent-text)' }}>
                          {draggingFrom !== null ? (draggingFrom < i ? i : i + 1) : ''}
                        </span>
                      </div>
                    )}
                    <motion.div
                      variants={fadeScale}
                      initial="hidden"
                      animate="visible"
                      exit="hidden"
                      className="flex-shrink-0"
                    >
                      <div
                        data-drag-index={i}
                        data-deleting={isDeleting ? 'true' : undefined}
                        draggable={!isDeleting && !bulkMode}
                        onDragStart={() => { onDragStartImage(i); setDraggingFrom(i) }}
                        onDragEnd={() => { onDragEndImage(); setDraggingFrom(null); setDragOver(null) }}
                        onDragOver={e => { e.preventDefault(); setDragOver(prev => prev === i ? prev : i) }}
                        onDrop={e => { e.preventDefault(); setDragOver(null); onDropImage(i) }}
                        onClick={() => { if (bulkMode) onToggleSelect(img.id) }}
                        onContextMenu={e => e.preventDefault()}
                        className={`relative group ${bulkMode ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
                        style={{
                          outline: !bulkMode && dragOver === i && !isDragSource ? '2px solid var(--accent)' : '2px solid transparent',
                          borderRadius: '8px',
                          transition: 'outline 0.1s, opacity 0.15s',
                          opacity: isDeleting ? 0.4 : isDragSource ? 0.35 : 1,
                          touchAction: bulkMode ? 'auto' : 'none',
                          userSelect: 'none',
                          WebkitUserSelect: 'none',
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.url}
                          alt=""
                          className="w-16 h-16 sm:w-28 sm:h-28 rounded-md sm:rounded-lg object-cover select-none cursor-pointer"
                          onClick={e => { if (bulkMode) return; e.stopPropagation(); onImageClick(img.url) }}
                          onContextMenu={e => e.preventDefault()}
                          draggable={false}
                          style={{ WebkitTouchCallout: 'none', pointerEvents: bulkMode ? 'none' : 'auto' }}
                        />

                        {/* Position badge (normal mode only) */}
                        {!bulkMode && (
                          <span
                            className="mono-num absolute top-0.5 left-0.5 sm:top-1 sm:left-1 text-[8px] sm:text-[10px] font-bold w-4 h-4 sm:w-5 sm:h-5 flex items-center justify-center rounded-full pointer-events-none"
                            style={{ background: 'var(--sidebar-bg)', color: 'var(--sidebar-text)' }}
                          >
                            {i + 1}
                          </span>
                        )}

                        {/* Bulk mode: selection overlay */}
                        {bulkMode && (
                          <div
                            className="absolute inset-0 rounded-md sm:rounded-lg flex items-center justify-center transition-colors pointer-events-none"
                            style={{
                              background: isSelected
                                ? 'color-mix(in srgb, var(--accent) 45%, transparent)'
                                : 'color-mix(in srgb, var(--sidebar-bg) 22%, transparent)',
                            }}
                          >
                            <div
                              className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center transition-all"
                              style={{
                                borderColor: 'var(--sidebar-text)',
                                background: isSelected ? 'var(--accent)' : 'color-mix(in srgb, var(--sidebar-text) 20%, transparent)',
                                color: 'var(--on-accent)',
                              }}
                            >
                              {isSelected && <IconCheck size={12} strokeWidth={3} />}
                            </div>
                          </div>
                        )}

                        {/* Delete button — always visible, z-10 above zoom overlay */}
                        {!bulkMode && (
                          <button
                            onClick={e => { e.stopPropagation(); onDeleteImage(img.id) }}
                            disabled={isDeleting}
                            className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 z-10 w-5 h-5 sm:w-7 sm:h-7 flex items-center justify-center rounded-full transition hover:scale-110 active:scale-95 cursor-pointer"
                            style={{ background: 'var(--error-mid)', color: 'var(--sidebar-text)', boxShadow: 'var(--shadow-sm)' }}
                            title="Delete image"
                            aria-label="Delete image"
                          >
                            <IconX size={10} />
                          </button>
                        )}

                        {/* Desktop zoom overlay */}
                        {!bulkMode && (
                          <div
                            className="absolute inset-0 rounded-md sm:rounded-lg hidden md:flex opacity-0 group-hover:opacity-100 items-center justify-center transition-opacity pointer-events-none"
                            style={{ background: 'color-mix(in srgb, var(--sidebar-bg) 32%, transparent)' }}
                          >
                            <IconSearch size={16} style={{ color: 'var(--sidebar-text)' }} />
                          </div>
                        )}
                      </div>
                    </motion.div>
                  </Fragment>
                )
              })}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Drop zone for new uploads */}
      <label
        htmlFor={inputId}
        onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
        onDrop={onDropZone}
        className="block cursor-pointer transition-all flex-1 p-2 sm:p-4"
      >
        <div
          className="panel-hud spotlight relative rounded-lg sm:rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 sm:gap-2 transition-all h-full"
          style={{
            borderColor: isDone
              ? 'color-mix(in srgb, var(--success-mid) 45%, transparent)'
              : isError
              ? 'color-mix(in srgb, var(--error-mid) 45%, transparent)'
              : 'var(--border-mid)',
            background: isDone ? 'var(--success-bg)' : isError ? 'var(--error-bg)' : 'var(--bg-muted)',
            minHeight: '70px',
          }}
        >
          <span
            className={isUploading ? 'spin inline-flex' : 'inline-flex'}
            style={{
              color: isUploading
                ? 'var(--accent-text)'
                : isDone
                ? 'var(--success-text)'
                : isError
                ? 'var(--error-text)'
                : 'var(--text-tertiary)',
            }}
          >
            {isUploading ? <IconLoader size={20} /> : isDone ? <IconCheck size={20} /> : isError ? <IconAlert size={20} /> : <IconUpload size={20} />}
          </span>
          <p
            className={`text-[10px] sm:text-xs text-center font-medium px-2 ${isUploading || isDone ? 'mono-num' : ''}`}
            style={{ color: 'var(--text-tertiary)' }}
          >
            {isUploading
              ? `Uploading ${state.count}/${state.total ?? '?'}…`
              : isDone
              ? `${state.count} uploaded`
              : isError
              ? state.error
              : 'Drop images or tap'}
          </p>
        </div>
        <input id={inputId} type="file" multiple accept="image/*" className="hidden" onChange={onFilePick} />
      </label>

      {/* Status bar */}
      {state && (
        <div
          className="px-2 sm:px-4 py-1.5 sm:py-2 text-[10px] sm:text-xs font-medium border-t flex items-center gap-1.5 mono-num"
          style={{
            borderColor: 'var(--border-soft)',
            color: isDone ? 'var(--success-text)' : isError ? 'var(--error-text)' : 'var(--text-tertiary)',
            background: isDone ? 'var(--success-bg)' : isError ? 'var(--error-bg)' : 'var(--bg-muted)',
          }}
        >
          {isUploading && (
            <>
              <span className="spin inline-flex"><IconLoader size={11} /></span>
              <span>Uploading {state.count}/{state.total ?? '?'}…</span>
            </>
          )}
          {isDone && (
            <>
              <IconCheck size={11} className="flex-shrink-0" />
              <span>{state.count} added</span>
            </>
          )}
          {isError && (
            <>
              <IconAlert size={11} className="flex-shrink-0" />
              <span className="truncate">Error: {state.error}</span>
            </>
          )}
        </div>
      )}
    </div>
  )
}

async function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

async function convertToWebP(file: File, maxBytes = 100 * 1024): Promise<{ blob: Blob; filename: string }> {
  const webpName = file.name.replace(/\.[^.]+$/, '.webp')
  const toBlob = (canvas: HTMLCanvasElement, q: number) =>
    new Promise<Blob>(res => canvas.toBlob(b => res(b!), 'image/webp', q))

  function drawToCanvas(bitmap: ImageBitmap, maxDim: number): HTMLCanvasElement {
    let { width, height } = bitmap
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height)
      width  = Math.round(width  * ratio)
      height = Math.round(height * ratio)
    }
    const canvas = document.createElement('canvas')
    canvas.width  = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
    return canvas
  }

  const bitmap = await createImageBitmap(file)
  // Draw all sizes upfront while bitmap is open
  const canvases: [HTMLCanvasElement, number][] = [
    [drawToCanvas(bitmap, 2000), 0.5],
    [drawToCanvas(bitmap, 1200), 0.4],
    [drawToCanvas(bitmap, 800),  0.3],
  ]
  bitmap.close()

  for (const [canvas, minQ] of canvases) {
    for (let q = 0.85; q >= minQ; q = Math.round((q - 0.05) * 100) / 100) {
      const blob = await toBlob(canvas, q)
      if (blob.size <= maxBytes) return { blob, filename: webpName }
    }
  }

  // Absolute fallback: 800px at lowest quality
  const blob = await toBlob(canvases[2][0], 0.3)
  return { blob, filename: webpName }
}
