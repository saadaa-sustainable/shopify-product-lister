'use client'

import { motion } from 'framer-motion'
import ImageCard from './ImageCard'
import type { Product, ProductImage, UploadState } from './types'

interface ImageGridProps {
  products: Product[]
  uploadStates: Record<string, UploadState>
  productImages: Record<string, ProductImage[]>
  deleting: Record<string, boolean>
  bulkMode: Record<string, boolean>
  selectedIds: Record<string, Set<string>>
  renaming: Record<string, boolean>
  renameResult: Record<string, 'ok' | string>
  onDropZone: (productId: string, e: React.DragEvent) => void
  onFilePick: (productId: string, e: React.ChangeEvent<HTMLInputElement>) => void
  onImageClick: (url: string) => void
  onDragStartImage: (productId: string, index: number) => void
  onDragEndImage: () => void
  onDropImage: (productId: string, toIndex: number) => void
  onDeleteImage: (product: Product, imgId: string) => void
  onToggleBulkMode: (productId: string) => void
  onToggleSelect: (productId: string, imgId: string) => void
  onBulkDelete: (productId: string) => void
  onRename: (product: Product) => void
  canRename: (product: Product) => boolean
}

// Stagger entrance: 40ms/item (within DESIGN.md 30–50ms band), transform+opacity only.
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]
const container = {
  hidden: { opacity: 1 },
  visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
}
const item = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE_OUT } },
}

export default function ImageGrid({
  products,
  uploadStates,
  productImages,
  deleting,
  bulkMode,
  selectedIds,
  renaming,
  renameResult,
  onDropZone,
  onFilePick,
  onImageClick,
  onDragStartImage,
  onDragEndImage,
  onDropImage,
  onDeleteImage,
  onToggleBulkMode,
  onToggleSelect,
  onBulkDelete,
  onRename,
  canRename,
}: ImageGridProps) {
  return (
    <motion.div
      className="grid grid-cols-2 items-start gap-[10px] sm:gap-[14px] xl:grid-cols-3"
      variants={container}
      initial="hidden"
      animate="visible"
    >
      {products.map(p => (
        <motion.div key={p.id} variants={item}>
          <ImageCard
            product={p}
            state={uploadStates[p.id]}
            existingImages={productImages[p.id] ?? []}
            deletingIds={deleting}
            productId={p.id}
            bulkMode={bulkMode[p.id] ?? false}
            selectedImgIds={selectedIds[p.id] ?? new Set()}
            onDropZone={e => onDropZone(p.id, e)}
            onFilePick={e => onFilePick(p.id, e)}
            onImageClick={onImageClick}
            onDragStartImage={i => onDragStartImage(p.id, i)}
            onDragEndImage={onDragEndImage}
            onDropImage={i => onDropImage(p.id, i)}
            onDeleteImage={imgId => onDeleteImage(p, imgId)}
            onToggleBulkMode={() => onToggleBulkMode(p.id)}
            onToggleSelect={imgId => onToggleSelect(p.id, imgId)}
            onBulkDelete={() => onBulkDelete(p.id)}
            onRename={() => onRename(p)}
            canRename={canRename(p)}
            renameBusy={renaming[p.id] ?? false}
            renameStatus={renameResult[p.id]}
          />
        </motion.div>
      ))}
    </motion.div>
  )
}
