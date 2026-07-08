'use client'

import { useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

interface Tip {
  icon: ReactNode
  text: string
}

interface Props {
  tips: Tip[]
  label?: string
}

export default function HelpTips({ tips, label = 'How to use' }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <div className="mt-3">
      <motion.button
        onClick={() => setOpen(o => !o)}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        aria-expanded={open}
        className="flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 -mx-2 text-xs font-medium text-[var(--info-text)] transition-transform hover:text-[var(--reef-cyan)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <span className="w-4 h-4 rounded-full border border-[var(--info-mid)] text-[var(--info-mid)] flex items-center justify-center text-[10px] font-bold flex-shrink-0">
          ?
        </span>
        {label}
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className="text-[10px]"
        >
          ▼
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scaleY: 0.98 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            exit={{ opacity: 0, y: -4, scaleY: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="origin-top"
          >
            <div className="mt-2 rounded-xl border border-[var(--glass-border)] border-l-2 border-l-[var(--info-mid)] bg-[var(--glass-bg)] backdrop-blur-lg p-3 space-y-1.5">
              {tips.map((tip, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="flex items-start gap-2 text-xs text-[var(--text-secondary)]"
                >
                  <span className="flex-shrink-0 text-[var(--info-mid)]">{tip.icon}</span>
                  <span>{tip.text}</span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
