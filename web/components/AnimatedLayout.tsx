'use client'

import { motion } from 'framer-motion'
import { stagger, fadeIn } from '@/lib/motion'
import { ReactNode } from 'react'

interface Props {
  children: ReactNode
  className?: string
}

export function AnimatedMain({ children, className = '' }: Props) {
  return (
    <motion.main
      variants={stagger.container}
      initial="hidden"
      animate="visible"
      className={`flex-1 px-4 md:px-6 py-6 pb-20 md:pb-8 w-full max-w-full overflow-x-hidden space-y-4 ${className}`}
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

export function AnimatedStepper({ children }: { children: ReactNode }) {
  return (
    <motion.div
      variants={fadeIn}
      initial="hidden"
      animate="visible"
      className="sticky top-[52px] z-30"
      style={{ background: 'var(--glass-bg)', backdropFilter: 'blur(var(--glass-blur))' }}
    >
      {children}
    </motion.div>
  )
}
