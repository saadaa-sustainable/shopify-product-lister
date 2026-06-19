'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { EmptyState, Skeleton } from '@/components/ui'
import ImageSearchBar, { type FilterRule } from './ImageSearchBar'
import ImageGrid from './ImageGrid'
import RenameDialog from './RenameDialog'
import DeleteConfirm from './DeleteConfirm'
import Lightbox from './Lightbox'
import type { Product, ProductImage, UploadState } from './types'
import { Search, ImageIcon, ZoomIn, Trash2, CheckSquare, Folder } from 'lucide-react'

const HELP_TIPS = [
  { icon: <Search className="w-4 h-4" />, text: 'Use filters to search products by tag, title, status, or vendor.' },
  { icon: <ImageIcon className="w-4 h-4" />, text: 'Hold and drag thumbnails to reorder them (works on mobile too).' },
  { icon: <ZoomIn className="w-4 h-4" />, text: 'Click any thumbnail to view it full-screen. Press Esc to close.' },
  { icon: <Trash2 className="w-4 h-4" />, text: 'Click × to delete. You have 10 seconds to Undo before it commits to Shopify.' },
  { icon: <CheckSquare className="w-4 h-4" />, text: 'Click "Select" to enter bulk-delete mode — tick multiple images, then delete them all.' },
  { icon: <Folder className="w-4 h-4" />, text: 'Drop new images into the dashed zone (or click to browse) to upload them to Shopify.' },
]

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

interface DeleteConfirmState { productId: string; imgId: string; productTitle: string }
interface BulkDeleteConfirmState { productId: string; count: number; productTitle: string }

interface UndoToast {
  id: string
  productId: string
  img: ProductImage
  timer: ReturnType<typeof setTimeout>
}

