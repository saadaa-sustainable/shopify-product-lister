'use client'

import { motion } from 'framer-motion'
import { stagger } from '@/lib/motion'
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
      // initial={false}: pages render at full opacity at once; a fade on every click read as lag.
      initial={false}
      animate="visible"
      className={cn(
        'relative flex-1 w-full max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-12 overflow-x-clip space-y-6',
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
