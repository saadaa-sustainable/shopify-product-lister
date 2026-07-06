'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { IconSun, IconMoon } from '@/components/ui/icons'

export default function ThemeToggle() {
  const [dark, setDark] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    setDark(document.documentElement.classList.contains('dark'))
  }, [])

  function toggle() {
    const next = !dark
    setDark(next)
    if (next) {
      document.documentElement.classList.add('dark')
      document.documentElement.style.colorScheme = 'dark'
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      document.documentElement.style.colorScheme = 'light'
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
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors"
      style={{
        borderColor: 'var(--border-mid)',
        background: 'var(--bg-muted)',
        color: 'var(--text-secondary)',
        visibility: mounted ? 'visible' : 'hidden',
        minHeight: 36,
      }}
    >
      <span className="relative w-4 h-4 inline-flex items-center justify-center">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={dark ? 'moon' : 'sun'}
            initial={{ rotate: -90, opacity: 0, scale: 0.5 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: 90, opacity: 0, scale: 0.5 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            className="inline-flex"
          >
            {dark ? <IconMoon size={15} /> : <IconSun size={15} />}
          </motion.span>
        </AnimatePresence>
      </span>
      <span className="hidden sm:block">{dark ? 'Dark' : 'Light'}</span>
    </motion.button>
  )
}
