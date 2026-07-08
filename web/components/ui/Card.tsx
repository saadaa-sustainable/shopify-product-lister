'use client'

import { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { springSoft } from '@/lib/motion'

interface Props {
  icon?: ReactNode
  title: string
  subtitle?: string
  children: ReactNode
  /** Gradient-glow emphasis border (replaces the old yellow `accent`). */
  accent?: boolean
  className?: string
}

/**
 * Glass card with optional gradient-emphasis border. Sits translucent over the
 * Aurora field. Entrance uses the shared soft-spring variant.
 */
export default function Card({ icon, title, subtitle, children, accent, className }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springSoft}
      className={cn('solid-card', accent && 'gradient-border', className)}
      style={accent ? { boxShadow: 'var(--shadow-glow)' } : undefined}
    >
      {/* Card header */}
      <div
        className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 md:px-6 py-2.5 sm:py-4 border-b"
        style={{ borderColor: 'var(--border-soft)' }}
      >
        {icon != null && (
          <div
            className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl flex items-center justify-center text-sm sm:text-lg flex-shrink-0 brand-gradient text-[var(--primary-foreground)] shadow-[var(--shadow-press)]"
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h2 className="font-bold text-sm md:text-base leading-tight font-display" style={{ color: 'var(--text-primary)' }}>
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-tertiary)' }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Card body */}
      <div className="p-3 sm:p-5 md:p-6">
        {children}
      </div>
    </motion.div>
  )
}
