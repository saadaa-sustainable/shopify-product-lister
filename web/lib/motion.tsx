'use client'

import { LazyMotion, domAnimation, m } from 'framer-motion'
import type { Variants, Transition } from 'framer-motion'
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

export const stagger = (delay = 0.06): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: delay, delayChildren: 0.05 } },
})
