'use client'

import { useEffect, useState } from 'react'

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
    <button
      onClick={toggle}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-all hover:opacity-80 active:scale-95"
      style={{
        borderColor: 'var(--border2)',
        background: 'var(--surface2)',
        color: 'var(--text2)',
        visibility: mounted ? 'visible' : 'hidden',
      }}
    >
      <span className="text-base leading-none">{dark ? '🌙' : '☀️'}</span>
      <span className="hidden sm:block">{dark ? 'Dark Mode' : 'Light Mode'}</span>
    </button>
  )
}
