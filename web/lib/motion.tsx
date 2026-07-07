'use client';
import { LazyMotion, domAnimation, m } from 'framer-motion';
import type { Variants, Transition } from 'framer-motion';
import { ReactNode } from 'react';

/* ══════════════════════════════════════════════════════════════
   REEF AURORA — Motion System (v3)
   Spring-first physics for the gradient-studio aesthetic.
   Gentle overshoot on entrances/interactions; reduced-motion
   is respected via the CSS kill-switch in globals.css.
   ══════════════════════════════════════════════════════════════ */

// ── Provider + re-exports (unchanged API) ────────────────────
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      {children}
    </LazyMotion>
  );
}
export { m };

// ── Spring presets ───────────────────────────────────────────
// Soft overshoot — lively but not jarring. The signature Reef feel.
export const springSoft: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 26,
  mass: 0.8,
};
export const springPop: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 22,
  mass: 0.7,
};
export const springSnappy: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 32,
  mass: 0.6,
};

// Legacy ease tokens (kept for any code still referencing them)
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

// ── Variants (all named exports preserved) ───────────────────

export const fadeIn: Variants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.25, ease: EASE_OUT } },
};

export const fadeInUp: Variants = {
  hidden:  { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: springSoft },
};

export const springPopVariant: Variants = {
  hidden:  { opacity: 0, y: 16, scale: 0.96 },
  visible: { opacity: 1, y: 0, scale: 1, transition: springPop },
};
export { springPopVariant as springPopVariants };

export const stagger = {
  container: {
    hidden:  { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.06, delayChildren: 0.05 },
    },
  } as Variants,
  item: fadeInUp,
};

// Result-grid container: above ~24 items, per-child stagger drags, so
// fade the whole grid in once instead. Children keep `stagger.item`.
export function gridContainer(count: number): Variants {
  if (count > 24) {
    return {
      hidden:  { opacity: 0 },
      visible: { opacity: 1, transition: { duration: 0.3, ease: EASE_OUT } },
    };
  }
  return stagger.container;
}

export const listRow: Variants = {
  hidden:  { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: springSnappy },
  exit:    { opacity: 0, y: -8, transition: { duration: 0.15 } },
};

export const modalVariants: Variants = {
  hidden:  { opacity: 0, scale: 0.94, y: 16 },
  visible: { opacity: 1, scale: 1, y: 0, transition: springPop },
  exit:    { opacity: 0, scale: 0.96, y: 12, transition: { duration: 0.18 } },
};

export const backdrop: Variants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.2 } },
  exit:    { opacity: 0, transition: { duration: 0.15 } },
};

export const pageTransition = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: springSoft },
};

// Bouncier hover/tap for interactive cards & tiles.
export const hoverLift = {
  whileHover: { y: -4, transition: springSnappy },
  whileTap:   { y: 0, scale: 0.98, transition: springSnappy },
};

// Magnetic / glow hover for hero tiles (lift + subtle scale).
export const magneticHover = {
  whileHover: { y: -6, scale: 1.015, transition: springPop },
  whileTap:   { y: -1, scale: 0.99, transition: springSnappy },
};

// Gradient pan helper — animate backgroundPosition on a gradient element.
export const gradientPan = {
  animate: { backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'] },
  transition: { duration: 9, ease: 'easeInOut', repeat: Infinity },
};
