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
 * Page-level entrance orchestration. `stagger.container` + `stagger.item`
 * now run on the Reef Aurora springSoft physics (lib/motion v3), so every
 * AnimatedSection springs up with a gentle overshoot.
 */
export function AnimatedMain({ children, className = '' }: Props) {
  return (
    <motion.main
      variants={stagger.container}
      initial="hidden"
      animate="visible"
      className={cn(
        'flex-1 px-4 md:px-6 py-6 pb-20 md:pb-8 w-full max-w-full overflow-x-hidden space-y-4',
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

/** Sticky glass shelf below the 57px header (wizard stepper etc.). */
export function AnimatedStepper({ children }: { children: ReactNode }) {
  return (
    <motion.div
      variants={fadeIn}
      initial="hidden"
      animate="visible"
      className={cn(
        'sticky top-[57px] z-30',
        'bg-[var(--glass-bg)] backdrop-blur-[var(--glass-blur)] backdrop-saturate-150',
        'border-b border-[var(--glass-border)]',
      )}
      style={{ WebkitBackdropFilter: 'blur(var(--glass-blur)) saturate(140%)' }}
    >
      {children}
    </motion.div>
  )
}
