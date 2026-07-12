'use client';

import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { modalVariants, backdrop } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  width?: number;
}

/**
 * Radix-backed modal preserving the v1 `<Modal open title onClose>` API.
 * Flat surface, spring entrance, Escape + backdrop dismissal, scroll lock,
 * focus trap and aria-modal — all from Radix.
 */
export function Modal({ open, onClose, title, children, width = 520 }: ModalProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay asChild>
          <motion.div
            variants={backdrop}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-[60]"
            style={{
              background: 'rgba(23, 26, 23, 0.48)',
            }}
          />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content asChild>
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className={cn('solid-card fixed left-1/2 top-1/2 z-[60] -translate-x-1/2 -translate-y-1/2')}
            style={{
              width: 'min(92vw, ' + width + 'px)',
              maxHeight: '90vh',
              overflow: 'auto',
              padding: 'var(--space-6)',
              outline: 'none',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {title ? (
              <DialogPrimitive.Title asChild>
                <h2 className="font-display pr-12" style={{ fontSize: 'var(--text-xl)', fontWeight: 700, marginBottom: 'var(--space-4)', color: 'var(--text-primary)' }}>
                  {title}
                </h2>
              </DialogPrimitive.Title>
            ) : (
              <DialogPrimitive.Title className="sr-only">Dialog</DialogPrimitive.Title>
            )}
            {/* Radix requires a Description for a11y; provide an invisible one if none given. */}
            <DialogPrimitive.Description className="sr-only">
              {typeof title === 'string' ? title : 'Dialog'}
            </DialogPrimitive.Description>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--brand-tint)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
            {children}
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
