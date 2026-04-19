'use client'

import { useState, useCallback, useRef } from 'react'
import HelpTips from '@/components/ui/HelpTips'

const HELP_TIPS = [
  { icon: '🔍', text: 'Search for a product by name. Click "Show recent products" to browse the latest.' },
  { icon: '🖼️', text: 'Each card shows existing Shopify images with position numbers. Drag thumbnails to reorder them.' },
  { icon: '🔍', text: 'Click any thumbnail to view it full-screen.' },
  { icon: '🗑️', text: 'Click × on any image to permanently delete it from Shopify.' },
  { icon: '📁', text: 'Drop new images into the dashed zone (or click to browse) to upload them to Shopify.' },
  { icon: '✅', text: 'Uploaded images appear instantly in the gallery — no page refresh needed.' },
]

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
  error?: string
}

interface DeleteConfirm { productId: string; imgId: string; productTitle: string }

export default function GraphicUploader() {
  const [query, setQuery] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [searching, setSearching] = useState(false)
  const [uploadStates, setUploadStates] = useState<Record<string, UploadState>>({})
  const [productImages, setProductImages] = useState<Record<string, ProductImage[]>>({})
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Record<string, boolean>>({})
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm | null>(null)
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dragFrom = useRef<{ productId: string; index: number } | null>(null)

  async function search(q: string) {
    setSearching(true)
    try {
      const res = await fetch(`/api/shopify/products?q=${encodeURIComponent(q)}`)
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

  function handleQueryChange(q: string) {
    setQuery(q)
    if (searchTimeout.current) clearTimeout(searchTimeout.current)
    searchTimeout.current = setTimeout(() => search(q), 400)
  }

  const handleFiles = useCallback(async (productId: string, files: File[]) => {
    const imageFiles = files.filter(f => f.type.startsWith('image/'))
    if (!imageFiles.length) return

    setUploadStates(s => ({ ...s, [productId]: { status: 'uploading', count: 0 } }))
    let uploaded = 0

    for (const file of imageFiles) {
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
          setUploadStates(s => ({ ...s, [productId]: { status: 'error', count: uploaded, error: String(err.error) } }))
          return
        }
      } catch (e) {
        setUploadStates(s => ({ ...s, [productId]: { status: 'error', count: uploaded, error: String(e) } }))
        return
      }
    }

    setUploadStates(s => ({ ...s, [productId]: { status: 'done', count: uploaded } }))
  }, [])

  function onFilePick(productId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (files.length) handleFiles(productId, files)
    e.target.value = ''
  }

  function onDropZone(productId: string, e: React.DragEvent) {
    e.preventDefault()
    if (dragFrom.current) return // image reorder drag, not file drop
    const files = Array.from(e.dataTransfer.files)
    handleFiles(productId, files)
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

    const imgs = [...(productImages[productId] ?? [])]
    const [moved] = imgs.splice(fromIndex, 1)
    imgs.splice(toIndex, 0, moved)
    setProductImages(p => ({ ...p, [productId]: imgs }))

    await fetch('/api/shopify/reorder-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, imageId: moved.id, position: toIndex + 1 }),
    })
  }

  async function deleteImage(productId: string, imgId: string) {
    const key = `${productId}:${imgId}`
    setDeleting(d => ({ ...d, [key]: true }))
    try {
      await fetch('/api/shopify/delete-image', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, imageId: imgId }),
      })
      setProductImages(p => ({ ...p, [productId]: (p[productId] ?? []).filter(img => img.id !== imgId) }))
    } finally {
      setDeleting(d => { const n = { ...d }; delete n[key]; return n })
    }
  }

  const hasResults = products.length > 0

  return (
    <>
      {/* Delete confirmation modal */}
      {deleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => setDeleteConfirm(null)}
        >
          <div
            className="rounded-2xl border p-6 w-full max-w-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 8px 40px rgba(0,0,0,0.35)' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto mb-4"
              style={{ background: 'rgba(220,38,38,0.1)' }}>🗑️</div>
            <h3 className="text-center font-bold text-base mb-1" style={{ color: 'var(--text)' }}>Delete this image?</h3>
            <p className="text-center text-xs mb-1" style={{ color: 'var(--text2)' }}>{deleteConfirm.productTitle}</p>
            <p className="text-center text-xs mb-5" style={{ color: 'var(--text3)' }}>
              This permanently removes the image from Shopify and cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition hover:opacity-80"
                style={{ borderColor: 'var(--border2)', color: 'var(--text2)', background: 'var(--surface2)' }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  deleteImage(deleteConfirm.productId, deleteConfirm.imgId)
                  setDeleteConfirm(null)
                }}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white transition hover:opacity-80"
                style={{ background: '#dc2626' }}
              >
                Yes, delete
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
          >
            ×
          </button>
        </div>
      )}

      <div className="max-w-5xl mx-auto space-y-5">
        {/* Search */}
        <div className="rounded-2xl border p-5" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
              style={{ background: 'rgba(180,83,9,0.1)', border: '1px solid rgba(180,83,9,0.2)' }}>
              🖼️
            </div>
            <div>
              <h2 className="font-bold text-sm md:text-base" style={{ color: 'var(--text)' }}>Product Image Upload</h2>
              <p className="text-xs" style={{ color: 'var(--text3)' }}>Search for a product, view existing images, and drop new ones to upload</p>
            </div>
          </div>

          <div className="mt-4 relative">
            <input
              type="text"
              value={query}
              onChange={e => handleQueryChange(e.target.value)}
              placeholder="Search products by name…"
              className="w-full px-4 py-3 rounded-xl border text-sm transition-all"
              style={{ background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text)' }}
              onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-soft)' }}
              onBlur={e => { e.target.style.borderColor = 'var(--border2)'; e.target.style.boxShadow = 'none' }}
            />
            {searching && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }} />
              </div>
            )}
          </div>

          {!hasResults && !searching && query.length === 0 && (
            <button
              onClick={() => search('')}
              className="mt-3 text-xs font-medium transition hover:opacity-70"
              style={{ color: 'var(--accent)' }}
            >
              Show recent products →
            </button>
          )}

          <HelpTips tips={HELP_TIPS} />
        </div>

        {/* Product grid */}
        {hasResults && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {products.map(p => (
              <ProductImageCard
                key={p.id}
                product={p}
                state={uploadStates[p.id]}
                existingImages={productImages[p.id] ?? []}
                deletingIds={deleting}
                productId={p.id}
                onDropZone={e => onDropZone(p.id, e)}
                onFilePick={e => onFilePick(p.id, e)}
                onImageClick={url => setLightbox(url)}
                onDragStartImage={(i) => onDragStartImage(p.id, i)}
                onDragEndImage={onDragEndImage}
                onDropImage={(i) => onDropImage(p.id, i)}
                onDeleteImage={(imgId) => setDeleteConfirm({ productId: p.id, imgId, productTitle: p.title })}
              />
            ))}
          </div>
        )}

        {!hasResults && !searching && query.length > 0 && (
          <div className="text-center py-12" style={{ color: 'var(--text3)' }}>
            <p className="text-4xl mb-3">🔍</p>
            <p className="text-sm">No products found for &ldquo;{query}&rdquo;</p>
          </div>
        )}
      </div>
    </>
  )
}

