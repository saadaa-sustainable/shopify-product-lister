import type { CSSProperties } from 'react'

const R = 44
const CIRC = 2 * Math.PI * R
/** 24 tick marks at radius 52→56, pre-computed once (they never change). */
const TICKS = Array.from({ length: 24 }, (_, k) => {
  const t = (k / 24) * Math.PI * 2
  return { x1: Math.cos(t) * 52, y1: Math.sin(t) * 52, x2: Math.cos(t) * 56, y2: Math.sin(t) * 56 }
})

/** Arc + end-dot geometry for a 0–100 value (clamped). Exported for tests. */
export function ringGeometry(value: number) {
  const p = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0))
  const a = (p / 100) * Math.PI * 2
  return { pct: p, circ: CIRC, offset: CIRC * (1 - p / 100), dotX: Math.cos(a) * R, dotY: Math.sin(a) * R }
}

export interface CoverRingProps {
  /** 0–100. */
  value: number
  label?: string
  sub?: string
  /** Arc colour. Default kit amber. */
  color?: string
  /** Text in the middle; defaults to `${value}%`. Rendered as HTML, not SVG text. */
  display?: string
  /** Stagger when several rings sit together (ms). */
  delayMs?: number
  size?: number
}

/** Coverage ring: 24 ticks, track, arc that draws in once, glowing end dot. */
export default function CoverRing({ value, label, sub, color = 'var(--k-tone-amber)', display, delayMs = 0, size = 96 }: CoverRingProps) {
  const g = ringGeometry(value)
  const delay = delayMs ? { animationDelay: `${300 + delayMs}ms` } : undefined
  return (
    <div className="k-ringcard">
      <div className="k-ringwrap" style={{ '--size': `${size}px` } as CSSProperties}>
        <svg viewBox="-60 -60 120 120" fill="none" aria-hidden="true">
          <g transform="rotate(-90)">
            {TICKS.map((t, i) => (
              <line key={i} x1={t.x1.toFixed(1)} y1={t.y1.toFixed(1)} x2={t.x2.toFixed(1)} y2={t.y2.toFixed(1)} stroke="var(--k-ring-tick)" strokeWidth={1.4} />
            ))}
            <circle r={R} stroke="var(--k-ring-track)" strokeWidth={7} />
            {g.pct > 0 && (
              <>
                <circle
                  className="k-ring-arc" r={R} stroke={color} strokeWidth={7} strokeLinecap="round"
                  strokeDasharray={g.circ.toFixed(1)} strokeDashoffset={g.offset.toFixed(1)}
                  style={{ '--circ': g.circ.toFixed(1), ...delay } as CSSProperties}
                />
                <circle
                  className="k-ring-glow" cx={g.dotX.toFixed(1)} cy={g.dotY.toFixed(1)} r={4.5} fill={color}
                  style={{ filter: `drop-shadow(0 0 4px ${color})`, ...(delayMs ? { animationDelay: `${1300 + delayMs}ms` } : null) }}
                />
              </>
            )}
          </g>
        </svg>
        <span className="k-ringval">{display ?? `${Math.round(g.pct)}%`}</span>
      </div>
      {label && <span className="k-ringlbl">{label}</span>}
      {sub && <span className="k-ringsub">{sub}</span>}
    </div>
  )
}
