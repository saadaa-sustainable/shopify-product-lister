'use client';
import { LazyMotion, domAnimation, m } from 'framer-motion';
import type { Variants } from 'framer-motion';
import { ReactNode } from 'react';

// ── Motion provider (preserved) ───────────────────────────────
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      {children}
    </LazyMotion>
  );
}

// Re-export m (preserved)
export { m };

// ── Duration + easing constants ───────────────────────────────
// All curves are pure ease-out — NO bounce/overshoot per DESIGN.md
const DUR = { fast: 0.15, base: 0.25, slow: 0.4 };
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];   // easeOutQuint

// ── Variants ──────────────────────────────────────────────────

export const fadeIn: Variants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DUR.base, ease: EASE_OUT } },
};

export const fadeInUp: Variants = {
  hidden:  { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
};

export const stagger = {
  container: {
    hidden:  { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
  } as Variants,
  item: fadeInUp,
};

// Result-grid container that scales gracefully with item count. Above ~24
// items, per-child stagger (0.05s) becomes a multi-second cascade that dribbles
// in data already in hand — so fade the whole grid in once instead. Children
// keep `stagger.item`; with no staggerChildren they animate together.
export function gridContainer(count: number): Variants {
  if (count > 24) {
    return {
      hidden:  { opacity: 0 },
      visible: { opacity: 1, transition: { duration: DUR.base, ease: EASE_OUT } },
    };
  }
  return stagger.container;
}

export const listRow: Variants = {
  hidden:  { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: { duration: DUR.fast, ease: EASE_OUT } },
  exit:    { opacity: 0, y: -6, transition: { duration: DUR.fast } },
};

export const modalVariants: Variants = {
  hidden:  { opacity: 0, scale: 0.97, y: 8 },
  visible: { opacity: 1, scale: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
  exit:    { opacity: 0, scale: 0.97, y: 8, transition: { duration: DUR.fast } },
};

export const backdrop: Variants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DUR.base } },
  exit:    { opacity: 0, transition: { duration: DUR.fast } },
};

export const pageTransition = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
};

export const hoverLift = {
  whileHover: { y: -2 },
  whileTap:   { y: 0, scale: 0.98 },
};
