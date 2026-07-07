'use client'

import { motion } from 'framer-motion'
import { stagger, gridContainer } from '@/lib/motion'
import { cdnImg } from '@/lib/cdn'
import { Checkbox } from '@/components/ui/Checkbox'
import { Tag } from '@/components/ui/Tag'
import type { Product } from './types'

interface Props {
  products: Product[]
  activeSelected: Set<string>
  onToggle: (gid: string) => void
}

/** Shared product result grid with staggered entrance. Pure presentation. */
export function ProductGrid({ products, activeSelected, onToggle }: Props) {
  return (
    <motion.div
      variants={gridContainer(products.length)}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3"
    >
      {products.map(p => {
        const isSelected = activeSelected.has(p.gid)
        return (
          <motion.div
            key={p.gid}
            variants={stagger.item}
            onClick={() => onToggle(p.gid)}
            className="flex flex-col p-2 sm:p-3 rounded-xl border cursor-pointer transition-colors"
            style={{
              borderColor: isSelected ? 'var(--accent-purple)' : 'var(--border-soft)',
              background: isSelected ? 'var(--accent-purple-bg)' : 'var(--bg-white)',
            }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.99 }}
          >
            <div className="flex items-start gap-2 mb-2">
              <span onClick={e => e.stopPropagation()} className="flex-shrink-0">
                <Checkbox
                  checked={isSelected}
                  onChange={() => onToggle(p.gid)}
                  aria-label={`Select ${p.title}`}
                />
              </span>
              {p.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cdnImg(p.image, 48)} alt="" width={48} height={48} loading="lazy" decoding="async" className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg object-cover flex-shrink-0" style={{ background: 'var(--border-soft)' }} />
              ) : (
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg flex items-center justify-center text-[10px] flex-shrink-0" style={{ background: 'var(--border-soft)', color: 'var(--text-tertiary)' }}>No img</div>
              )}
            </div>
            <p className="text-xs sm:text-sm font-medium line-clamp-2 mb-1" style={{ color: 'var(--text-primary)' }}>{p.title}</p>
            <p className="text-[10px] sm:text-xs truncate mb-1" style={{ color: 'var(--text-tertiary)' }}>{p.vendor || p.productType || `${p.variantCount}v`}</p>
            <div className="flex items-center justify-between mt-auto pt-1">
              <Tag tone={p.status === 'ACTIVE' ? 'success' : 'default'} className="text-[10px] sm:text-xs">
                {p.status === 'ACTIVE' ? '● Active' : '○ Draft'}
              </Tag>
              {p.price && <span className="text-[10px] sm:text-xs font-medium" style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>₹{p.price}</span>}
            </div>
          </motion.div>
        )
      })}
    </motion.div>
  )
}
