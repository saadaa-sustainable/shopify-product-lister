'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Toggle } from '@/components/ui/Toggle'

export default function ThemeToggle() {
  const [dark, setDark] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const isDark = document.documentElement.classList.contains('dark')
    setDark(isDark)
  }, [])

  function toggle(next: boolean) {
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
    <div
      className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-2 text-[var(--text-secondary)]"
      style={{ visibility: mounted ? 'visible' : 'hidden' }}
    >
      {dark
        ? <Moon className="w-4 h-4" aria-hidden="true" />
        : <Sun className="w-4 h-4" aria-hidden="true" />}
      <Toggle checked={dark} onChange={toggle} label="Dark mode" disabled={!mounted} />
    </div>
  )
}
