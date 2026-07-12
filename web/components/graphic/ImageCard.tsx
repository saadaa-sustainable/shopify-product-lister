'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ImagePlus, Trash2, ZoomIn } from 'lucide-react'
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
  const [dragOver, setDragOver] = useState<number | null>(null)
  const [draggingFrom, setDraggingFrom] = useState<number | null>(null)
  const [reorderAnnouncement, setReorderAnnouncement] = useState('')
  const selectedCount = selectedImgIds.size

  function moveImage(fromIndex: number, direction: -1 | 1) {
    const nextIndex = fromIndex + direction
    if (nextIndex < 0 || nextIndex >= existingImages.length) return
    onDragStartImage(fromIndex)
    onDropImage(direction === 1 ? fromIndex + 2 : nextIndex)
    onDragEndImage()
    setReorderAnnouncement(`Image moved to position ${nextIndex + 1} of ${existingImages.length}.`)
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] shadow-[var(--shadow-xs)]">
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--border-soft)] px-4 py-3 sm:px-5">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cdnImg(product.image, 48)} alt={product.title} width={48} height={48} loading="lazy" decoding="async" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-muted)] text-[var(--text-tertiary)]" aria-hidden="true">
            <ImagePlus className="h-5 w-5" />
          </span>
        )}

        <div className="min-w-[12rem] flex-1">
          <h3 className="truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">{product.title}</h3>
          <p className="mt-0.5 truncate text-xs text-[var(--text-tertiary)]">{product.handle}</p>
        </div>

        <span className="font-mono text-xs text-[var(--text-tertiary)]">{existingImages.length} images</span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canRename && !bulkMode && (
            <button
              onClick={onRename}
              disabled={renameBusy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-page-alt)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              {renameBusy ? 'Renaming…' : renameStatus === 'ok' ? <><Check className="h-3.5 w-3.5" aria-hidden="true" />Renamed</> : 'Rename to SKU'}
            </button>
          )}
          {existingImages.length > 0 && (
            <button
              onClick={onToggleBulkMode}
              aria-pressed={bulkMode}
              className="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              style={bulkMode
                ? { background: 'var(--brand-primary)', color: 'var(--primary-foreground)', borderColor: 'var(--brand-primary)' }
                : { background: 'var(--bg-white)', color: 'var(--text-secondary)', borderColor: 'var(--border-primary)' }}
            >
              {bulkMode ? 'Finish selecting' : 'Select images'}
            </button>
          )}
        </div>
      </header>

      {bulkMode && <BulkActionBar selectedCount={selectedCount} onBulkDelete={onBulkDelete} />}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_13rem]">
        <section className="min-w-0 p-4 sm:p-5" aria-label={`${product.title} images`}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-tertiary)]">
              {bulkMode ? 'Choose images to remove.' : 'Drag to reorder, or focus an image for controls.'}
            </p>
            {existingImages.length > 4 && <span className="hidden text-xs text-[var(--text-tertiary)] sm:block">Scroll horizontally →</span>}
          </div>

          {existingImages.length > 0 ? (
            <div className="overflow-x-auto pb-2" onDragLeave={() => setDragOver(null)}>
              <div className="flex min-w-max gap-3">
                {existingImages.map((img, index) => {
                  const isDeleting = deletingIds[`${productId}:${img.id}`]
                  const isSelected = selectedImgIds.has(img.id)
                  const isDragSource = draggingFrom === index

                  return (
                    <div
                      key={img.gid}
                      draggable={!isDeleting && !bulkMode}
                      onDragStart={() => { onDragStartImage(index); setDraggingFrom(index) }}
                      onDragEnd={() => { onDragEndImage(); setDraggingFrom(null); setDragOver(null) }}
                      onDragOver={event => { event.preventDefault(); setDragOver(index) }}
                      onDrop={event => {
                        event.preventDefault()
                        const targetIndex = draggingFrom !== null && draggingFrom < index ? index + 1 : index
                        onDropImage(targetIndex)
                        setDragOver(null)
                      }}
                      className="group relative w-28 shrink-0 rounded-xl focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2"
                      style={{ opacity: isDeleting ? 0.45 : isDragSource ? 0.55 : 1, outline: dragOver === index && !isDragSource ? '2px solid var(--ring)' : 'none' }}
                    >
                      <button
                        type="button"
                        onClick={() => bulkMode ? onToggleSelect(img.id) : onImageClick(img.url)}
                        disabled={isDeleting}
                        aria-label={bulkMode ? `${isSelected ? 'Deselect' : 'Select'} image ${index + 1}` : `Open image ${index + 1} preview`}
                        aria-pressed={bulkMode ? isSelected : undefined}
                        className="relative block h-36 w-28 overflow-hidden rounded-xl border border-[var(--border-primary)] bg-[var(--bg-page-alt)] focus-visible:outline-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={cdnImg(img.url, 160)} alt="" width={112} height={144} loading="lazy" decoding="async" draggable={false} className="h-full w-full object-contain" />
                        <span className="absolute left-1.5 top-1.5 rounded-md bg-[rgba(26,23,18,0.72)] px-1.5 py-0.5 font-mono text-xs font-bold text-white">{index + 1}</span>
                        {!bulkMode && (
                          <span className="absolute inset-0 hidden items-center justify-center bg-[rgba(26,23,18,0.18)] opacity-0 transition-opacity sm:flex sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" aria-hidden="true">
                            <ZoomIn className="h-5 w-5 text-white" />
                          </span>
                        )}
                        {bulkMode && (
                          <span className="absolute inset-0 flex items-center justify-center" style={{ background: isSelected ? 'rgba(240,198,30,0.38)' : 'rgba(26,23,18,0.12)' }} aria-hidden="true">
                            <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white" style={{ background: isSelected ? 'var(--brand-primary)' : 'rgba(255,255,255,0.24)' }}>
                              {isSelected && <Check className="h-4 w-4 text-[var(--primary-foreground)]" />}
                            </span>
                          </span>
                        )}
                      </button>

                      {!bulkMode && (
                        <>
                          <button
                            type="button"
                            onClick={() => onDeleteImage(img.id)}
                            disabled={isDeleting}
                            aria-label={`Delete image ${index + 1}`}
                            className="image-action absolute right-1.5 top-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-lg bg-[rgba(26,23,18,0.7)] text-white transition-[opacity,background-color] hover:bg-[var(--destructive-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <div className="image-action absolute bottom-1.5 left-1.5 right-1.5 z-10 flex justify-between transition-opacity" role="group" aria-label={`Reorder image ${index + 1}`}>
                            <button type="button" onClick={() => moveImage(index, -1)} disabled={index === 0 || isDeleting} aria-label={`Move image ${index + 1} left`} className="flex h-11 w-11 items-center justify-center rounded-lg bg-[rgba(26,23,18,0.72)] text-white disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></button>
                            <button type="button" onClick={() => moveImage(index, 1)} disabled={index === existingImages.length - 1 || isDeleting} aria-label={`Move image ${index + 1} right`} className="flex h-11 w-11 items-center justify-center rounded-lg bg-[rgba(26,23,18,0.72)] text-white disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="flex min-h-36 items-center justify-center rounded-xl border border-dashed border-[var(--border-mid)] bg-[var(--bg-page-alt)] text-sm text-[var(--text-tertiary)]">No images yet</div>
          )}
          <p className="sr-only" role="status" aria-live="polite">{reorderAnnouncement}</p>
        </section>

        <label
          htmlFor={inputId}
          onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
          onDrop={onDropZone}
          className="flex min-h-32 cursor-pointer flex-col items-center justify-center border-t border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-5 text-center transition-colors hover:bg-[var(--brand-tint)] focus-within:ring-2 focus-within:ring-[var(--ring)] lg:border-l lg:border-t-0"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--bg-white)] text-[var(--text-link)] shadow-[var(--shadow-xs)]" aria-hidden="true">
            <ImagePlus className="h-5 w-5" />
          </span>
          <span className="mt-3 text-sm font-bold text-[var(--text-primary)]">Add images</span>
          <span className="mt-1 text-xs leading-relaxed text-[var(--text-tertiary)]">Drop files here or browse</span>
          <input id={inputId} type="file" multiple accept="image/*" className="sr-only" onChange={onFilePick} />
        </label>
      </div>

      {state && (
        <div role={isError ? 'alert' : 'status'} aria-live={isError ? 'assertive' : 'polite'} className="border-t border-[var(--border-soft)] px-5 py-2.5 text-xs" style={{ color: isDone ? 'var(--success-text)' : isError ? 'var(--error-text)' : 'var(--text-tertiary)', background: isDone ? 'var(--success-bg)' : isError ? 'var(--error-bg)' : 'var(--bg-page-alt)' }}>
          {isUploading && `Uploading ${state.count}/${state.total ?? '?'}…`}
          {isDone && `${state.count} image${state.count === 1 ? '' : 's'} added`}
          {isError && `Upload failed: ${state.error}`}
        </div>
      )}
    </article>
  )
}
