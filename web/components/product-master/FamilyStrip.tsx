import { cdnImg } from '@/lib/cdn'
import { FAMILY_STRIP_MAX } from '@/lib/master-hub'

/**
 * A product code's colour photos, side by side — the DAM Master Hub's ProductThumb
 * pattern (components/forms/FormArt.tsx) widened to the whole family: Shopify CDN
 * asked for 2.5x the tile, garment contained on cream (never cropped), hanger when
 * there is no photo. The card strip always lays out 4 slots, so every card in a
 * board is the same height with 0, 1 or 4 photos.
 */
const TILE = { card: 80, row: 24, pop: 96 } as const

function Hanger({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="#B6AE9C" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 7.4v-.6c0-.9.7-1.6 1.6-1.6a1.6 1.6 0 1 0-1.6-1.6" /><path d="M12 7.6 3.6 12.8c-.6.4-.3 1.3.4 1.3h16c.7 0 1-.9.4-1.3L12 7.6Z" />
    </svg>
  )
}

export function FamilyStrip({ images = [], colors = 0, variant = 'card', label }: {
  images?: string[]
  /** Colour count of the family — anything past the shown photos becomes "+N". */
  colors?: number
  variant?: keyof typeof TILE
  label: string
}) {
  const tile = TILE[variant]
  const shown = images.slice(0, FAMILY_STRIP_MAX)
  // "+N" only counts colours beyond the photos shown — with no photos at all it would read "+1" next to "No photos".
  const more = shown.length ? Math.max(colors, images.length) - shown.length : 0
  const photo = (url: string, i: number) => (
    // eslint-disable-next-line @next/next/no-img-element -- Shopify CDN thumbnails, sized by the CDN
    <img src={cdnImg(url, tile, 2.5)} alt={i === 0 ? label : ''} width={tile} height={Math.round(tile * 4 / 3)}
      loading="lazy" decoding="async" onError={e => { e.currentTarget.style.visibility = 'hidden' }} />
  )

  if (variant === 'card') {
    return (
      <span className="mh-strip" aria-label={shown.length ? `${label}: ${Math.max(colors, images.length)} colours` : `${label}: no photos yet`}>
        {Array.from({ length: FAMILY_STRIP_MAX }, (_, i) => (
          <span key={i} className={shown[i] || !shown.length ? 'mh-ph' : 'mh-ph mh-ph--blank'}>{shown[i] && photo(shown[i], i)}</span>
        ))}
        {!shown.length && <span className="mh-strip__none"><Hanger size={22} /> No Shopify photos yet</span>}
        {more > 0 && <span className="mh-strip__more">+{more}</span>}
      </span>
    )
  }

  return (
    <span className={`mh-row-strip mh-row-strip--${variant}`} style={{ ['--t' as string]: `${tile}px` }}>
      {shown.length
        ? shown.map((url, i) => <span key={i} className="mh-ph">{photo(url, i)}</span>)
        : <span className="mh-ph" title="No Shopify photos yet"><Hanger size={tile * 0.6} /></span>}
      {variant === 'pop' && more > 0 && <span className="mh-row-strip__more">+{more}</span>}
    </span>
  )
}
