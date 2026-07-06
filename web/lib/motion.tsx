'use client'

import { LazyMotion, domAnimation, m } from 'framer-motion'
import type { TargetAndTransition, Variants, Transition } from 'framer-motion'
import { ReactNode } from 'react'

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      {children}
    </LazyMotion>
  )
}

export { m }

/* ── Design v2 motion tokens ─────────────────────────────────
   One physics vocabulary app-wide. Spec §6:
   docs/redesign/2026-07-07-design-v2-obsidian-spec.md          */

export const spring: Transition = { type: 'spring', stiffness: 420, damping: 32, mass: 0.9 }
export const springSnappy: Transition = { type: 'spring', stiffness: 600, damping: 34 }
export const springSoft: Transition = { type: 'spring', stiffness: 220, damping: 28 }
export const easeOut = [0.22, 1, 0.36, 1] as const

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14, filter: 'blur(4px)' },
  visible: {
    opacity: 1, y: 0, filter: 'blur(0px)',
    transition: { duration: 0.45, ease: easeOut },
  },
}

export const fadeScale: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: spring },
}

export const listItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: springSnappy },
}

const staggerFn = (delay = 0.06): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: delay, delayChildren: 0.05 } },
})

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.3, ease: easeOut } },
}

export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: spring },
}

export const gridContainer = (count = 0): Variants => ({
  hidden: {},
  visible: {
    transition: {
      staggerChildren: count > 18 ? 0.02 : 0.045,
      delayChildren: 0.04,
    },
  },
})

export const listRow: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: springSnappy },
  exit: { opacity: 0, y: -6, transition: { duration: 0.18, ease: easeOut } },
}

export const modalVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  visible: { opacity: 1, scale: 1, y: 0, transition: springSnappy },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: { duration: 0.16, ease: easeOut } },
}

export const backdrop: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: easeOut } },
  exit: { opacity: 0, transition: { duration: 0.16, ease: easeOut } },
}

export const pageTransition = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.28, ease: easeOut } },
} satisfies Record<string, TargetAndTransition>

export const hoverLift = {
  whileHover: { y: -2, transition: springSnappy },
  whileTap: { scale: 0.98, transition: springSnappy },
}

export const stagger = Object.assign(staggerFn, {
  container: staggerFn(),
  item: fadeInUp,
})