function ProductImageCard({
  product, state, existingImages, deletingIds, productId,
  onDropZone, onFilePick, onImageClick,
  onDragStartImage, onDragEndImage, onDropImage, onDeleteImage,
}: {
  product: Product
  state?: UploadState
  existingImages: ProductImage[]
  deletingIds: Record<string, boolean>
  productId: string
  onDropZone: (e: React.DragEvent) => void
  onFilePick: (e: React.ChangeEvent<HTMLInputElement>) => void
  onImageClick: (url: string) => void
  onDragStartImage: (index: number) => void
  onDragEndImage: () => void
  onDropImage: (toIndex: number) => void
  onDeleteImage: (imageId: string) => void
}) {
  const inputId = `file-${product.id}`
  const isDone = state?.status === 'done'
  const isUploading = state?.status === 'uploading'
  const isError = state?.status === 'error'
  const [dragOver, setDragOver] = useState<number | null>(null)

  return (
    <div className="rounded-2xl border overflow-hidden flex flex-col" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
      {/* Product header */}
      <div className="px-4 py-3 border-b flex items-center gap-3" style={{ borderColor: 'var(--border)' }}>
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt={product.title} className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
        ) : (
          <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface2)' }}>
            <span className="text-lg">📦</span>
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{product.title}</p>
          <p className="text-xs truncate" style={{ color: 'var(--text3)' }}>{product.handle}</p>
        </div>
      </div>

      {/* Existing images gallery */}
      {existingImages.length === 0 && (
        <div className="mx-4 mt-3 rounded-xl px-4 py-3 text-center"
          style={{ background: 'var(--surface2)', borderColor: 'var(--border)' }}>
          <p className="text-xs" style={{ color: 'var(--text3)' }}>No images yet — drop files below to upload the first one.</p>
        </div>
      )}
      {existingImages.length > 0 && (
        <div className="px-4 pt-3 pb-1">
          <p className="text-xs font-medium mb-2" style={{ color: 'var(--text3)' }}>
            {existingImages.length} existing image{existingImages.length !== 1 ? 's' : ''} · drag to reorder
          </p>
          <div className="flex flex-wrap gap-1.5">
            {existingImages.map((img, i) => {
              const isDeleting = deletingIds[`${productId}:${img.id}`]
              return (
                <div
                  key={img.gid}
                  draggable={!isDeleting}
                  onDragStart={() => onDragStartImage(i)}
                  onDragEnd={onDragEndImage}
                  onDragOver={e => { e.preventDefault(); setDragOver(i) }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={e => { e.preventDefault(); setDragOver(null); onDropImage(i) }}
                  className="relative group cursor-grab active:cursor-grabbing"
                  style={{
                    outline: dragOver === i ? '2px solid var(--accent)' : '2px solid transparent',
                    borderRadius: '8px',
                    transition: 'outline 0.1s',
                    opacity: isDeleting ? 0.4 : 1,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt=""
                    className="w-28 h-28 rounded-lg object-cover select-none cursor-pointer"
                    onClick={() => onImageClick(img.url)}
                    draggable={false}
                  />
                  {/* Position badge */}
                  <span
                    className="absolute top-1 left-1 text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full"
                    style={{ background: 'rgba(0,0,0,0.55)', color: '#fff' }}
                  >
                    {i + 1}
                  </span>
                  {/* Delete button — always visible, above zoom overlay via z-10 */}
                  <button
                    onClick={e => { e.stopPropagation(); onDeleteImage(img.id) }}
                    disabled={isDeleting}
                    className="absolute top-1 right-1 z-10 w-7 h-7 flex items-center justify-center rounded-full text-sm font-bold leading-none transition hover:scale-110 active:scale-95"
                    style={{ background: '#ef4444', color: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }}
                    title="Delete from Shopify"
                  >×</button>
                  {/* Desktop zoom hint overlay (hover only) */}
                  <div
                    className="absolute inset-0 rounded-lg hidden md:flex opacity-0 group-hover:opacity-100 items-center justify-center transition-opacity"
                    style={{ background: 'rgba(0,0,0,0.28)' }}
                    onClick={() => onImageClick(img.url)}
                  >
                    <span className="text-white text-sm pointer-events-none">🔍</span>
                  </div>
                </div>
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
        className="block cursor-pointer transition-all flex-1"
        style={{ padding: '12px 16px' }}
      >
        <div
          className="rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-all"
          style={{
            borderColor: isDone ? 'rgba(5,150,105,0.4)' : isError ? 'rgba(220,38,38,0.4)' : 'var(--border2)',
            background: isDone ? 'rgba(5,150,105,0.05)' : isError ? 'rgba(220,38,38,0.05)' : 'var(--surface2)',
            minHeight: '110px',
          }}
        >
          <span className="text-2xl">{isUploading ? '⏳' : isDone ? '✅' : isError ? '❌' : '📁'}</span>
          <p className="text-xs text-center font-medium" style={{ color: 'var(--text3)' }}>
            {isUploading
              ? 'Uploading…'
              : isDone
              ? `${state.count} image${state.count !== 1 ? 's' : ''} uploaded`
              : isError
              ? state.error
              : 'Drop new images here or click to browse'}
          </p>
        </div>
        <input id={inputId} type="file" multiple accept="image/*" className="hidden" onChange={onFilePick} />
      </label>

      {/* Status bar */}
      {state && (
        <div
          className="px-4 py-2 text-xs font-medium border-t"
          style={{
            borderColor: 'var(--border)',
            color: isDone ? '#059669' : isError ? '#dc2626' : 'var(--text3)',
            background: isDone ? 'rgba(5,150,105,0.06)' : isError ? 'rgba(220,38,38,0.06)' : 'var(--surface2)',
          }}
        >
          {isUploading && 'Uploading to Shopify…'}
          {isDone && `✓ ${state.count} image${state.count !== 1 ? 's' : ''} added to Shopify`}
          {isError && `Error: ${state.error}`}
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

async function convertToWebP(file: File, maxBytes = 300 * 1024): Promise<{ blob: Blob; filename: string }> {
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

  // Pass 1 — full resolution, quality 1.0 → 0.7 in fine steps (no visible degradation)
  const canvasFull = drawToCanvas(bitmap, 4000)
  for (let q = 1.0; q >= 0.7; q = Math.round((q - 0.05) * 100) / 100) {
    const blob = await toBlob(canvasFull, q)
    if (blob.size <= maxBytes) { bitmap.close(); return { blob, filename: webpName } }
  }

  // Pass 2 — scale to 2000px, quality 1.0 → 0.6 (still very good quality)
  const canvas2k = drawToCanvas(bitmap, 2000)
  for (let q = 1.0; q >= 0.6; q = Math.round((q - 0.05) * 100) / 100) {
    const blob = await toBlob(canvas2k, q)
    if (blob.size <= maxBytes) { bitmap.close(); return { blob, filename: webpName } }
  }

  // Pass 3 — scale to 1200px, quality 1.0 → 0.5 (last resort, still acceptable)
  const canvas1200 = drawToCanvas(bitmap, 1200)
  bitmap.close()
  for (let q = 1.0; q >= 0.5; q = Math.round((q - 0.05) * 100) / 100) {
    const blob = await toBlob(canvas1200, q)
    if (blob.size <= maxBytes) return { blob, filename: webpName }
  }

  const blob = await toBlob(canvas1200, 0.5)
  return { blob, filename: webpName }
}
