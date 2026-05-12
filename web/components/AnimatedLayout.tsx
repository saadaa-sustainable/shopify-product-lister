'use client'

import { motion, Variants } from 'framer-motion'
import { ReactNode } from 'react'

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 }
  }
}

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' as const } }
}

interface Props {
  children: ReactNode
  className?: string
}

export function AnimatedMain({ children, className = '' }: Props) {
  return (
    <motion.main
      variants={containerVariants}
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
    <motion.div variants={itemVariants} className={className}>
      {children}
    </motion.div>
  )
}

export function AnimatedStepper({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, delay: 0.1 }}
      className="sticky top-[52px] z-30"
      style={{ background: 'var(--glass-bg)', backdropFilter: 'blur(var(--glass-blur))' }}
    >
      {children}
    </motion.div>
  )
}
