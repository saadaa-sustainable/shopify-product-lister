import type { ReactNode } from 'react'

const TONES = {
  ok: 'var(--k-green)',
  warn: 'var(--k-brown)',
  bad: 'var(--k-rust)',
  info: 'var(--k-tone-blue)',
  muted: 'var(--k-mute)',
} as const
export type StatusTone = keyof typeof TONES

/** Dot + word status ("● Live"). */
export function Status({ tone = 'ok', children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className="k-st" style={{ color: TONES[tone] }}>{children}</span>
}

/** JetBrains Mono chip for SKUs, handles, product codes. */
export function IdChip({ children, title }: { children: ReactNode; title?: string }) {
  return <code className="k-id" title={title}>{children}</code>
}

/** Page backdrop: dot grid + three blurred warm orbs. Place inside a `position: relative` parent. */
export function Backdrop() {
  return (
    <div className="k-bd" aria-hidden="true">
      <span className="k-orb" style={{ width: 420, height: 420, left: -140, top: -160, background: 'var(--k-orb-1)' }} />
      <span className="k-orb" style={{ width: 360, height: 360, right: -120, top: 260, background: 'var(--k-orb-2)' }} />
      <span className="k-orb" style={{ width: 380, height: 380, left: '35%', bottom: -180, background: 'var(--k-orb-3)' }} />
    </div>
  )
}
