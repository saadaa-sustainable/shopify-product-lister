'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Moon, Sun } from 'lucide-react'
import { springPop } from '@/lib/motion'
import { cn } from '@/lib/utils'

export default function ThemeToggle() {
  const [dark, setDark] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const isDark = document.documentElement.classList.contains('dark')
    setDark(isDark)
  }, [])

  function toggle() {
    const next = !dark
    setDark(next)
    if (next) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme', 'light')
    }
  }

  return (
    <motion.button
      onClick={toggle}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.94 }}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'flex items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] rounded-full text-sm font-medium',
        'bg-[var(--glass-bg)] border border-[var(--glass-border)] backdrop-blur-[var(--glass-blur)]',
        'text-[var(--text-secondary)] transition-[transform,opacity] shadow-[var(--shadow-xs)]',
        'hover:text-[var(--text-primary)] hover:border-[var(--reef-teal)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
      )}
      style={{ visibility: mounted ? 'visible' : 'hidden' }}
    >
      {/* Animated sun ↔ moon swap: outgoing icon rotates away, incoming springs in */}
      <span className="relative w-4 h-4 shrink-0" aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={dark ? 'moon' : 'sun'}
            initial={{ rotate: -90, scale: 0.4, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1, transition: springPop }}
            exit={{ rotate: 90, scale: 0.4, opacity: 0, transition: { duration: 0.15 } }}
            className="absolute inset-0 flex items-center justify-center"
          >
            {dark
              ? <Moon className="w-4 h-4 text-[var(--reef-teal)]" />
              : <Sun className="w-4 h-4 text-[var(--accent-amber)]" />}
          </motion.span>
        </AnimatePresence>
      </span>
      <span className="hidden sm:block">{dark ? 'Dark' : 'Light'}</span>
    </motion.button>
  )
}
