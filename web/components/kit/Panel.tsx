import type { HTMLAttributes, ReactNode } from 'react'
import Glyph, { type GlyphKind } from './Glyph'

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode
  sub?: ReactNode
  /** 24px glyph in a cream chip before the title. */
  glyph?: GlyphKind
  /** Right side of the header row. */
  actions?: ReactNode
  /** Dashed cream variant (schedules, "tonight" boxes). */
  soft?: boolean
}

/** Kit panel (radius 22, warm shadow) with an optional glyph-chip header. */
export default function Panel({ title, sub, glyph, actions, soft, className, children, ...rest }: PanelProps) {
  return (
    <section className={['k-panel', soft && 'k-panel--soft', className].filter(Boolean).join(' ')} {...rest}>
      {(title || glyph || actions) && (
        <div className="k-phead">
          {glyph && <span className="k-chip"><Glyph kind={glyph} size={24} /></span>}
          <span className="k-phead-txt">
            {title && <h2 className="k-pt">{title}</h2>}
            {sub && <span className="k-ps">{sub}</span>}
          </span>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
