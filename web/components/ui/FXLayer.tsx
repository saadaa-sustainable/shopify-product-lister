'use client'

import { useEffect } from 'react'

/*
 * Global pointer tracker for `.spotlight` surfaces (spec §3).
 * One delegated listener; writes --mx/--my custom props on the
 * hovered spotlight element. Renders nothing.
 */
export default function FXLayer() {
  useEffect(() => {
    let raf = 0
    function onMove(e: PointerEvent) {
      const el = (e.target as Element | null)?.closest?.('.spotlight') as HTMLElement | null
      if (!el) return
      if (raf) cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - r.left}px`)
        el.style.setProperty('--my', `${e.clientY - r.top}px`)
      })
    }
    document.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      document.removeEventListener('pointermove', onMove)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return null
}
