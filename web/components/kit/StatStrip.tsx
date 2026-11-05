import type { CSSProperties, ReactNode } from 'react'

export interface Stat {
  value: ReactNode
  label: ReactNode
  /** Dot colour before the label (any CSS colour / kit token). */
  tone?: string
}

/** Decorative palette tones (blue, violet, amber, teal…) read as noise next to a number:
 *  only meaning-carrying colours (attention, ok, the brand) keep their hue. */
const dotColour = (tone: string) => (/--k-tone-/.test(tone) ? 'var(--k-mute-2)' : tone)

/** Equal-column stat strip with hairline dividers; folds to 2 columns when narrow. */
export default function StatStrip({ items, label = 'Summary' }: { items: Stat[]; label?: string }) {
  return (
    <div className="k-stat-c">
      <section className="k-stat" aria-label={label} style={{ '--n': items.length } as CSSProperties}>
        {items.map((s, i) => (
          <div key={i}>
            <span className="k-sv">{s.value}</span>
            <span className="k-sl">
              {s.tone && <span className="k-dot" style={{ background: dotColour(s.tone) }} />}
              {s.label}
            </span>
          </div>
        ))}
      </section>
    </div>
  )
}
