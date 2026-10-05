import type { ReactElement } from 'react'

/**
 * Duotone glyphs ported 1:1 from the approved spec (design-spec/Glyph.dc.html).
 * Ink stroke 1.5 + paper/yellow/rust/sand/green fills (fills are classes so dark
 * mode can flip ink + paper — see .k-glyph in app/kit.css). Each glyph has ONE
 * animated part (.k-a-*); it moves only while a `.k-hl` ancestor is hovered or
 * focused, or when `live` is set. prefers-reduced-motion stops it entirely.
 */
export const GLYPH_KINDS = ['home', 'calendar', 'alarm', 'clipboard', 'sheet', 'copy', 'spark', 'folder', 'swatch', 'image', 'tag', 'toggle', 'menu', 'cube', 'ruler', 'box', 'people', 'key', 'moon', 'alert', 'check', 'layers', 'log', 'search'] as const
export type GlyphKind = (typeof GLYPH_KINDS)[number]

const PATHS: Record<GlyphKind, ReactElement> = {
  home: <><path className="kp" d="M4.6 11v8.6a1.2 1.2 0 0 0 1.2 1.2h12.4a1.2 1.2 0 0 0 1.2-1.2V11"/><path className="ky" d="M2.8 11.6 12 3.6l9.2 8"/><g className="k-a-bob"><path className="kr" d="M10 20.8v-5h4v5"/></g></>,
  calendar: <><rect className="kp" x="3.6" y="5.2" width="16.8" height="15.4" rx="2.4"/><path className="ky" d="M3.6 9.8V7.6A2.4 2.4 0 0 1 6 5.2h12a2.4 2.4 0 0 1 2.4 2.4v2.2Z"/><path d="M8 3.4v3.4M16 3.4v3.4"/><g className="k-a-page"><path className="kp" d="M6.8 12h10.4v6H6.8Z" stroke="none"/><circle className="kr" cx="9.6" cy="14.8" r="1.1" stroke="none"/><path d="M12.4 14.8h3" stroke="#C9A882"/></g></>,
  alarm: <><g className="k-a-shake"><path className="kr" d="M3.6 6.8a3 3 0 0 1 4.2-3.4M20.4 6.8a3 3 0 0 0-4.2-3.4"/><circle className="kp" cx="12" cy="13" r="7"/><path d="M12 9.4V13l2.4 1.6"/><path d="M7.2 19.4 6 21M16.8 19.4 18 21"/></g></>,
  clipboard: <><rect className="kp" x="5" y="4.4" width="14" height="16.8" rx="2"/><path className="ky" d="M9 3h6v3.2H9Z"/><path d="M8.4 10.4h7.2M8.4 13.6h5" stroke="#C9A882"/><path className="k-a-write" d="m8.6 17.2 1.4 1.2 2.8-2.6" stroke="#4A8F5E" strokeWidth="1.7"/></>,
  sheet: <><path className="kp" d="M6 2.8h8.6L19 7.2v13a1.2 1.2 0 0 1-1.2 1.2H6a1.2 1.2 0 0 1-1.2-1.2V4A1.2 1.2 0 0 1 6 2.8Z"/><path className="ky" d="M14.6 2.8v4.4H19"/><path d="M8 11h8M8 14h3" stroke="#C9A882"/><g className="k-a-bob"><circle className="kr" cx="15.4" cy="17" r="3.2"/><path d="M15.4 18.6v-3.2M14 16.6l1.4-1.4 1.4 1.4" stroke="#FFFFFF" strokeWidth="1.3"/></g></>,
  copy: <><rect className="ky" x="3.4" y="7.4" width="12" height="13.2" rx="2"/><g className="k-a-slide"><rect className="kp" x="8.6" y="3.4" width="12" height="13.2" rx="2"/><path d="M14.6 7.6v5M12.1 10.1h5" stroke="#B25A2B" strokeWidth="1.7"/></g></>,
  spark: <><circle className="kp" cx="9.4" cy="14.6" r="6"/><circle className="kr" cx="7.4" cy="13" r="1.2" stroke="none"/><circle className="kg" cx="10.6" cy="12" r="1.2" stroke="none"/><circle className="ks" cx="11.4" cy="15.4" r="1.2" stroke="none"/><g className="k-a-twinkle"><path className="ky" d="M18 2.6l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1Z"/></g></>,
  folder: <><path className="ky" d="M3 7.2A1.6 1.6 0 0 1 4.6 5.6h4.2l2 2.2h8.6A1.6 1.6 0 0 1 21 9.4"/><g className="k-a-hop"><rect className="kp" x="3" y="9" width="18" height="11.4" rx="1.8"/><path d="M7 13.4h6M7 16.4h9" stroke="#C9A882"/></g></>,
  swatch: <><rect className="kr" x="4" y="3.6" width="6.4" height="16.8" rx="1.6"/><g className="k-a-fan"><rect className="ky" x="8.8" y="4.4" width="6.4" height="16" rx="1.6" transform="rotate(14 12 20)"/><rect className="kp" x="12.8" y="5.6" width="6.4" height="15" rx="1.6" transform="rotate(28 16 20)"/></g><circle className="kp" cx="7.2" cy="17.4" r=".9" stroke="none"/></>,
  image: <><rect className="kp" x="3" y="4.6" width="18" height="14.8" rx="2"/><g className="k-a-rise"><circle className="ky" cx="15.8" cy="9.4" r="2"/></g><path className="ks" d="m3.6 17.6 5.2-5.4 4 4 2.4-2.2 5.2 4.8"/></>,
  tag: <><g className="k-a-swing"><path className="ky" d="M12.6 3H20a1 1 0 0 1 1 1v7.4a1 1 0 0 1-.3.7l-8.8 8.8a1 1 0 0 1-1.4 0l-7.4-7.4a1 1 0 0 1 0-1.4l8.8-8.8a1 1 0 0 1 .7-.3Z"/><circle className="kp" cx="16.8" cy="7.2" r="1.5"/><path className="ki" d="M9 12.6h4.4M9.6 10.6h3.6M10.4 10.6c1.6 0 1.6 2 0 2l2.6 2.8" strokeWidth="1.3"/></g></>,
  toggle: <><rect className="ky" x="2.6" y="7" width="18.8" height="10" rx="5"/><g className="k-a-knob"><circle className="kp" cx="8.6" cy="12" r="3.6"/></g></>,
  menu: <><rect className="kp" x="6" y="2.6" width="12" height="18.8" rx="2.4"/><path d="M9 7.4h6" stroke="#C9A882"/><path className="k-a-write" d="M9 11h6" stroke="#B25A2B" strokeWidth="1.8"/><path d="M9 14.6h4" stroke="#C9A882"/><rect className="ky" x="9" y="17.2" width="6" height="1.6" rx=".8" stroke="none"/></>,
  cube: <><path className="kp" d="M12 2.8 20 7.2v9.6L12 21.2 4 16.8V7.2Z"/><path className="ky" d="M12 2.8 20 7.2 12 11.6 4 7.2Z"/><path className="ks" d="M12 11.6v9.6L4 16.8V7.2Z"/><g className="k-a-pop"><circle className="kr" cx="16" cy="14.6" r="1.3" stroke="none"/></g></>,
  ruler: <><path className="ky" d="M3 16.4 16.4 3l4.6 4.6L7.6 21Z"/><g className="k-a-write"><path d="m7 13.6 1.8 1.8M9.6 11l1.2 1.2M12.2 8.4l1.8 1.8M14.8 5.8l1.2 1.2"/></g></>,
  box: <><rect className="ks" x="4" y="10" width="16" height="11" rx="1.4"/><g className="k-a-hop"><rect className="kp" x="3" y="7" width="18" height="3.8" rx="1"/><path className="ky" d="M12 7c-1.6-3-5-3.4-5-1.2C7 7.2 10 7 12 7c2 0 5 .2 5-1.2C17 3.6 13.6 4 12 7Z"/></g><path d="M12 10.8V21" stroke="#F0C61E" strokeWidth="2.4"/></>,
  people: <><circle className="ky" cx="15.6" cy="8" r="3"/><path className="ky" d="M10.6 20a5 5 0 0 1 10 0"/><g className="k-a-bob"><circle className="kp" cx="8.6" cy="9" r="3.4"/><path className="kp" d="M2.8 20.6a5.8 5.8 0 0 1 11.6 0"/></g></>,
  key: <><g className="k-a-swing"><circle className="ky" cx="8" cy="15.6" r="4.6"/><circle className="kp" cx="8" cy="15.6" r="1.5"/><path d="m11.4 12.4 8.4-8.4M16.4 7.4l2.2 2.2M18.6 5.2l1.6 1.6"/></g></>,
  moon: <><path className="ky" d="M15.2 17.8A7.6 7.6 0 0 1 9.6 4.4a7.8 7.8 0 1 0 9.8 10.2 7.5 7.5 0 0 1-4.2 3.2Z"/><g className="k-a-twinkle"><path className="kp" d="M17.6 3.4l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7Z"/></g></>,
  alert: <><path className="ky" d="M10.7 4.2 2.9 18a1.5 1.5 0 0 0 1.3 2.2h15.6a1.5 1.5 0 0 0 1.3-2.2L13.3 4.2a1.5 1.5 0 0 0-2.6 0Z"/><g className="k-a-pop"><path d="M12 9.6v4.4" stroke="#B25A2B" strokeWidth="1.9"/><circle className="kr" cx="12" cy="17" r="1" stroke="none"/></g></>,
  check: <><circle className="kp" cx="12" cy="12" r="9"/><path className="k-a-write" d="m7.8 12.4 2.8 2.6 5.6-5.6" stroke="#4A8F5E" strokeWidth="1.9"/></>,
  layers: <><path className="ky" d="m12 13.6-9-4.6 9-4.6 9 4.6Z"/><g className="k-a-hop"><path d="m3 13 9 4.6 9-4.6" fill="none"/><path d="m3 16.8 9 4.6 9-4.6" stroke="#C9A882"/></g></>,
  log: <><path className="kp" d="M5 4.2A1.6 1.6 0 0 1 6.6 2.6H19v16H6.6A1.6 1.6 0 0 0 5 20.2Z"/><path className="ky" d="M5 20.2a1.6 1.6 0 0 1 1.6-1.6H19v2.8H6.6A1.6 1.6 0 0 1 5 20.2Z"/><path d="M9 7.4h6" stroke="#C9A882"/><path className="k-a-write" d="M9 11h6" stroke="#B25A2B" strokeWidth="1.7"/></>,
  search: <><circle className="kp" cx="10.6" cy="10.6" r="6.6"/><path d="M8 8.4a3.4 3.4 0 0 1 3.6-1" stroke="#C9A882"/><g className="k-a-bob"><path d="m15.4 15.4 5 5" strokeWidth="2.6"/></g></>,
}

export interface GlyphProps {
  kind: GlyphKind
  /** Pixel size (square). Default 24. */
  size?: number
  /** Loop the animated part without hover (use sparingly — calm motion rule). */
  live?: boolean
  className?: string
}

export default function Glyph({ kind, size = 24, live = false, className }: GlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-glyph={kind}
      className={['k-glyph', live && 'is-live', className].filter(Boolean).join(' ')}
      style={{ flex: 'none', display: 'block' }}
    >
      {PATHS[kind]}
    </svg>
  )
}
