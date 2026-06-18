'use client'

import { ReactNode } from 'react'
import { motion } from 'framer-motion'

interface Props {
  icon?: ReactNode
  title: string
  subtitle?: string
  children: ReactNode
  accent?: boolean
}

export default function Card({ icon, title, subtitle, children, accent }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="solid-card"
      style={accent ? {
        borderColor: 'rgba(240, 198, 30, 0.35)',
        boxShadow: '0 0 0 1px rgba(240, 198, 30, 0.1), var(--shadow-md)',
      } : undefined}
    >
      {/* Card header */}
      <div
        className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 md:px-6 py-2.5 sm:py-4 border-b"
        style={{ borderColor: 'var(--border-soft)' }}
      >
        {icon != null && (
          <div
            className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl flex items-center justify-center text-sm sm:text-lg flex-shrink-0"
            style={{ background: 'var(--accent-warm-tint)', border: '1px solid var(--border-warm)' }}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h2 className="font-bold text-xs sm:text-sm md:text-base leading-tight" style={{ color: 'var(--text-primary)' }}>
            {title}
          </h2>
          {subtitle && (
            <p className="text-[10px] sm:text-xs mt-0.5 truncate" style={{ color: 'var(--text-tertiary)' }}>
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
