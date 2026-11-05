'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Trash2, ZoomIn } from 'lucide-react'
import { cdnImg } from '@/lib/cdn'
import { Glyph, IdChip } from '@/components/kit'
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

/** Tiles shown before "+N more": a 2×2 on phones, a 3×3 from 640px up. */
const CAP_PHONE = 4
const CAP_DESK = 9

const ICON_BTN = "flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-[rgba(22,21,19,.75)] text-[#FFFDF9] after:absolute after:-inset-1.5 after:content-[''] disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"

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
  const [expanded, setExpanded] = useState(false)
  const [dropHover, setDropHover] = useState(false)
  const selectedCount = selectedImgIds.size
  const total = existingImages.length
  // Selecting images needs every tile in reach.
  const showAll = expanded || bulkMode

  function moveImage(fromIndex: number, direction: -1 | 1) {
    const nextIndex = fromIndex + direction
    if (nextIndex < 0 || nextIndex >= existingImages.length) return
    onDragStartImage(fromIndex)
    onDropImage(direction === 1 ? fromIndex + 2 : nextIndex)
    onDragEndImage()
    setReorderAnnouncement(`Image moved to position ${nextIndex + 1} of ${existingImages.length}.`)
  }

  return (
    <article className="k-panel flex flex-col gap-3 !p-[10px] sm:!p-[14px]">
      <header className="flex flex-wrap items-center justify-between gap-[10px] sm:flex-nowrap sm:items-start">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cdnImg(product.image, 40)} alt="" width={40} height={52} loading="lazy" decoding="async" className="h-[52px] w-10 shrink-0 rounded-lg border border-[var(--k-line-2)] bg-[#F6F1E7] object-contain" />
        ) : (
          <span className="flex h-[52px] w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--k-line-2)] bg-[var(--k-cream-4)]" aria-hidden="true">
            <Glyph kind="image" size={20} />
          </span>
        )}
        {/* Phones: title + handle take their own full-width row so names are never cut. */}
        <div className="order-3 flex w-full min-w-0 flex-col gap-[4px] sm:order-none sm:w-auto sm:flex-1">
          <h3 className="m-0 text-[13px] font-semibold leading-[1.3] sm:text-[14px] sm:leading-[1.25]">{product.title}</h3>
          <IdChip title={product.handle}>
            <span className="block whitespace-normal [overflow-wrap:anywhere] max-sm:text-[10px] sm:truncate sm:whitespace-nowrap">{product.handle}</span>
          </IdChip>
        </div>
        <span className="shrink-0 rounded-full bg-[var(--k-ink-fixed,#161513)] px-2 py-0.5 text-[12px] font-semibold tabular-nums text-[#F5CE3E]" title={`${total} images`}>
          {total}
        </span>
      </header>

      {((canRename && !bulkMode) || total > 0) && (
        <div className="flex flex-col gap-2 sm:flex-row">
          {canRename && !bulkMode && (
            <button type="button" onClick={onRename} disabled={renameBusy} className="k-btn !min-h-[36px] flex-1 !text-[13px] pointer-coarse:!min-h-[44px]">
              {renameBusy ? 'Renaming…' : renameStatus === 'ok' ? <><Check className="h-3.5 w-3.5" aria-hidden="true" />Renamed</> : 'Rename to SKU'}
            </button>
          )}
          {total > 0 && (
            <button type="button" onClick={onToggleBulkMode} aria-pressed={bulkMode}
              className={`k-btn !min-h-[36px] flex-1 !text-[13px] pointer-coarse:!min-h-[44px] ${bulkMode ? 'k-btn--y' : ''}`}>
              {bulkMode ? 'Finish selecting' : 'Select images'}
            </button>
          )}
        </div>
      )}

      {bulkMode && <div className="-mx-[10px] sm:-mx-[14px]"><BulkActionBar selectedCount={selectedCount} onBulkDelete={onBulkDelete} /></div>}

      <section className="min-w-0" aria-label={`${product.title} images`}>
        {total > 0 && (
          <p className="mb-2 text-[12px] text-[var(--k-mute)]">
            {bulkMode ? 'Choose images to remove.' : 'Drag to reorder, or focus an image for controls.'}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3" onDragLeave={() => setDragOver(null)}>
          {existingImages.map((img, index) => {
            const isDeleting = deletingIds[`${productId}:${img.id}`]
            const isSelected = selectedImgIds.has(img.id)
            const isDragSource = draggingFrom === index
            const hidePhone = !showAll && index >= CAP_PHONE
            const hideDesk = !showAll && index >= CAP_DESK
            const morePhone = !showAll && index === CAP_PHONE - 1 && total > CAP_PHONE
            const moreDesk = !showAll && index === CAP_DESK - 1 && total > CAP_DESK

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
                className={`group relative min-w-0 rounded-xl focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2 ${hidePhone ? 'max-sm:hidden' : ''} ${hideDesk ? 'sm:hidden' : ''}`}
                style={{ opacity: isDeleting ? 0.45 : isDragSource ? 0.55 : 1, outline: dragOver === index && !isDragSource ? '2px solid var(--ring)' : 'none' }}
              >
                <button
                  type="button"
                  onClick={() => bulkMode ? onToggleSelect(img.id) : onImageClick(img.url)}
                  disabled={isDeleting}
                  aria-label={bulkMode ? `${isSelected ? 'Deselect' : 'Select'} image ${index + 1}` : `Open image ${index + 1} preview`}
                  aria-pressed={bulkMode ? isSelected : undefined}
                  className="relative block aspect-[3/4] w-full overflow-hidden rounded-xl border border-[var(--k-line-2)] bg-[#F6F1E7] focus-visible:outline-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cdnImg(img.url, 160)} alt={`${product.title} image ${index + 1}`} width={120} height={160} loading="lazy" decoding="async" draggable={false} className="h-full w-full object-contain" />
                  <span className="absolute left-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#161513] px-[4px] text-[11px] font-semibold tabular-nums text-[#FFFDF9]">{index + 1}</span>
                  {!bulkMode && (
                    <span className="absolute inset-0 hidden items-center justify-center bg-[rgba(22,21,19,0.18)] opacity-0 transition-opacity sm:flex sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" aria-hidden="true">
                      <ZoomIn className="h-5 w-5 text-white" />
                    </span>
                  )}
                  {bulkMode && (
                    <span className="absolute inset-0 flex items-center justify-center" style={{ background: isSelected ? 'rgba(240,198,30,0.38)' : 'rgba(26,23,18,0.12)' }} aria-hidden="true">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(26,23,18,0.55)]" style={{ background: isSelected ? 'var(--brand-primary)' : 'rgba(26,23,18,0.35)' }}>
                        {isSelected && <Check className="h-4 w-4 text-[var(--primary-foreground)]" />}
                      </span>
                    </span>
                  )}
                </button>

                {!bulkMode && (
                  <>
                    <button type="button" onClick={() => onDeleteImage(img.id)} disabled={isDeleting} aria-label={`Delete image ${index + 1}`}
                      className={`image-action absolute right-1.5 top-1.5 z-10 transition-[opacity,background-color] hover:bg-[var(--destructive-surface)] ${ICON_BTN}`}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <div className="image-action absolute bottom-1.5 left-1.5 right-1.5 z-10 flex justify-between transition-opacity" role="group" aria-label={`Reorder image ${index + 1}`}>
                      <button type="button" onClick={() => moveImage(index, -1)} disabled={index === 0 || isDeleting} aria-label={`Move image ${index + 1} left`} className={`relative ${ICON_BTN}`}><ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /></button>
                      <button type="button" onClick={() => moveImage(index, 1)} disabled={index === existingImages.length - 1 || isDeleting} aria-label={`Move image ${index + 1} right`} className={`relative ${ICON_BTN}`}><ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></button>
                    </div>
                  </>
                )}

                {(morePhone || moreDesk) && (
                  <button type="button" onClick={() => setExpanded(true)}
                    className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-0.5 rounded-xl bg-[rgba(22,21,19,.62)] text-[#FFFDF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${morePhone && !moreDesk ? 'sm:hidden' : ''} ${moreDesk && !morePhone ? 'max-sm:hidden' : ''}`}
                    aria-label={`Show all ${total} images`}>
                    {/* The count differs per breakpoint because the cap does. */}
                    <span className="text-[20px] font-semibold tabular-nums sm:hidden">+{total - CAP_PHONE + 1}</span>
                    <span className="hidden text-[20px] font-semibold tabular-nums sm:inline">+{total - CAP_DESK + 1}</span>
                    <span className="text-[11px] font-semibold">more</span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {expanded && !bulkMode && total > CAP_PHONE && (
          <button type="button" onClick={() => setExpanded(false)} className={`k-btn mt-2 w-full !min-h-[36px] !text-[13px] pointer-coarse:!min-h-[44px] ${total <= CAP_DESK ? 'sm:hidden' : ''}`}>
            Show fewer
          </button>
        )}
        <p className="sr-only" role="status" aria-live="polite">{reorderAnnouncement}</p>
      </section>

      <label
        htmlFor={inputId}
        onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDropHover(true) }}
        onDragLeave={() => setDropHover(false)}
        onDrop={e => { setDropHover(false); onDropZone(e) }}
        className="k-btn k-hl min-h-[44px] cursor-pointer !border-dashed !border-[#D9CBA6] !text-[var(--k-brown)] focus-within:ring-2 focus-within:ring-[var(--ring)]"
        style={{ background: dropHover ? 'var(--k-cream-3)' : 'var(--k-cream-4)' }}
      >
        <Glyph kind="image" size={18} />
        Add images
        <span className="hidden text-[12px] font-medium text-[var(--k-mute)] sm:inline">· drop files or browse</span>
        <input id={inputId} type="file" multiple accept="image/*" className="sr-only" onChange={onFilePick} />
      </label>

      {state && (
        <div role={isError ? 'alert' : 'status'} aria-live={isError ? 'assertive' : 'polite'} className="rounded-xl px-3 py-2 text-xs" style={{ color: isDone ? 'var(--success-text)' : isError ? 'var(--error-text)' : 'var(--k-mute)', background: isDone ? 'var(--success-bg)' : isError ? 'var(--error-bg)' : 'var(--k-cream-4)' }}>
          {isUploading && `Uploading ${state.count}/${state.total ?? '?'}…`}
          {isDone && `${state.count} image${state.count === 1 ? '' : 's'} added`}
          {isError && `Upload failed: ${state.error}`}
        </div>
      )}
    </article>
  )
}
