import type { CSSProperties, ReactNode } from 'react'

export interface Stat {
  value: ReactNode
  label: ReactNode
  /** Dot colour before the label (any CSS colour / kit token). */
  tone?: string
}

/** Equal-column stat strip with hairline dividers; folds to 2 columns when narrow. */
export default function StatStrip({ items, label = 'Summary' }: { items: Stat[]; label?: string }) {
  return (
    <div className="k-stat-c">
      <section className="k-stat" aria-label={label} style={{ '--n': items.length } as CSSProperties}>
        {items.map((s, i) => (
          <div key={i}>
            <span className="k-sv">{s.value}</span>
            <span className="k-sl">
              {s.tone && <span className="k-dot" style={{ background: s.tone }} />}
              {s.label}
            </span>
          </div>
        ))}
      </section>
    </div>
  )
}
