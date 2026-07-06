'use client'

import { motion } from 'framer-motion'
import { ReactNode } from 'react'
import { fadeUp, stagger } from '@/lib/motion'

interface Props {
  children: ReactNode
  className?: string
}

export function AnimatedMain({ children, className = '' }: Props) {
  return (
    <motion.main
      variants={stagger(0.07)}
      initial="hidden"
      animate="visible"
      className={`flex-1 px-4 md:px-6 py-6 pb-20 md:pb-8 w-full max-w-[1280px] mx-auto overflow-x-hidden space-y-4 ${className}`}
    >
      {children}
    </motion.main>
  )
}

export function AnimatedSection({ children, className = '' }: Props) {
  return (
    <motion.div variants={fadeUp} className={className}>
      {children}
    </motion.div>
  )
}

export function AnimatedStepper({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, delay: 0.1 }}
      className="sticky top-[57px]"
      style={{
        zIndex: 'var(--z-stepper)' as unknown as number,
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(var(--glass-blur))',
        WebkitBackdropFilter: 'blur(var(--glass-blur))',
      }}
    >
      {children}
    </motion.div>
  )
}
