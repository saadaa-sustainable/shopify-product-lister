import type { HTMLAttributes } from 'react'

export interface KCardProps extends HTMLAttributes<HTMLElement> {
  /** Yellow ring + halo, top rule stays drawn. */
  selected?: boolean
}

/**
 * Kit card: 3px gradient rule draws in on hover / when selected. With `onClick`
 * it renders as a toggle button (aria-pressed); otherwise a plain div.
 */
export default function KCard({ selected, className, ...rest }: KCardProps) {
  const cls = ['k-card', 'k-hl', selected && 'on', className].filter(Boolean).join(' ')
  if (rest.onClick) {
    return <button type="button" aria-pressed={selected === undefined ? undefined : selected} {...rest} className={cls} />
  }
  return <div {...rest} className={cls} />
}
