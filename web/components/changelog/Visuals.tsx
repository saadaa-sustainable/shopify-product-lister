'use client'

import { useState } from 'react'
import { dayLabel, smoothPath } from '@/lib/website-changelog'

/* Duotone glyph fills, from the DAM dashboard kit (dx-kit.tsx): paper, brand accent, rust, sand, edit green. */
const PAPER = 'var(--bg-white)'
const ACCENT = 'var(--brand-primary)'
const RUST = '#B25A2B'
const SAND = '#C9A882'
const EDIT = '#4A8F5E'

/** The DAM DxGlyph shapes used on the stats strip; each loops one small motion. */
export function ClGlyph({ kind, size = 28 }: { kind: 'calendar' | 'alarm' | 'clipboard'; size?: number }) {
  const p = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, className: 'flex-none text-[var(--text-primary)]' }
  if (kind === 'calendar') return (
    <svg {...p}>
      <rect x="3.6" y="5.2" width="16.8" height="15.4" rx="2.4" fill={PAPER} />
      <path d="M3.6 9.8V7.6A2.4 2.4 0 0 1 6 5.2h12a2.4 2.4 0 0 1 2.4 2.4v2.2Z" fill={ACCENT} />
      <path d="M8 3.4v3.4M16 3.4v3.4" />
      <g className="cl-dx-page"><path d="M6.8 12h10.4v6H6.8Z" fill={PAPER} stroke="none" /><circle cx="9.6" cy="14.8" r="1.1" fill={RUST} stroke="none" /><path d="M12.4 14.8h3" stroke={SAND} /></g>
    </svg>
  )
  if (kind === 'alarm') return (
    <svg {...p}>
      <g className="cl-dx-shake">
        <path d="M3.6 6.8a3 3 0 0 1 4.2-3.4M20.4 6.8a3 3 0 0 0-4.2-3.4" fill={RUST} />
        <circle cx="12" cy="13" r="7" fill={PAPER} />
        <path d="M12 9.4V13l2.4 1.6" />
        <path d="M7.2 19.4 6 21M16.8 19.4 18 21" />
      </g>
    </svg>
  )
  return (
    <svg {...p}>
      <rect x="5" y="4.4" width="14" height="16.8" rx="2" fill={PAPER} />
      <path d="M9 3h6v3.2H9Z" fill={ACCENT} />
      <path d="M8.4 10.4h7.2M8.4 13.6h5" stroke={SAND} />
      <path className="cl-dx-write" d="m8.6 17.2 1.4 1.2 2.8-2.6" stroke={EDIT} strokeWidth="1.7" />
    </svg>
  )
}

/** Small static calendar for the day headers. */
export function DayGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-[var(--text-link)]">
      <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  )
}

const short = (day: string) => dayLabel(day).replace(/ \d{4}$/, '')

/**
 * Changes per day over the last 30 days. Full: grid, busiest-day marker, breathing halo on today,
 * axis labels. Compact (phones): line, area and today's dot only.
 */
