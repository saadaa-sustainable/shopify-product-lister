'use client';

import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { modalVariants, backdrop } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  width?: number;
}

/**
 * Radix-backed modal preserving the v1 `<Modal open title onClose>` API.
 * Glass surface, spring entrance, Escape + backdrop dismissal, scroll lock,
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
              background: 'rgba(26, 23, 18, 0.42)',
              backdropFilter: 'blur(4px)',
              WebkitBackdropFilter: 'blur(4px)',
            }}
          />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content asChild>
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className={cn('glass-card fixed left-1/2 top-1/2 z-[60] -translate-x-1/2 -translate-y-1/2')}
            style={{
              width: 'min(92vw, ' + width + 'px)',
              maxHeight: '90vh',
              overflow: 'auto',
              padding: 'var(--space-6)',
              outline: 'none',
              boxShadow: 'var(--shadow-xl)',
            }}
          >
            {title && (
              <DialogPrimitive.Title asChild>
                <h2 className="font-display" style={{ fontSize: 'var(--text-xl)', fontWeight: 700, marginBottom: 'var(--space-4)', color: 'var(--text-primary)' }}>
                  {title}
                </h2>
              </DialogPrimitive.Title>
            )}
            {/* Radix requires a Description for a11y; provide an invisible one if none given. */}
            <DialogPrimitive.Description className="sr-only">
              {typeof title === 'string' ? title : 'Dialog'}
            </DialogPrimitive.Description>
            {children}
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
