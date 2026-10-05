import type { ReactNode } from 'react'
import Glyph, { type GlyphKind } from './Glyph'

export interface PageHeroProps {
  /** Small brown caps line above the title. */
  kicker?: ReactNode
  /** 14px glyph before the kicker. */
  glyph?: GlyphKind
  title: ReactNode
  /** Black/yellow pill after the title (e.g. 121, "4 runs"). */
  count?: ReactNode
  text?: ReactNode
  /** Buttons — use `k-btn` / `k-btn k-btn--y` / `k-btn k-btn--k`. */
  actions?: ReactNode
  /** Right column (≤420px): rings, a diagram. Stacks under the text when narrow. No drawn scenes. */
  art?: ReactNode
}

/** Cream hero card that replaces AppShell's classic header on migrated pages. */
export default function PageHero({ kicker, glyph, title, count, text, actions, art }: PageHeroProps) {
  return (
    <div className="k-hero-c">
      <header className={art ? 'k-hero' : 'k-hero k-hero--solo'}>
        <div className="k-hero-txt">
          {(kicker || glyph) && (
            <span className="k-kick">
              {glyph && <Glyph kind={glyph} size={14} />}
              {kicker}
            </span>
          )}
          <h1 className="k-h1">
            {title}
            {count != null && <span className="k-count">{count}</span>}
          </h1>
          {text && <p className="k-text">{text}</p>}
          {actions && <div className="k-acts">{actions}</div>}
        </div>
        {art && <div className="k-art">{art}</div>}
      </header>
    </div>
  )
}
