'use client'

import { useState, useCallback, useRef, useEffect, useLayoutEffect, Fragment } from 'react'
import HelpTips from '@/components/ui/HelpTips'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'

const HELP_TIPS = [
  { icon: '🔍', text: 'Use filters to search products by tag, title, status, or vendor.' },
  { icon: '🖼️', text: 'Hold and drag thumbnails to reorder them (works on mobile too).' },
  { icon: '🔍', text: 'Click any thumbnail to view it full-screen. Press Esc to close.' },
  { icon: '🗑️', text: 'Click × to delete. You have 10 seconds to Undo before it commits to Shopify.' },
  { icon: '☑️', text: 'Click "Select" to enter bulk-delete mode — tick multiple images, then delete them all.' },
  { icon: '📁', text: 'Drop new images into the dashed zone (or click to browse) to upload them to Shopify.' },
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
  sku?: string
}

interface UploadState {
  status: 'idle' | 'uploading' | 'done' | 'error'
  count: number
  total?: number
  error?: string
}

interface DeleteConfirm { productId: string; imgId: string; productTitle: string }
interface BulkDeleteConfirm { productId: string; count: number; productTitle: string }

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
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm | null>(null)
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState<BulkDeleteConfirm | null>(null)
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

  return (
    <>
      {/* Single image delete confirmation modal */}
      {deleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => setDeleteConfirm(null)}
        >
          <div
            className="rounded-xl sm:rounded-2xl border p-4 sm:p-6 w-full max-w-xs sm:max-w-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 8px 40px rgba(0,0,0,0.35)' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4"
              style={{ background: 'rgba(220,38,38,0.1)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 sm:w-6 sm:h-6">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </div>
            <h3 className="text-center font-bold text-sm sm:text-base mb-1" style={{ color: 'var(--text)' }}>Delete image?</h3>
            <p className="text-center text-[10px] sm:text-xs mb-1 truncate px-2" style={{ color: 'var(--text2)' }}>{deleteConfirm.productTitle}</p>
            <p className="text-center text-[10px] sm:text-xs mb-4 sm:mb-5" style={{ color: 'var(--text3)' }}>
              10s to undo after confirm.
            </p>
            <div className="flex gap-2 sm:gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-semibold border transition hover:opacity-80"
                style={{ borderColor: 'var(--border2)', color: 'var(--text2)', background: 'var(--surface2)' }}
              >
                Cancel
              </button>
              <button
                onClick={() => { initiateDelete(deleteConfirm.productId, deleteConfirm.imgId); setDeleteConfirm(null) }}
                className="flex-1 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-semibold text-white transition hover:opacity-80"
                style={{ background: '#dc2626' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk delete confirmation modal */}
      {bulkDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => setBulkDeleteConfirm(null)}
        >
          <div
            className="rounded-xl sm:rounded-2xl border p-4 sm:p-6 w-full max-w-xs sm:max-w-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 8px 40px rgba(0,0,0,0.35)' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4"
              style={{ background: 'rgba(220,38,38,0.1)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 sm:w-6 sm:h-6">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </div>
            <h3 className="text-center font-bold text-sm sm:text-base mb-1" style={{ color: 'var(--text)' }}>
              Delete {bulkDeleteConfirm.count} image{bulkDeleteConfirm.count !== 1 ? 's' : ''}?
            </h3>
            <p className="text-center text-[10px] sm:text-xs mb-1 truncate px-2" style={{ color: 'var(--text2)' }}>{bulkDeleteConfirm.productTitle}</p>
            <p className="text-center text-[10px] sm:text-xs mb-4 sm:mb-5" style={{ color: 'var(--text3)' }}>
              Each has 10s undo window.
            </p>
            <div className="flex gap-2 sm:gap-3">
              <button
                onClick={() => setBulkDeleteConfirm(null)}
                className="flex-1 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-semibold border transition hover:opacity-80"
                style={{ borderColor: 'var(--border2)', color: 'var(--text2)', background: 'var(--surface2)' }}
              >
                Cancel
              </button>
              <button
                onClick={confirmBulkDelete}
                className="flex-1 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-semibold text-white transition hover:opacity-80"
                style={{ background: '#dc2626' }}
              >
                Delete {bulkDeleteConfirm.count}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename-to-SKU confirmation */}
      {renameConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => setRenameConfirm(null)}
        >
          <div
            className="rounded-xl sm:rounded-2xl border p-4 sm:p-6 w-full max-w-xs sm:max-w-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 8px 40px rgba(0,0,0,0.35)' }}
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-center font-bold text-sm sm:text-base mb-1" style={{ color: 'var(--text)' }}>Rename {renameConfirm.count} image{renameConfirm.count !== 1 ? 's' : ''}?</h3>
            <p className="text-center text-[10px] sm:text-xs mb-1 truncate px-2" style={{ color: 'var(--text2)' }}>{renameConfirm.title}</p>
            <p className="text-center text-[11px] sm:text-xs mb-4 sm:mb-5" style={{ color: 'var(--text3)' }}>
              Renames to <span className="font-semibold" style={{ color: 'var(--text2)' }}>{renameConfirm.sku}_1 … {renameConfirm.sku}_{renameConfirm.count}</span> in their current order. Writes to Shopify.
            </p>
            <div className="flex gap-2 sm:gap-3">
              <button
                onClick={() => setRenameConfirm(null)}
                className="flex-1 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-semibold border transition hover:opacity-80"
                style={{ borderColor: 'var(--border2)', color: 'var(--text2)', background: 'var(--surface2)' }}
              >
                Cancel
              </button>
              <button
                onClick={confirmRename}
                className="flex-1 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-semibold transition hover:opacity-90"
                style={{ background: 'var(--accent)', color: '#fff' }}
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.88)' }}
          onClick={() => setLightbox(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightbox}
            alt=""
            className="rounded-xl object-contain"
            style={{ maxWidth: '92vw', maxHeight: '88vh' }}
            onClick={e => e.stopPropagation()}
          />
          <button
            className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full text-white text-xl font-bold"
            style={{ background: 'rgba(255,255,255,0.18)' }}
            onClick={() => setLightbox(null)}
            aria-label="Close"
          >×</button>
          <p className="absolute bottom-5 text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Press Esc to close</p>
        </div>
      )}

      {/* Undo toast stack */}
      {undoToasts.length > 0 && (
        <div className="fixed bottom-4 sm:bottom-6 right-3 sm:right-6 left-3 sm:left-auto z-50 flex flex-col gap-2 pointer-events-none">
          {undoToasts.map(toast => (
            <div
              key={toast.id}
              className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg sm:rounded-xl border relative overflow-hidden animate-in pointer-events-auto"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-md)', minWidth: '180px' }}
            >
              <span className="text-xs sm:text-sm flex-1" style={{ color: 'var(--text)' }}>Image deleted</span>
              <button
                onClick={() => undoDelete(toast.id)}
                className="text-xs sm:text-sm font-bold transition hover:opacity-70 flex-shrink-0"
                style={{ color: 'var(--accent)' }}
              >
                Undo
              </button>
              <div
                className="absolute bottom-0 left-0 h-[2px] sm:h-[3px]"
                style={{ background: 'var(--accent)', width: '100%', animation: 'countdown 10s linear forwards' }}
              />
            </div>
          ))}
        </div>
      )}

      <div className="space-y-5">
        {/* Multi-Filter Search */}
        <div className="rounded-xl sm:rounded-2xl border p-3 sm:p-5" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
          <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-4">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl flex items-center justify-center text-sm sm:text-lg flex-shrink-0"
              style={{ background: 'rgba(180,83,9,0.1)', border: '1px solid rgba(180,83,9,0.2)' }}>
              🖼️
            </div>
            <div>
              <h2 className="font-bold text-xs sm:text-base" style={{ color: 'var(--text)' }}>Product Images</h2>
              <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text3)' }}>Search by tag, title, status</p>
            </div>
          </div>

          <div className="space-y-2 sm:space-y-3">
            {filters.map((rule) => (
              <div key={rule.id} className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
                <div className="flex gap-1.5 sm:gap-2">
                  <select
                    value={rule.field}
                    onChange={e => updateRule(rule.id, { field: e.target.value as FilterField })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {FIELDS.map(f => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>

                  <select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as FilterOperator })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {OPERATORS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>

                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="sm:hidden p-2 rounded-lg hover:opacity-80 transition"
                      style={{ color: 'var(--error)', background: 'rgba(239,68,68,0.1)' }}
                      title="Remove rule"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5 sm:gap-2 flex-1">
                  <input
                    type="text"
                    value={rule.value}
                    onChange={e => updateRule(rule.id, { value: e.target.value })}
                    placeholder="Keywords..."
                    className="flex-1 px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    onKeyDown={e => { if (e.key === 'Enter') search() }}
                  />

                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="hidden sm:flex p-2.5 rounded-lg hover:opacity-80 transition items-center justify-center"
                      style={{ color: 'var(--error)' }}
                      title="Remove rule"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3 mt-3 sm:mt-4">
            <button onClick={addRule} className="text-xs sm:text-sm font-medium text-center sm:text-left" style={{ color: 'var(--accent)' }}>
              + Add Rule
            </button>
            <button
              onClick={search}
              disabled={searching}
              className="w-full sm:w-auto px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition"
              style={{ background: 'var(--accent)', color: '#fff', opacity: searching ? 0.6 : 1 }}
            >
              {searching ? 'Searching...' : 'Search'}
            </button>
          </div>

          {searchError && (
            <div className="mt-2 sm:mt-3 px-3 sm:px-4 py-2 sm:py-3 rounded-lg text-xs sm:text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>
              {searchError}
            </div>
          )}

          {!hasResults && !searching && (
            <button
              onClick={loadRecentProducts}
              className="mt-2 sm:mt-3 text-[10px] sm:text-xs font-medium transition hover:opacity-70"
              style={{ color: 'var(--accent)' }}
            >
              Show recent →
            </button>
          )}

          <HelpTips tips={HELP_TIPS} />
        </div>

        {/* Product grid */}
        {hasResults && (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
            {products.map(p => (
              <ProductImageCard
                key={p.id}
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
                onRename={() => requestRename(p)}
                canRename={!!p.sku && (productImages[p.id]?.length ?? 0) > 0}
                renameBusy={renaming[p.id] ?? false}
                renameStatus={renameResult[p.id]}
              />
            ))}
          </div>
        )}

        {!hasResults && !searching && filters.some(f => f.value.trim()) && (
          <div className="text-center py-12" style={{ color: 'var(--text3)' }}>
            <p className="text-4xl mb-3">🔍</p>
            <p className="text-sm">No products found matching your filters</p>
          </div>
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
  onRename, canRename, renameBusy, renameStatus,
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
  onRename: () => void
  canRename: boolean
  renameBusy: boolean
  renameStatus?: 'ok' | string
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
    <div className="rounded-xl sm:rounded-2xl border overflow-hidden flex flex-col" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
      {/* Product header */}
      <div className="px-2 sm:px-4 py-2 sm:py-3 border-b flex items-center gap-2 sm:gap-3" style={{ borderColor: 'var(--border)' }}>
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt={product.title} className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg object-cover flex-shrink-0" />
        ) : (
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface2)' }}>
            <span className="text-sm sm:text-lg">📦</span>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{product.title}</p>
          <p className="text-[10px] sm:text-xs truncate" style={{ color: 'var(--text3)' }}>{product.handle}</p>
        </div>
        {canRename && !bulkMode && (
          <button
            onClick={onRename}
            disabled={renameBusy}
            title={`Rename all images to ${product.sku}_1…`}
            className="flex-shrink-0 text-[10px] sm:text-xs font-medium px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-lg border transition hover:opacity-80 disabled:opacity-50"
            style={renameStatus === 'ok'
              ? { background: 'rgba(5,150,105,0.12)', color: '#059669', borderColor: 'rgba(5,150,105,0.3)' }
              : { background: 'var(--surface2)', color: 'var(--text3)', borderColor: 'var(--border2)' }
            }
          >
            {renameBusy ? 'Renaming…' : renameStatus === 'ok' ? '✓ Renamed' : 'Rename → SKU'}
          </button>
        )}
        {existingImages.length > 0 && (
          <button
            onClick={onToggleBulkMode}
            className="flex-shrink-0 text-[10px] sm:text-xs font-medium px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-lg border transition hover:opacity-80"
            style={bulkMode
              ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' }
              : { background: 'var(--surface2)', color: 'var(--text3)', borderColor: 'var(--border2)' }
            }
          >
            {bulkMode ? 'Done' : 'Select'}
          </button>
        )}
      </div>

      {/* Bulk action bar */}
      {bulkMode && (
        <div className="px-2 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)', background: 'var(--accent-soft)' }}>
          <span className="text-[10px] sm:text-xs font-medium" style={{ color: 'var(--text2)' }}>
            {selectedCount} selected
          </span>
          {selectedCount > 0 && (
            <button
              onClick={onBulkDelete}
              className="text-[10px] sm:text-xs font-semibold px-2 sm:px-3 py-0.5 sm:py-1 rounded-lg text-white transition hover:opacity-80 active:scale-95"
              style={{ background: '#dc2626' }}
            >
              Delete {selectedCount}
            </button>
          )}
        </div>
      )}

      {/* Existing images gallery */}
      {existingImages.length === 0 && (
        <div className="mx-2 sm:mx-4 mt-2 sm:mt-3 rounded-lg sm:rounded-xl px-2 sm:px-4 py-2 sm:py-3 text-center" style={{ background: 'var(--surface2)' }}>
          <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text3)' }}>No images yet — drop files below.</p>
        </div>
      )}

      {existingImages.length > 0 && (
        <div className="px-2 sm:px-4 pt-2 sm:pt-3 pb-1">
          <p className="text-[10px] sm:text-xs font-medium mb-1.5 sm:mb-2" style={{ color: 'var(--text3)' }}>
            {existingImages.length} image{existingImages.length !== 1 ? 's' : ''} · {bulkMode ? 'tap to select' : 'drag to reorder'}
          </p>
          {/* Images flex container — touch listeners attached via ref */}
          <div
            ref={imagesContainerRef}
            className="flex flex-wrap gap-1 sm:gap-1.5"
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(null) }}
          >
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
                      <span className="text-sm sm:text-xl font-bold pointer-events-none" style={{ color: 'var(--accent)' }}>
                        {draggingFrom !== null ? (draggingFrom < i ? i : i + 1) : ''}
                      </span>
                    </div>
                  )}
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
                      className="w-16 h-16 sm:w-28 sm:h-28 rounded-md sm:rounded-lg object-contain select-none cursor-pointer"
                      onClick={e => { if (bulkMode) return; e.stopPropagation(); onImageClick(img.url) }}
                      onContextMenu={e => e.preventDefault()}
                      draggable={false}
                      style={{ WebkitTouchCallout: 'none', pointerEvents: bulkMode ? 'none' : 'auto', background: 'var(--surface2)' }}
                    />

                    {/* Position badge (normal mode only) */}
                    {!bulkMode && (
                      <span
                        className="absolute top-0.5 left-0.5 sm:top-1 sm:left-1 text-[8px] sm:text-[10px] font-bold w-4 h-4 sm:w-5 sm:h-5 flex items-center justify-center rounded-full pointer-events-none"
                        style={{ background: 'rgba(0,0,0,0.55)', color: '#fff' }}
                      >
                        {i + 1}
                      </span>
                    )}

                    {/* Bulk mode: selection overlay */}
                    {bulkMode && (
                      <div
                        className="absolute inset-0 rounded-md sm:rounded-lg flex items-center justify-center transition-colors pointer-events-none"
                        style={{ background: isSelected ? 'rgba(99,102,241,0.45)' : 'rgba(0,0,0,0.18)' }}
                      >
                        <div
                          className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center transition-all"
                          style={{
                            borderColor: '#fff',
                            background: isSelected ? 'var(--accent)' : 'rgba(255,255,255,0.2)',
                          }}
                        >
                          {isSelected && (
                            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5 sm:w-3 sm:h-3">
                              <path d="M20 6L9 17l-5-5"/>
                            </svg>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Delete button — always visible, z-10 above zoom overlay */}
                    {!bulkMode && (
                      <button
                        onClick={e => { e.stopPropagation(); onDeleteImage(img.id) }}
                        disabled={isDeleting}
                        className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 z-10 w-5 h-5 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-xs sm:text-sm font-bold leading-none transition hover:scale-110 active:scale-95"
                        style={{ background: '#ef4444', color: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }}
                        title="Delete image"
                      >×</button>
                    )}

                    {/* Desktop zoom overlay */}
                    {!bulkMode && (
                      <div
                        className="absolute inset-0 rounded-md sm:rounded-lg hidden md:flex opacity-0 group-hover:opacity-100 items-center justify-center transition-opacity pointer-events-none"
                        style={{ background: 'rgba(0,0,0,0.28)' }}
                      >
                        <span className="text-white text-sm">🔍</span>
                      </div>
                    )}
                  </div>
                </Fragment>
              )
            })}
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
          className="rounded-lg sm:rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 sm:gap-2 transition-all"
          style={{
            borderColor: isDone ? 'rgba(5,150,105,0.4)' : isError ? 'rgba(220,38,38,0.4)' : 'var(--border2)',
            background: isDone ? 'rgba(5,150,105,0.05)' : isError ? 'rgba(220,38,38,0.05)' : 'var(--surface2)',
            minHeight: '70px',
          }}
        >
          <span className="text-lg sm:text-2xl">{isUploading ? '⏳' : isDone ? '✅' : isError ? '❌' : '📁'}</span>
          <p className="text-[10px] sm:text-xs text-center font-medium px-2" style={{ color: 'var(--text3)' }}>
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
          className="px-2 sm:px-4 py-1.5 sm:py-2 text-[10px] sm:text-xs font-medium border-t"
          style={{
            borderColor: 'var(--border)',
            color: isDone ? '#059669' : isError ? '#dc2626' : 'var(--text3)',
            background: isDone ? 'rgba(5,150,105,0.06)' : isError ? 'rgba(220,38,38,0.06)' : 'var(--surface2)',
          }}
        >
          {isUploading && `Uploading ${state.count}/${state.total ?? '?'}…`}
          {isDone && `✓ ${state.count} added`}
          {isError && `Error: ${state.error}`}
        </div>
      )}
    </div>
  )
}
