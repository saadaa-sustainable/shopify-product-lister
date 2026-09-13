'use client';

import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { backdrop } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  side?: 'left' | 'right';
  width?: number;
  /** Announced to screen readers. Defaults to the nav drawer wording this started as. */
  label?: string;
}

/**
 * Radix-backed slide-in sheet (used for the mobile nav drawer).
 * Flat surface, spring slide, backdrop dim + blur.
 */
export function Sheet({ open, onOpenChange, children, side = 'left', width = 280, label = 'Navigation drawer' }: SheetProps) {
  const isLeft = side === 'left';
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay asChild>
          <motion.div
            variants={backdrop}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-[60]"
            style={{ background: 'rgba(26, 23, 18, 0.38)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)' }}
          />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content asChild>
          <motion.div
            initial={{ x: isLeft ? -width : width, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: isLeft ? -width : width, opacity: 0.6 }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className={cn('solid-card fixed top-0 bottom-0 z-[60] p-0 outline-none')}
            style={{
              [isLeft ? 'left' : 'right']: 0,
              width,
              maxWidth: '85vw',
              borderLeft: isLeft ? 'none' : '1px solid var(--border-primary)',
              borderRight: isLeft ? '1px solid var(--border-primary)' : 'none',
              borderRadius: isLeft ? '0 var(--radius-xl) var(--radius-xl) 0' : 'var(--radius-xl) 0 0 var(--radius-xl)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <DialogPrimitive.Description className="sr-only">{label}</DialogPrimitive.Description>
            {children}
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
