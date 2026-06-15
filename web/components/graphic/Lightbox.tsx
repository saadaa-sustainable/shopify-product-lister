'use client'

import { AnimatePresence, motion } from 'framer-motion'

interface LightboxProps {
  /** Image URL to show, or null when closed. */
  url: string | null
  onClose: () => void
}

export default function Lightbox({ url, onClose }: LightboxProps) {
  return (
    <AnimatePresence>
      {url && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.88)' }}
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <motion.img
            src={url}
            alt=""
            className="rounded-xl object-contain"
            style={{ maxWidth: '92vw', maxHeight: '88vh' }}
            onClick={e => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
          />
          <button
            className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full text-white transition active:scale-95"
            style={{ background: 'rgba(255,255,255,0.18)' }}
            onClick={onClose}
            aria-label="Close"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
          <p className="absolute bottom-5 text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Press Esc to close</p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
