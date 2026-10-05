import Link from 'next/link'
import type { CSSProperties } from 'react'
import Glyph, { type GlyphKind } from './Glyph'

export interface InstTileProps {
  href: string
  glyph: GlyphKind
  name: string
  /** One-line "what it does" (hidden on phones). */
  does?: string
  /** Live fact at the bottom, brown. */
  fact?: string
  /** Tone colour for the top rule, wash and glyph chip. Default kit amber. */
  tone?: string
  /** Entrance stagger (ms). */
  delayMs?: number
}

/** Instrument tile — a tool launcher with a tone top rule, radial wash and glyph chip. */
export default function InstTile({ href, glyph, name, does, fact, tone, delayMs }: InstTileProps) {
  const style = { ...(tone ? { '--c': tone } : null), ...(delayMs != null ? { animationDelay: `${delayMs}ms` } : null) } as CSSProperties
  return (
    <Link href={href} className="k-inst k-hl k-rise" style={style}>
      <span className="k-inst-wash" />
      <span className="k-inst-head"><span className="k-inst-glyph"><Glyph kind={glyph} size={26} /></span>{name}</span>
      {does && <span className="k-inst-does">{does}</span>}
      {fact && <span className="k-inst-fact">{fact}</span>}
    </Link>
  )
}