export default function GraphicUploader() {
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
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState | null>(null)
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState<BulkDeleteConfirmState | null>(null)
  const [undoToasts, setUndoToasts] = useState<UndoToast[]>([])
  const [bulkMode, setBulkMode] = useState<Record<string, boolean>>({})
  const [selectedIds, setSelectedIds] = useState<Record<string, Set<string>>>({})
  const [renameConfirm, setRenameConfirm] = useState<{ productId: string; sku: string; count: number; title: string } | null>(null)
  const [renaming, setRenaming] = useState<Record<string, boolean>>({})
  const [renameResult, setRenameResult] = useState<Record<string, 'ok' | string>>({})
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

  const handleFiles = useCallback(async (productId: string, files: File[], sku?: string, startIndex = 0) => {
    const imageFiles = files.filter(f => f.type.startsWith('image/'))
    if (!imageFiles.length) return

    setUploadStates(s => ({ ...s, [productId]: { status: 'uploading', count: 0, total: imageFiles.length } }))
    let uploaded = 0

    for (let i = 0; i < imageFiles.length; i++) {
      const file = imageFiles[i]
      try {
        const { blob, filename: webpName } = await convertToWebP(file)
        const base64 = await fileToBase64(blob)
        // Name uploads after the product's base SKU: <SKU>_<n>.webp (e.g. SDCFDBL_1).
        const filename = sku ? `${sku}_${startIndex + i + 1}.webp` : webpName
        const res = await fetch('/api/shopify/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId, attachment: base64, filename }),
        })
        if (res.ok) {
          uploaded++
          setUploadStates(s => ({ ...s, [productId]: { ...s[productId], count: uploaded } }))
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
          setUploadStates(s => ({ ...s, [productId]: { status: 'error', count: uploaded, total: imageFiles.length, error: String(err.error) } }))
          return
        }
      } catch (e) {
        setUploadStates(s => ({ ...s, [productId]: { status: 'error', count: uploaded, total: imageFiles.length, error: String(e) } }))
        return
      }
    }

    setUploadStates(s => ({ ...s, [productId]: { status: 'done', count: uploaded, total: imageFiles.length } }))
  }, [])

  function onFilePick(productId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (files.length) {
      const product = products.find(p => p.id === productId)
      handleFiles(productId, files, product?.sku, productImages[productId]?.length ?? 0)
    }
    e.target.value = ''
  }

  function onDropZone(productId: string, e: React.DragEvent) {
    e.preventDefault()
    if (dragFrom.current) return
    const files = Array.from(e.dataTransfer.files)
    const product = products.find(p => p.id === productId)
    handleFiles(productId, files, product?.sku, productImages[productId]?.length ?? 0)
  }

  function requestRename(p: Product) {
    const count = productImages[p.id]?.length ?? 0
    if (!p.sku || !count) return
    setRenameConfirm({ productId: p.id, sku: p.sku, count, title: p.title })
  }
  async function confirmRename() {
    if (!renameConfirm) return
    const { productId, sku, title } = renameConfirm
    setRenameConfirm(null)
    setRenaming(s => ({ ...s, [productId]: true }))
    try {
      const res = await fetch('/api/shopify/rename-product-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, sku, productTitle: title }),
      })
      const json = await res.json()
      setRenameResult(r => ({ ...r, [productId]: res.ok ? 'ok' : (json.error || 'Failed') }))
    } catch (e) {
      setRenameResult(r => ({ ...r, [productId]: e instanceof Error ? e.message : 'Failed' }))
    } finally {
      setRenaming(s => ({ ...s, [productId]: false }))
    }
  }

  function onDragStartImage(productId: string, index: number) {
    dragFrom.current = { productId, index }
  }

  function onDragEndImage() {
    dragFrom.current = null
  }

  async function onDropImage(productId: string, toIndex: number) {
    if (!dragFrom.current || dragFrom.current.productId !== productId) return
    const fromIndex = dragFrom.current.index
    if (fromIndex === toIndex) return

    // Placeholder shows BEFORE item at toIndex in the original array.
    // After splice(fromIndex,1) all indices > fromIndex shift down by 1,
    // so the gap is now at toIndex-1 when dragging forward.
    const actualTo = fromIndex < toIndex ? toIndex - 1 : toIndex

    const imgs = [...(productImages[productId] ?? [])]
    const [moved] = imgs.splice(fromIndex, 1)
    imgs.splice(actualTo, 0, moved)
    setProductImages(p => ({ ...p, [productId]: imgs }))

    await fetch('/api/shopify/reorder-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, imageId: moved.id, position: actualTo + 1 }),
    })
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

  // Show confirm modal before bulk deleting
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
  const canRename = (p: Product) => !!p.sku && (productImages[p.id]?.length ?? 0) > 0

  return (
    <>
      {/* Single image delete confirmation modal */}
      <DeleteConfirm
        open={!!deleteConfirm}
        count={1}
        productTitle={deleteConfirm?.productTitle ?? ''}
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={() => { if (deleteConfirm) initiateDelete(deleteConfirm.productId, deleteConfirm.imgId); setDeleteConfirm(null) }}
      />

      {/* Bulk delete confirmation modal */}
      <DeleteConfirm
        open={!!bulkDeleteConfirm}
        count={bulkDeleteConfirm?.count ?? 0}
        productTitle={bulkDeleteConfirm?.productTitle ?? ''}
        onCancel={() => setBulkDeleteConfirm(null)}
        onConfirm={confirmBulkDelete}
      />

      {/* Rename-to-SKU confirmation */}
      <RenameDialog
        open={!!renameConfirm}
        sku={renameConfirm?.sku ?? ''}
        count={renameConfirm?.count ?? 0}
        title={renameConfirm?.title ?? ''}
        onCancel={() => setRenameConfirm(null)}
        onConfirm={confirmRename}
      />

      {/* Lightbox */}
      <Lightbox url={lightbox} onClose={() => setLightbox(null)} />

      {/* Undo toast stack — bespoke 10s countdown bar, identical restore behavior */}
      {undoToasts.length > 0 && (
        <div className="fixed bottom-4 sm:bottom-6 right-3 sm:right-6 left-3 sm:left-auto z-50 flex flex-col gap-2 pointer-events-none" aria-live="polite">
          {undoToasts.map(toast => (
            <div
              key={toast.id}
              className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border relative overflow-hidden animate-slide-up pointer-events-auto"
              style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-md)', minWidth: '180px' }}
            >
              <span className="text-xs sm:text-sm flex-1" style={{ color: 'var(--text)' }}>Image deleted</span>
              <button
                onClick={() => undoDelete(toast.id)}
                className="text-xs sm:text-sm font-bold transition hover:opacity-70 active:scale-[0.97] flex-shrink-0"
                style={{ color: 'var(--text-link)' }}
              >
                Undo
              </button>
              <span
                className="cmf-countdown-bar absolute bottom-0 left-0 h-[2px] sm:h-[3px]"
                style={{ background: 'var(--accent)' }}
              />
            </div>
          ))}
        </div>
      )}

      {/* Bento — search/filter rail + results main area. Desktop: a 3-col grid
          with search as a tall side rail and results as the wide main panel;
          stacks to single column on mobile. Behavior unchanged — sections are
          only rearranged into tiles. */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 items-start">
        {/* Search/filter tile — side rail on desktop. ImageSearchBar already
            renders its own card surface, so we hand it the bento cell directly
            and add the shared hover-lift. */}
        <div className="lg:col-span-1 lg:sticky lg:top-4 transition-transform duration-200 hover:-translate-y-1">
          {/* Multi-Filter Search */}
          <ImageSearchBar
            filters={filters}
            searching={searching}
            searchError={searchError}
            hasResults={hasResults}
            helpTips={HELP_TIPS}
            onAddRule={addRule}
            onRemoveRule={removeRule}
            onUpdateRule={updateRule}
            onSearch={search}
            onLoadRecent={loadRecentProducts}
          />
        </div>

        {/* Results main area — wide tile spanning the remaining columns. */}
        <div className="lg:col-span-2 min-w-0 space-y-5">
          {/* Product grid */}
          {hasResults && (
            <ImageGrid
              products={products}
              uploadStates={uploadStates}
              productImages={productImages}
              deleting={deleting}
              bulkMode={bulkMode}
              selectedIds={selectedIds}
              renaming={renaming}
              renameResult={renameResult}
              onDropZone={onDropZone}
              onFilePick={onFilePick}
              onImageClick={url => setLightbox(url)}
              onDragStartImage={onDragStartImage}
              onDragEndImage={onDragEndImage}
              onDropImage={onDropImage}
              onDeleteImage={(p, imgId) => setDeleteConfirm({ productId: p.id, imgId, productTitle: p.title })}
              onToggleBulkMode={toggleBulkMode}
              onToggleSelect={toggleSelect}
              onBulkDelete={requestBulkDelete}
              onRename={requestRename}
              canRename={canRename}
            />
          )}

          {/* Searching, no results yet — skeleton grid (presentational) */}
          {searching && !hasResults && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} height="10rem" borderRadius="0.75rem" className="w-full" />
              ))}
            </div>
          )}

          {!hasResults && !searching && filters.some(f => f.value.trim()) && (
            <div className="solid-card p-6 sm:p-8">
              <EmptyState
                icon={
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10 mx-auto" style={{ color: 'var(--text3)' }} aria-hidden="true">
                    <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                }
                title="No products found"
                hint="No products match your filters"
              />
            </div>
          )}

          {/* Idle main-area placeholder — gives the bento a balanced second
              column before any search runs. Presentational only. */}
          {!hasResults && !searching && !filters.some(f => f.value.trim()) && (
            <div
              className="solid-card hidden lg:flex flex-col items-center justify-center text-center p-8 min-h-[280px]"
              aria-hidden="true"
            >
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
                style={{ background: 'var(--accent-warm-tint)', border: '1px solid var(--border-warm)' }}
              >
                <ImageIcon className="w-7 h-7" style={{ color: 'var(--text-primary)' }} />
              </div>
              <p className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>Your images appear here</p>
              <p className="text-xs mt-1 max-w-[36ch]" style={{ color: 'var(--text-tertiary)' }}>
                Search by tag, title, or status to load products, then drop images to upload, reorder, and rename them.
              </p>
              <div className="grid grid-cols-3 gap-1.5 mt-5 w-28">
                {Array.from({ length: 9 }).map((_, i) => (
                  <span key={i} className="aspect-square rounded-md" style={{ background: 'var(--bg-muted)' }} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
