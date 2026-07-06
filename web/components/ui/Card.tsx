'use client'

import { ReactNode } from 'react'
import { motion } from 'framer-motion'

interface Props {
  /** Icon node from `components/ui/icons` (legacy emoji strings still render). */
  icon: ReactNode
  title: string
  subtitle?: string
  children: ReactNode
  accent?: boolean
}

export default function Card({ icon, title, subtitle, children, accent }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      className={`panel ${accent ? 'panel-hud spotlight' : ''}`}
    >
      {/* Card header */}
      <div
        className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 md:px-6 py-2.5 sm:py-4 border-b"
        style={{ borderColor: 'var(--border-soft)' }}
      >
        <div
          className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-sm sm:text-lg flex-shrink-0"
          style={{
            background: 'var(--accent-soft)',
            border: '1px solid var(--accent-ring)',
            color: 'var(--accent-text)',
          }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <h2
            className="font-display font-semibold text-xs sm:text-sm md:text-base leading-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {title}
          </h2>
          {subtitle && <p className="microlabel mt-0.5 truncate normal-case tracking-[0.08em]">{subtitle}</p>}
        </div>
      </div>

      {/* Card body */}
      <div className="p-3 sm:p-5 md:p-6">
        {children}
      </div>
    </motion.div>
  )
}
