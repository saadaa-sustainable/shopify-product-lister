'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

/**
 * Dark-mode switch in the sidebar footer, shaped like a nav row: icon tile + label +
 * track. On the collapsed rail the label and track fade out and only the icon tile
 * remains — an icon button that still reads "Dark mode" to screen readers.
 */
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
    document.documentElement.classList.toggle('dark', next)
    try { localStorage.setItem('theme', next ? 'dark' : 'light') } catch { /* storage blocked */ }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title="Dark mode"
      onClick={toggle}
      disabled={!mounted}
      className="k-sb-item k-hl k-rail-theme w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      style={{ visibility: mounted ? 'visible' : 'hidden' }}
    >
      <span className="k-sb-tile">{dark ? <Moon size={17} aria-hidden /> : <Sun size={17} aria-hidden />}</span>
      <span className="k-rail-fade k-rail-label">Dark mode</span>
      <span className="k-rail-fade k-rail-track" data-on={dark || undefined} aria-hidden />
    </button>
  )
}
