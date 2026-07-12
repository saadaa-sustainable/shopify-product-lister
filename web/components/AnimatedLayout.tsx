'use client'

import { motion } from 'framer-motion'
import { stagger, fadeIn } from '@/lib/motion'
import { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface Props {
  children: ReactNode
  className?: string
}

/**
 * Page-level entrance orchestration using the restrained Quiet Grove timing.
 */
export function AnimatedMain({ children, className = '' }: Props) {
  return (
    <motion.main
      id="main-content"
      variants={stagger.container}
      initial="hidden"
      animate="visible"
      className={cn(
        'relative flex-1 w-full max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-12 overflow-x-hidden space-y-6',
        className,
      )}
    >
      {children}
    </motion.main>
  )
}

export function AnimatedSection({ children, className = '' }: Props) {
  return (
    <motion.div variants={stagger.item} className={className}>
      {children}
    </motion.div>
  )
}

/** Sticky progress shelf below the app header. */
export function AnimatedStepper({ children }: { children: ReactNode }) {
  return (
    <motion.div
      variants={fadeIn}
      initial="hidden"
      animate="visible"
      className={cn(
        'sticky top-[116px] lg:top-[124px] z-30',
        'bg-[var(--bg-white)]',
        'border-b border-[var(--border-primary)]',
      )}
    >
      {children}
    </motion.div>
  )
}
