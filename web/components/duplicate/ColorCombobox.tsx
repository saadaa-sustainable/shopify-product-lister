'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface ColorOption { name: string; rgb: string }

/** Ranks the library against what has been typed: exact first, then prefix, then anywhere.
 *  Exported for the test — "ma" should offer Maroon before Smoke Marl. */
export function rankColors(options: ColorOption[], term: string, limit = 60): ColorOption[] {
  const q = term.trim().toLowerCase()
  if (!q) return options.slice(0, limit)
  const rank = (o: ColorOption) => {
    const n = o.name.toLowerCase()
    if (n === q) return 0
    if (n.startsWith(q)) return 1
    return 2
  }
  return options
    .filter(o => o.name.toLowerCase().includes(q))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .slice(0, limit)
}

/**
 * Colour name picker: type to search the colours the shop already sells, each shown with its
 * swatch, or type a brand-new name and carry on. Same portal-positioned, keyboard-driven
 * mechanism as the DAM's searchable combobox, so the list escapes the card's overflow and
 * flips above the field when there is no room below.
 */
export function ColorCombobox({ value, options, onPick, onType, placeholder, className, style }: {
  value: string
  options: ColorOption[]
  /** An existing colour was chosen — the caller fills in its rgb. */
  onPick: (o: ColorOption) => void
  /** Free text was typed. */
  onType: (v: string) => void
  placeholder?: string
  className?: string
  style?: React.CSSProperties
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listboxId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [rect, setRect] = useState<{ top?: number; bottom?: number; left: number; width: number } | null>(null)

  const reposition = () => {
    const el = inputRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const width = Math.min(Math.max(r.width, 240), window.innerWidth - 16)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    const flip = window.innerHeight - r.bottom < 280 && r.top > window.innerHeight - r.bottom
    setRect(flip ? { bottom: window.innerHeight - r.top + 4, left, width } : { top: r.bottom + 4, left, width })
  }

  useEffect(() => {
    if (!open) return
    reposition()
    const onMove = () => reposition()
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => { window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', onMove) }
  }, [open])

  const shown = rankColors(options, value)
  const activeIndex = active < shown.length ? active : -1
  const isNew = !!value.trim() && !options.some(o => o.name.toLowerCase() === value.trim().toLowerCase())

  useEffect(() => {
    if (open && activeIndex >= 0) document.getElementById(`${listboxId}-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, activeIndex, listboxId])

  return (
    <>
      <input
        ref={inputRef}
        role="combobox"
        aria-label="Color name"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
        type="text"
        value={value}
        autoComplete="off"
        onChange={e => { setActive(-1); onType(e.target.value); if (!open) setOpen(true); reposition() }}
        onFocus={() => { setActive(-1); setOpen(true); reposition() }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault(); setOpen(true); reposition()
            setActive(e.key === 'ArrowDown' ? Math.min(activeIndex + 1, shown.length - 1) : Math.max(0, activeIndex < 0 ? shown.length - 1 : activeIndex - 1))
          } else if (e.key === 'Enter' && open && activeIndex >= 0) {
            e.preventDefault(); onPick(shown[activeIndex]); setOpen(false)
          } else if (e.key === 'Escape' && open) {
            e.preventDefault(); e.stopPropagation(); setOpen(false)
          }
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        className={className}
        style={style}
      />
      {open && rect && createPortal(
        <ul
          id={listboxId}
          role="listbox"
          style={{ position: 'fixed', top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width, zIndex: 2100, maxHeight: 260 }}
          className="overflow-auto rounded-[10px] border py-1 bg-[var(--bg-white)] border-[var(--border-primary)] shadow-[var(--shadow-md)]"
        >
          {isNew && (
            <li className="px-3 py-1.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              New colour — type its rgb value next to the name.
            </li>
          )}
          {shown.length === 0 ? (
            !isNew && <li className="px-3 py-2 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>No colours on file</li>
          ) : shown.map((o, i) => (
            <li key={o.name}>
              <button
                type="button"
                id={`${listboxId}-${i}`}
                role="option"
                aria-selected={o.name.toLowerCase() === value.trim().toLowerCase()}
                tabIndex={-1}
                onMouseDown={e => e.preventDefault()}
                onClick={() => { onPick(o); setOpen(false) }}
                onMouseEnter={() => setActive(i)}
                style={i === activeIndex ? { background: 'var(--brand-tint)' } : undefined}
                className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition-colors hover:bg-[var(--brand-tint)]"
              >
                <span className="h-5 w-5 flex-shrink-0 rounded-full border" style={{ background: o.rgb, borderColor: 'var(--border-strong)' }} />
                <span className="min-w-0 flex-1 truncate text-[12.5px]" style={{ color: 'var(--text-primary)' }}>{o.name}</span>
                <span className="flex-shrink-0 font-mono text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>{o.rgb}</span>
              </button>
            </li>
          ))}
        </ul>,
        document.body
      )}
    </>
  )
}
