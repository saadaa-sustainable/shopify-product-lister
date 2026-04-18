'use client'

import { useState, useCallback, useRef } from 'react'

interface Product {
  id: string
  title: string
  handle: string
  image: string | null
}

interface UploadState {
  status: 'idle' | 'uploading' | 'done' | 'error'
  count: number
  error?: string
}

export default function GraphicUploader() {
  const [query, setQuery] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [searching, setSearching] = useState(false)
  const [uploadStates, setUploadStates] = useState<Record<string, UploadState>>({})
  const [previewUrls, setPreviewUrls] = useState<Record<string, string[]>>({})
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function search(q: string) {
    setSearching(true)
    try {
      const res = await fetch(`/api/shopify/products?q=${encodeURIComponent(q)}`)
      const data = await res.json()
      setProducts(data.products ?? [])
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

  const handleDrop = useCallback(async (productId: string, files: File[]) => {
    const imageFiles = files.filter(f => f.type.startsWith('image/'))
    if (!imageFiles.length) return

    // Preview
    const urls = imageFiles.map(f => URL.createObjectURL(f))
    setPreviewUrls(p => ({ ...p, [productId]: [...(p[productId] ?? []), ...urls] }))

    setUploadStates(s => ({ ...s, [productId]: { status: 'uploading', count: 0 } }))
    let uploaded = 0

    for (const file of imageFiles) {
      try {
        const base64 = await fileToBase64(file)
        const res = await fetch('/api/shopify/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId, attachment: base64, filename: file.name }),
        })
        if (res.ok) uploaded++
        else {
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
    if (files.length) handleDrop(productId, files)
    e.target.value = ''
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  function onDropZone(productId: string, e: React.DragEvent) {
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files)
    handleDrop(productId, files)
  }

  const hasResults = products.length > 0

  return (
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
            <p className="text-xs" style={{ color: 'var(--text3)' }}>Search for a product and drop images to upload</p>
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
      </div>

      {/* Product grid */}
      {hasResults && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.map(p => {
            const state = uploadStates[p.id]
            const previews = previewUrls[p.id] ?? []
            return (
              <ProductImageCard
                key={p.id}
                product={p}
                state={state}
                previews={previews}
                onDragOver={onDragOver}
                onDrop={e => onDropZone(p.id, e)}
                onFilePick={e => onFilePick(p.id, e)}
              />
            )
          })}
        </div>
      )}

      {!hasResults && !searching && query.length > 0 && (
        <div className="text-center py-12" style={{ color: 'var(--text3)' }}>
          <p className="text-4xl mb-3">🔍</p>
          <p className="text-sm">No products found for &ldquo;{query}&rdquo;</p>
        </div>
      )}
    </div>
  )
}

function ProductImageCard({
  product, state, previews, onDragOver, onDrop, onFilePick,
}: {
  product: Product
  state?: UploadState
  previews: string[]
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  onFilePick: (e: React.ChangeEvent<HTMLInputElement>) => void
}) {
  const inputId = `file-${product.id}`
  const isDone = state?.status === 'done'
  const isUploading = state?.status === 'uploading'
  const isError = state?.status === 'error'

  return (
    <div className="rounded-2xl border overflow-hidden" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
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

      {/* Drop zone */}
      <label
        htmlFor={inputId}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className="block cursor-pointer transition-all"
        style={{ padding: '16px' }}
      >
        <div
          className="rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-all"
          style={{
            borderColor: isDone ? 'rgba(5,150,105,0.4)' : isError ? 'rgba(220,38,38,0.4)' : 'var(--border2)',
            background: isDone ? 'rgba(5,150,105,0.05)' : isError ? 'rgba(220,38,38,0.05)' : 'var(--surface2)',
            minHeight: '120px',
          }}
        >
          {previews.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 p-2">
              {previews.map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={url} alt="" className="w-14 h-14 rounded-lg object-cover" />
              ))}
            </div>
          ) : (
            <>
              <span className="text-2xl">{isUploading ? '⏳' : isDone ? '✅' : isError ? '❌' : '📁'}</span>
              <p className="text-xs text-center font-medium" style={{ color: 'var(--text3)' }}>
                {isUploading ? 'Uploading…' : isDone ? `${state.count} image${state.count !== 1 ? 's' : ''} uploaded` : isError ? state.error : 'Drop images here or click to browse'}
              </p>
            </>
          )}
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

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      resolve(result.split(',')[1])
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}
