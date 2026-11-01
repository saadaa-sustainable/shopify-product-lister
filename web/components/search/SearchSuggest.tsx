'use client'

// Search box with live suggestions (owner, 2 Nov 2026: "there should be search suggestion when a user is
// typing"). The page passes a pool of things worth suggesting (campaigns, codes, people…); ranking and
// typo-tolerance come from lib/search/fuzzy.ts. ↑ ↓ to move, Enter to pick, Esc to close.

import { useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { rankSuggestions, type Suggestion } from '@/lib/search/fuzzy'
import './search-suggest.css'

export function SearchSuggest<T extends Suggestion>({ value, onChange, onPick, pool, placeholder, ariaLabel, className, style, inputRef }: {
  value: string
  onChange: (v: string) => void
  /** Called when a suggestion is chosen; default puts its label in the box. */
  onPick?: (s: T) => void
  pool: readonly T[]
  placeholder?: string
  ariaLabel?: string
  className?: string
  style?: CSSProperties
  inputRef?: React.Ref<HTMLInputElement>
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const blurT = useRef<number | undefined>(undefined)
  const id = useId()
  const items = useMemo(() => (open ? rankSuggestions(pool, value, 8) : []), [open, pool, value])
  const pick = (s: T) => { if (onPick) onPick(s); else onChange(s.label); setOpen(false) }
  const show = open && items.length > 0 && !(items.length === 1 && items[0].label.toLowerCase() === value.trim().toLowerCase())

  return (
    <div className={`ssg${className ? ` ${className}` : ''}`} style={style}>
      <input
        ref={inputRef}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        role="combobox"
        aria-expanded={show}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={show ? `${id}-${active}` : undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0) }}
        onFocus={() => { window.clearTimeout(blurT.current); setOpen(true) }}
        onBlur={() => { blurT.current = window.setTimeout(() => setOpen(false), 120) }}
        onKeyDown={(e) => {
          if (!show) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % items.length) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + items.length) % items.length) }
          else if (e.key === 'Enter') { e.preventDefault(); pick(items[active]) }
          else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {show && (
        <ul className="ssg-list" id={id} role="listbox">
          {items.map((s, i) => (
            <li key={`${s.kind}|${s.label}`} id={`${id}-${i}`} role="option" aria-selected={i === active} className={i === active ? 'on' : ''}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(s)}>
              <span className="ssg-l">{s.label}</span><span className="ssg-k">{s.kind}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
