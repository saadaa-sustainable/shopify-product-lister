'use client'

import { useState, useRef, useEffect, useLayoutEffect, Fragment } from 'react'
import { Check } from 'lucide-react'
import { cdnImg } from '@/lib/cdn'
import BulkActionBar from './BulkActionBar'
import type { Product, ProductImage, UploadState } from './types'

export interface ImageCardProps {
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
}

export default function ImageCard({
  product, state, existingImages, deletingIds, productId,
  bulkMode, selectedImgIds,
  onDropZone, onFilePick, onImageClick,
  onDragStartImage, onDragEndImage, onDropImage, onDeleteImage,
  onToggleBulkMode, onToggleSelect, onBulkDelete,
  onRename, canRename, renameBusy, renameStatus,
}: ImageCardProps) {
  const inputId = `file-${product.id}`
  const isDone = state?.status === 'done'
  const isUploading = state?.status === 'uploading'
  const isError = state?.status === 'error'
  // Local drag-interaction view state (no business logic): drives the
  // orchestrator's reorder callbacks via onDragStartImage / onDropImage.
  const [dragOver, setDragOver] = useState<number | null>(null)
  const [draggingFrom, setDraggingFrom] = useState<number | null>(null)
  const [reorderAnnouncement, setReorderAnnouncement] = useState('')
  const selectedCount = selectedImgIds.size

  function moveImageWithKeyboard(fromIndex: number, direction: -1 | 1) {
    const nextIndex = fromIndex + direction
    if (nextIndex < 0 || nextIndex >= existingImages.length) return
    onDragStartImage(fromIndex)
    onDropImage(direction === 1 ? fromIndex + 2 : nextIndex)
    onDragEndImage()
    setReorderAnnouncement(`Image moved to position ${nextIndex + 1} of ${existingImages.length}.`)
  }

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
      if ((e.target as Element | null)?.closest('button')) return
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
    <div className="rounded-2xl border overflow-hidden flex flex-col" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
      {/* Product header */}
      <div className="px-2 sm:px-4 py-2 sm:py-3 border-b flex items-center gap-2 sm:gap-3" style={{ borderColor: 'var(--border)' }}>
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cdnImg(product.image, 40)} alt={product.title} width={40} height={40} loading="lazy" decoding="async" className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg object-cover flex-shrink-0" />
        ) : (
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface2)', color: 'var(--text3)' }} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 sm:w-5 sm:h-5">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" />
            </svg>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{product.title}</p>
          <p className="text-xs truncate" style={{ color: 'var(--text3)' }}>{product.handle}</p>
        </div>
        {canRename && !bulkMode && (
          <button
            onClick={onRename}
            disabled={renameBusy}
            aria-label={`Rename all images to ${product.sku}_1 and up`}
            title={`Rename all images to ${product.sku}_1…`}
            className="flex-shrink-0 inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg border transition hover:opacity-80 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            style={renameStatus === 'ok'
              ? { background: 'var(--success-bg)', color: 'var(--success-text)', borderColor: 'var(--success-text)' }
              : { background: 'var(--surface2)', color: 'var(--text3)', borderColor: 'var(--border2)' }
            }
          >
            {renameBusy ? 'Renaming…' : renameStatus === 'ok' ? <><Check className="w-3.5 h-3.5" aria-hidden="true" />Renamed</> : 'Rename → SKU'}
          </button>
        )}
        {existingImages.length > 0 && (
          <button
            onClick={onToggleBulkMode}
            aria-pressed={bulkMode}
            className="flex-shrink-0 text-xs font-medium px-2.5 py-1 rounded-lg border transition hover:opacity-80 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            style={bulkMode
              ? { background: 'var(--brand-primary)', color: 'var(--primary-foreground)', borderColor: 'var(--brand-primary)' }
              : { background: 'var(--surface2)', color: 'var(--text3)', borderColor: 'var(--border2)' }
            }
          >
            {bulkMode ? 'Done' : 'Select'}
          </button>
        )}
      </div>

      {/* Bulk action bar */}
      {bulkMode && (
        <BulkActionBar selectedCount={selectedCount} onBulkDelete={onBulkDelete} />
      )}

      {/* Existing images gallery */}
      {existingImages.length === 0 && (
        <div className="mx-2 sm:mx-4 mt-2 sm:mt-3 rounded-xl px-2 sm:px-4 py-2 sm:py-3 text-center" style={{ background: 'var(--surface2)' }}>
          <p className="text-xs" style={{ color: 'var(--text3)' }}>No images yet. Drop files below.</p>
        </div>
      )}

      {existingImages.length > 0 && (
        <div className="px-2 sm:px-4 pt-2 sm:pt-3 pb-1">
          <p className="text-xs font-medium mb-2" style={{ color: 'var(--text3)' }}>
            <span className="tabular-nums">{existingImages.length}</span> image{existingImages.length !== 1 ? 's' : ''}, {bulkMode ? 'select images below' : 'drag or use arrow buttons to reorder'}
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
                      className="w-24 h-24 sm:w-28 sm:h-28 rounded-md sm:rounded-lg border-2 border-dashed flex-shrink-0 flex items-center justify-center"
                      style={{ borderColor: 'var(--brand-primary)', background: 'var(--brand-tint)' }}
                      onDragOver={e => e.preventDefault()}
                      onDrop={e => { e.preventDefault(); setDragOver(null); onDropImage(i) }}
                    >
                      <span className="text-sm sm:text-xl font-bold pointer-events-none tabular-nums" style={{ color: 'var(--brand-primary)' }}>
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
                    onContextMenu={e => e.preventDefault()}
                    className={`relative group w-24 sm:w-28 ${bulkMode ? '' : 'pb-12 cursor-grab active:cursor-grabbing'}`}
                    style={{
                      outline: !bulkMode && dragOver === i && !isDragSource ? '2px solid var(--brand-primary)' : '2px solid transparent',
                      borderRadius: '8px',
                      transition: 'outline 0.1s, opacity 0.15s',
                      opacity: isDeleting ? 0.4 : isDragSource ? 0.35 : 1,
                      touchAction: bulkMode ? 'auto' : 'none',
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => bulkMode ? onToggleSelect(img.id) : onImageClick(img.url)}
                      disabled={isDeleting}
                      aria-label={bulkMode ? `${isSelected ? 'Deselect' : 'Select'} image ${i + 1}` : `Open image ${i + 1} preview`}
                      aria-pressed={bulkMode ? isSelected : undefined}
                      className="relative block w-24 h-24 sm:w-28 sm:h-28 rounded-md sm:rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={cdnImg(img.url, 112)}
                        alt=""
                        width={112}
                        height={112}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full rounded-md sm:rounded-lg object-contain select-none cursor-pointer"
                        onContextMenu={e => e.preventDefault()}
                        draggable={false}
                        style={{ WebkitTouchCallout: 'none', background: 'var(--surface2)' }}
                      />

                      {/* Bulk mode: selection overlay */}
                      {bulkMode && (
                        <span
                          className="absolute inset-0 rounded-md sm:rounded-lg flex items-center justify-center transition-colors pointer-events-none"
                          style={{ background: isSelected ? 'color-mix(in srgb, var(--brand-primary) 40%, transparent)' : 'rgba(28,25,23,0.18)' }}
                          aria-hidden="true"
                        >
                          <span
                            className="w-6 h-6 rounded-full border-2 flex items-center justify-center transition-[transform,opacity]"
                            style={{ borderColor: '#fff', background: isSelected ? 'var(--brand-primary)' : 'rgba(255,255,255,0.2)' }}
                          >
                            {isSelected && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="var(--primary-foreground)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3">
                                <path d="M20 6L9 17l-5-5" />
                              </svg>
                            )}
                          </span>
                        </span>
                      )}

                      {/* Desktop zoom overlay */}
                      {!bulkMode && (
                        <span
                          className="absolute inset-0 rounded-md sm:rounded-lg hidden md:flex opacity-0 group-hover:opacity-100 items-center justify-center transition-opacity pointer-events-none"
                          style={{ background: 'rgba(0,0,0,0.28)' }}
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
                          </svg>
                        </span>
                      )}
                    </button>

                    {/* Position badge (normal mode only) */}
                    {!bulkMode && (
                      <span
                        className="absolute top-1 left-1 text-xs font-bold min-w-5 h-5 px-1 flex items-center justify-center rounded pointer-events-none tabular-nums"
                        style={{ background: 'rgba(28,25,23,0.55)', color: '#fff' }}
                      >
                        {i + 1}
                      </span>
                    )}

                    {/* Delete button — always visible, z-10 above zoom overlay */}
                    {!bulkMode && (
                      <button
                        onClick={e => { e.stopPropagation(); onDeleteImage(img.id) }}
                        disabled={isDeleting}
                        aria-label="Delete image"
                        className="absolute -top-2 -right-2 z-10 w-11 h-11 flex items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
                        style={{ background: 'var(--error-mid)', color: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }}
                        title="Delete image"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" aria-hidden="true">
                          <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                    )}

                    {/* Keyboard alternative to drag reordering. */}
                    {!bulkMode && (
                      <div className="absolute bottom-0 left-0 flex w-24 sm:w-28 items-center justify-between" role="group" aria-label={`Reorder image ${i + 1}`}>
                        <button type="button" onClick={() => moveImageWithKeyboard(i, -1)} disabled={i === 0 || isDeleting} aria-label={`Move image ${i + 1} left`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ borderColor: 'var(--border-control)', color: 'var(--text2)' }}>←</button>
                        <button type="button" onClick={() => moveImageWithKeyboard(i, 1)} disabled={i === existingImages.length - 1 || isDeleting} aria-label={`Move image ${i + 1} right`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ borderColor: 'var(--border-control)', color: 'var(--text2)' }}>→</button>
                      </div>
                    )}
                  </div>
                </Fragment>
              )
            })}
          </div>
          <p className="sr-only" role="status" aria-live="polite">{reorderAnnouncement}</p>
        </div>
      )}

      {/* Drop zone for new uploads */}
      <label
        htmlFor={inputId}
        onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
        onDrop={onDropZone}
        className="block cursor-pointer transition-[transform,opacity] flex-1 p-2 sm:p-4 focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-inset"
      >
        <div
          className="rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 sm:gap-2 transition-[transform,opacity]"
          style={{
            borderColor: isDone ? 'var(--success-text)' : isError ? 'var(--error-text)' : 'var(--border2)',
            background: isDone ? 'var(--success-bg)' : isError ? 'var(--error-bg)' : 'var(--surface2)',
            minHeight: '70px',
          }}
        >
          <span aria-hidden="true" style={{ color: isDone ? 'var(--success-text)' : isError ? 'var(--error-text)' : 'var(--text3)' }}>
            {isUploading ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 sm:w-7 sm:h-7 spin">
                <line x1="12" y1="2" x2="12" y2="6" /><line x1="12" y1="18" x2="12" y2="22" /><line x1="4.93" y1="4.93" x2="7.76" y2="7.76" /><line x1="16.24" y1="16.24" x2="19.07" y2="19.07" /><line x1="2" y1="12" x2="6" y2="12" /><line x1="18" y1="12" x2="22" y2="12" /><line x1="4.93" y1="19.07" x2="7.76" y2="16.24" /><line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
              </svg>
            ) : isDone ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 sm:w-7 sm:h-7">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            ) : isError ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 sm:w-7 sm:h-7">
                <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 sm:w-7 sm:h-7">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            )}
          </span>
          <p className="text-xs text-center font-medium px-2" style={{ color: 'var(--text3)' }}>
            {isUploading
              ? <>Uploading <span className="tabular-nums">{state.count}/{state.total ?? '?'}</span>…</>
              : isDone
              ? <><span className="tabular-nums">{state.count}</span> uploaded</>
              : isError
              ? state.error
              : 'Drop images or tap'}
          </p>
        </div>
        <input id={inputId} type="file" multiple accept="image/*" className="sr-only" onChange={onFilePick} />
      </label>

      {/* Status bar */}
      {state && (
        <div
          role={isError ? 'alert' : 'status'}
          aria-live={isError ? 'assertive' : 'polite'}
          className="px-2 sm:px-4 py-2 text-xs font-medium border-t flex items-center gap-1.5"
          style={{
            borderColor: 'var(--border)',
            color: isDone ? 'var(--success-text)' : isError ? 'var(--error-text)' : 'var(--text3)',
            background: isDone ? 'var(--success-bg)' : isError ? 'var(--error-bg)' : 'var(--surface2)',
          }}
        >
          {isUploading && <>Uploading <span className="tabular-nums">{state.count}/{state.total ?? '?'}</span>…</>}
          {isDone && (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3 flex-shrink-0" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span><span className="tabular-nums">{state.count}</span> added</span>
            </>
          )}
          {isError && `Error: ${state.error}`}
        </div>
      )}
    </div>
  )
}
