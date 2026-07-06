'use client'

import { useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { springSnappy, stagger, listItem } from '@/lib/motion'
import { IconInfo, IconChevronDown } from '@/components/ui/icons'

interface Tip {
  icon?: ReactNode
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
        whileTap={{ scale: 0.97 }}
        transition={springSnappy}
        aria-expanded={open}
        className="microlabel flex items-center gap-1.5 cursor-pointer transition hover:opacity-70"
        style={{ color: 'var(--accent-text)' }}
      >
        <IconInfo size={13} className="flex-shrink-0" />
        {label}
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={springSnappy}
          className="inline-flex"
        >
          <IconChevronDown size={12} />
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            <motion.div
              variants={stagger(0.04)}
              initial="hidden"
              animate="visible"
              className="mt-2 rounded-lg p-3 space-y-1.5"
              style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-soft)' }}
            >
              {tips.map((tip, i) => (
                <motion.div
                  key={i}
                  variants={listItem}
                  className="flex items-start gap-2 text-xs"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {tip.icon ? (
                    <span aria-hidden className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center" style={{ color: 'var(--accent-text)' }}>
                      {tip.icon}
                    </span>
                  ) : (
                    <span
                      aria-hidden
                      className="w-1 h-1 rounded-full flex-shrink-0 mt-1.5"
                      style={{ background: 'var(--accent)' }}
                    />
                  )}
                  <span>{tip.text}</span>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