export function PulseChart({ days, compact }: { days: { day: string; count: number }[]; compact?: boolean }) {
  if (days.length < 2) return null
  const W = compact ? 358 : 380, H = compact ? 60 : 150
  const L = compact ? 8 : 16, R = compact ? 350 : 366, base = compact ? 52 : 122, top = compact ? 10 : 29
  const max = Math.max(1, ...days.map(d => d.count))
  const pts = days.map((d, i): [number, number] => [L + (i * (R - L)) / (days.length - 1), base - (d.count / max) * (base - top)])
  const line = smoothPath(pts, base)
  const area = `${line} L${R} ${base} L${L} ${base} Z`
  const peakI = days.reduce((b, d, i) => (d.count > days[b].count ? i : b), 0)
  const peak = days[peakI], end = pts[pts.length - 1], today = days[days.length - 1]
  const [px, py] = pts[peakI]
  const leftward = px > W * 0.62
  const label = `${peak.count} · ${short(peak.day)}, busiest day`
  const aria = `Changes per day over the last 30 days${peak.count ? `, peaking at ${peak.count} on ${short(peak.day)}` : ''}; ${today.count} today`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" fill="none" role="img" aria-label={aria}>
      {compact
        ? <path d={`M${L} ${base}H${R}`} style={{ stroke: 'var(--border-soft)' }} />
        : <path d={`M${L} ${base}H${R}M${L} ${(base + top) / 2}H${R}M${L} ${top}H${R}`} style={{ stroke: 'var(--border-soft)' }} strokeWidth="1" />}
      <path className="cl-fade" d={area} style={{ fill: 'var(--brand-primary)' }} fillOpacity="0.18" />
      <path className="cl-draw" pathLength={1} d={line} style={{ stroke: 'var(--text-link)' }} strokeWidth={compact ? 1.8 : 2} strokeLinecap="round" strokeLinejoin="round" />
      {!compact && peak.count > 0 && peakI !== days.length - 1 && (
        <g>
          <circle cx={px} cy={py} r="3.5" style={{ fill: 'var(--bg-white)', stroke: 'var(--text-link)' }} strokeWidth="1.8" />
          <text x={leftward ? px - 8 : px + 8} y={Math.max(11, py + 4)} textAnchor={leftward ? 'end' : 'start'} fontSize="10.5" fontWeight="600" style={{ fill: 'var(--text-mid)' }}>{label}</text>
        </g>
      )}
      <g>
        {!compact && <circle className="cl-halo" cx={end[0]} cy={end[1]} r="9" style={{ fill: 'var(--brand-primary)' }} fillOpacity="0.45" />}
        <circle cx={end[0]} cy={end[1]} r={compact ? 3.5 : 4} style={{ fill: 'var(--brand-primary)', stroke: 'var(--text-primary)' }} strokeWidth={compact ? 1.4 : 1.5} />
      </g>
      {!compact && (
        <>
          <text x={L} y="142" fontSize="10.5" style={{ fill: 'var(--text-tertiary)' }}>{short(days[0].day)}</text>
          <text x={R} y="142" textAnchor="end" fontSize="10.5" style={{ fill: 'var(--text-tertiary)' }}>Today · {today.count}</text>
        </>
      )}
    </svg>
  )
}

/** Last-12-weeks bars; they grow in once, staggered; the current week in brand yellow. */
export function WeekBars({ weeks, compact }: { weeks: { start: string; count: number }[]; compact?: boolean }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...weeks.map(w => w.count))
  const H = compact ? 16 : 30
  const last = weeks.length - 1
  return (
    <div className={`flex items-end ${compact ? 'gap-[3px]' : 'gap-[5px]'}`} style={{ height: H }} onMouseLeave={() => setHover(null)}
      role="img" aria-label={`Changes per week over the last 12 weeks: ${weeks.map(w => w.count).join(', ')}`}>
      {weeks.map((w, i) => (
        <span key={w.start} className="cl-bar block rounded-[2px]" onMouseEnter={() => setHover(i)}
          title={`Week of ${short(w.start)} · ${w.count} ${w.count === 1 ? 'change' : 'changes'}`}
          style={{
            width: compact ? 4 : 6, height: Math.max(3, Math.round((w.count / max) * H)), animationDelay: `${i * 45}ms`,
            background: i === last ? 'var(--brand-primary)' : hover === i ? 'var(--text-tertiary)' : 'var(--border-warm)',
          }} />
      ))}
    </div>
  )
}

/** Hand-drawn Before → After arrow: curved sideways on wide panels, downward when stacked. */
export function CurvedArrow({ vertical }: { vertical?: boolean }) {
  return vertical ? (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ stroke: 'var(--text-link)' }}>
      <path className="cl-draw" pathLength={1} d="M12 4 C 4 12, 4 22, 16 30" />
      <path className="cl-draw" pathLength={1} style={{ animationDelay: '.6s' }} d="M16 23l0.5 7.2-7 .8" />
    </svg>
  ) : (
    <svg width="40" height="34" viewBox="0 0 40 34" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ stroke: 'var(--text-link)' }}>
      <path className="cl-draw" pathLength={1} d="M4 22 C 12 4, 26 4, 34 16" />
      <path className="cl-draw" pathLength={1} style={{ animationDelay: '.6s' }} d="M27 15l7 1.5 1-7" />
    </svg>
  )
}
