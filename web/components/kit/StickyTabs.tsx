'use client'

import { useState, type ReactNode } from 'react'

export interface TabItem {
  id: string
  label: ReactNode
  /** Shown as " · n" after the label. */
  count?: number | string
}

interface Props {
  items: TabItem[]
  /** State mode: controlled value + onChange render buttons. Omit both for anchor mode (#id links). */
  value?: string
  onChange?: (id: string) => void
  label?: string
}

/** Sticky pill track. Anchor mode jumps to `#id` sections; state mode switches views. */
export default function StickyTabs({ items, value, onChange, label = 'On this page' }: Props) {
  const [anchor, setAnchor] = useState(items[0]?.id)
  const active = onChange ? value : anchor
  const text = (t: TabItem) => <>{t.label}{t.count != null && <> · {t.count}</>}</>

  return (
    <nav className="k-tabs" aria-label={label}>
      {items.map(t => {
        const on = t.id === active
        return onChange ? (
          <button key={t.id} type="button" className={on ? 'k-tab on' : 'k-tab'} aria-pressed={on} onClick={() => onChange(t.id)}>
            {text(t)}
          </button>
        ) : (
          <a key={t.id} href={`#${t.id}`} className={on ? 'k-tab on' : 'k-tab'} aria-current={on ? 'location' : undefined} onClick={() => setAnchor(t.id)}>
            {text(t)}
          </a>
        )
      })}
    </nav>
  )
}
