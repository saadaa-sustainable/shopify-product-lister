'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Moon, Sun } from 'lucide-react'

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
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.95 }}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors"
      style={{
        borderColor: 'var(--border-mid)',
        background: 'var(--bg-muted)',
        color: 'var(--text-secondary)',
        visibility: mounted ? 'visible' : 'hidden',
      }}
    >
      <motion.span
        initial={false}
        animate={{ rotate: dark ? 0 : 360 }}
        transition={{ duration: 0.3 }}
        className="flex items-center leading-none"
        aria-hidden="true"
      >
        {dark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </motion.span>
      <span className="hidden sm:block">{dark ? 'Dark' : 'Light'}</span>
    </motion.button>
  )
}
