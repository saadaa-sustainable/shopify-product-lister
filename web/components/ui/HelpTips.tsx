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
        className="flex items-center gap-1.5 text-xs font-medium transition hover:opacity-70"
        style={{ color: 'var(--accent-sand)' }}
      >
        <span className="w-4 h-4 rounded-full border flex items-center justify-center text-[10px] font-bold flex-shrink-0"
          style={{ borderColor: 'var(--accent-sand)', color: 'var(--accent-sand)' }}>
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
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div
              className="mt-2 rounded-xl border p-3 space-y-1.5"
              style={{ background: 'var(--accent-warm-tint)', borderColor: 'var(--border-warm)' }}
            >
              {tips.map((tip, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="flex items-start gap-2 text-xs"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span className="flex-shrink-0">{tip.icon}</span>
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
