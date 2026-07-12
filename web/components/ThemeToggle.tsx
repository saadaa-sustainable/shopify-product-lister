'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Moon, Sun } from 'lucide-react'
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
      whileTap={{ scale: 0.99 }}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'flex items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] rounded-lg text-sm font-medium',
        'bg-[var(--bg-white)] border border-[var(--border-primary)]',
        'text-[var(--text-secondary)] transition-[transform,background-color,color] duration-150',
        'hover:text-[var(--text-primary)] hover:bg-[var(--brand-tint)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
      )}
      style={{ visibility: mounted ? 'visible' : 'hidden' }}
    >
      {dark
        ? <Moon className="w-4 h-4" aria-hidden="true" />
        : <Sun className="w-4 h-4" aria-hidden="true" />}
      <span className="hidden sm:block">{dark ? 'Dark' : 'Light'}</span>
    </motion.button>
  )
}
