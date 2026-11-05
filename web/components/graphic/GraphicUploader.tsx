'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { EmptyState, Skeleton } from '@/components/ui'
import { PageHero, StickyTabs } from '@/components/kit'
import '@/components/g2/g2.css'
import { useToast } from '@/components/ui/Toast'
import ActivityTimeline from './ActivityTimeline'
import { emitActivity } from './activity-feed'
import ImageSearchBar, { type FilterRule } from './ImageSearchBar'
import { cdnImg } from '@/lib/cdn'
import ImageGrid from './ImageGrid'
import RenameDialog from './RenameDialog'
import DeleteConfirm from './DeleteConfirm'
import Lightbox from './Lightbox'
import type { Product, ProductImage, UploadState } from './types'
import { Search, ImageIcon, ZoomIn, Trash2, CheckSquare, Folder } from 'lucide-react'

const HELP_TIPS = [
  { icon: <Search className="w-4 h-4" />, text: 'Use filters to search products by tag, title, status, or vendor.' },
  { icon: <ImageIcon className="w-4 h-4" />, text: 'Drag thumbnails or use their arrow buttons to reorder images.' },
  { icon: <ZoomIn className="w-4 h-4" />, text: 'Click any thumbnail to view it full-screen. Press Esc to close.' },
  { icon: <Trash2 className="w-4 h-4" />, text: 'Click × to delete. You have 10 seconds to Undo before it commits to Shopify.' },
  { icon: <CheckSquare className="w-4 h-4" />, text: 'Click "Select" to enter bulk-delete mode. Choose multiple images, then delete them together.' },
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
  const toast = useToast()
  const [view, setView] = useState<'images' | 'activity'>('images')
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
  // Product lookup for callbacks with stale closures (handleFiles, delete timers).
  const productsRef = useRef(products)
  productsRef.current = products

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
          // Instant local echo for the Activity tab (mirrors the server log row).
          const product = productsRef.current.find(p => p.id === productId)
          emitActivity({
            action: 'added',
            productHandle: product?.handle ?? productId,
            productTitle: product?.title,
            details: `Added "${filename}"`,
            count: 1,
            imageUrl: typeof data.src === 'string' && data.src ? data.src : undefined,
          })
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
      if (res.ok) {
        // Instant local echo for the Activity tab (mirrors the server log row).
        const product = productsRef.current.find(p => p.id === productId)
        const renamed = Number(json.renamed) || 0
        emitActivity({
          action: 'renamed',
          productHandle: product?.handle ?? productId,
          productTitle: product?.title ?? title,
          details: `Renamed ${renamed} image(s) → ${sku}_1…${sku}_${renamed}`,
          count: renamed,
        })
      }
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

    const fromPos = fromIndex + 1
    const toPos = actualTo + 1
    // srcHint/fromPos are optional log hints — the API works without them.
    const res = await fetch('/api/shopify/reorder-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, imageId: moved.id, position: toPos, srcHint: moved.url, fromPos }),
    })
    const product = productsRef.current.find(p => p.id === productId)
    if (res.ok) {
      // Instant local echo for the Activity tab (mirrors the server log row).
      emitActivity({
        action: 'reordered',
        productHandle: product?.handle ?? productId,
        productTitle: product?.title,
        details: `Moved image #${fromPos} → #${toPos}`,
        count: 1,
        imageUrl: moved.url,
        fromPos,
        toPos,
      })
      toast.show(`Image moved #${fromPos} → #${toPos} — ${product?.title ?? 'product'}`, { tone: 'success' })
    } else {
      toast.show(`Reorder failed — ${product?.title ?? 'product'}`, { tone: 'error' })
    }
  }

  async function commitDelete(productId: string, imgId: string, img?: ProductImage) {
    const key = `${productId}:${imgId}`
    setDeleting(d => ({ ...d, [key]: true }))
    try {
      const res = await fetch('/api/shopify/delete-image', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, imageId: imgId }),
      })
      if (res.ok) {
        // Instant local echo for the Activity tab (mirrors the server log row).
        const product = productsRef.current.find(p => p.id === productId)
        const deletedName = img?.url ? (img.url.split('/').pop() ?? '').split('?')[0] : imgId
        emitActivity({
          action: 'deleted',
          productHandle: product?.handle ?? productId,
          productTitle: product?.title,
          details: `Deleted 1 image (${deletedName})`,
          count: 1,
          imageUrl: img?.url,
        })
      }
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
      commitDelete(productId, imgId, img)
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
  const filterSummary = filters.filter(f => f.value.trim()).map(f => `${f.field.replace('_', ' ')} ${f.value.trim()}`).join(' · ')

  // Hero art: the first four real images of the first product on screen, in order, with their
  // real file names — the order + rename this page manages. Nothing loaded yet → no art.
  const heroProduct = products.find(p => (productImages[p.id]?.length ?? 0) >= 2)
  const heroImgs = heroProduct ? (productImages[heroProduct.id] ?? []).slice(0, 4) : []
  const fileStem = (url: string) => (url.split('/').pop() ?? '').split('?')[0].replace(/\.[a-z0-9]+$/i, '')
  const heroStrip = heroProduct ? (
    <div className="ml-auto w-full max-w-[420px]" role="img"
      aria-label={`${heroProduct.title}: its first ${heroImgs.length} images in order — ${heroImgs.map(i => fileStem(i.url)).join(', ')}`}>
      <div className="relative grid grid-cols-4 gap-[6px] pt-[22px]">
        {heroImgs.map((img, i) => (
          <div key={img.gid} className="flex min-w-0 flex-col items-start gap-1.5" style={{ transform: i === 1 ? 'translateY(-14px)' : undefined }}>
            <span className="relative block w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cdnImg(img.url, 96)} alt="" className="g2-photo aspect-[3/4] w-full" style={i === 1 ? { borderColor: '#F0C61E', boxShadow: '0 22px 34px -18px rgba(140,90,43,.75)' } : undefined} />
              <span className="absolute left-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#161513] px-1 text-[11px] font-semibold text-[#FFFDF9]">{i + 1}</span>
            </span>
            <span className="g2-lbl max-w-full truncate !text-[9.5px]">{fileStem(img.url)}</span>
          </div>
        ))}
        {heroImgs.length >= 3 && (
          <svg viewBox="0 0 100 20" className="pointer-events-none absolute left-[12%] top-0 h-[22px] w-[30%]" fill="none" aria-hidden="true">
            <path className="k-draw" pathLength={1} d="M4 18 C 30 0, 70 0, 94 14" stroke="var(--k-sand)" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        )}
      </div>
    </div>
  ) : undefined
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
                className="text-xs sm:text-sm font-semibold transition hover:opacity-70 active:scale-[0.97] flex-shrink-0"
                style={{ color: 'var(--text-link)' }}
              >
                Undo
              </button>
              <span
                className="cmf-countdown-bar absolute bottom-0 left-0 h-[2px] sm:h-[3px]"
                style={{ background: 'var(--brand-primary)' }}
              />
            </div>
          ))}
        </div>
      )}

      <div className="space-y-6">
        <PageHero
          glyph="image"
          kicker="Catalog · Product images"
          title="Product images"
          text="Find products, drag their images into order, rename them to the SKU, add or remove. Every change is logged in Activity with who made it."
          art={heroStrip}
        />

        {/* Images | Activity view toggle */}
        <StickyTabs
          label="Images tabs"
          items={[
            { id: 'images', label: hasResults ? `Images · ${products.length} product${products.length === 1 ? '' : 's'}` : 'Images' },
            { id: 'activity', label: 'Activity' },
          ]}
          value={view}
          onChange={id => setView(id as 'images' | 'activity')}
        />

        {view === 'activity' ? (
          <ActivityTimeline />
        ) : (
        <>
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

        {/* Product grid */}
        {hasResults && (
          <div className="flex flex-wrap items-center gap-x-[10px] gap-y-1">
            <span className="k-cap">{products.length} product{products.length === 1 ? '' : 's'}{filterSummary ? ` · ${filterSummary}` : ''}</span>
            <span className="h-px min-w-6 flex-1 bg-[var(--k-line-3)]" aria-hidden="true" />
            <span className="text-[12.5px] text-[var(--k-mute)]">Drag to reorder, or focus an image for controls</span>
          </div>
        )}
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
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} height="13rem" borderRadius="0.75rem" className="w-full" />
            ))}
          </div>
        )}

        {!hasResults && !searching && filters.some(f => f.value.trim()) && (
          <EmptyState
            icon={
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10 mx-auto" style={{ color: 'var(--text3)' }} aria-hidden="true">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            }
            title="No products found"
            hint="No products match your filters"
          />
        )}
        </>
        )}
      </div>
    </>
  )
}
