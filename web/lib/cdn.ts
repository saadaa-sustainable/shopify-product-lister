/**
 * Append a Shopify CDN width transform so displayed thumbnails download at the
 * size they render, not full-res originals shrunk into tiny boxes (a 40-item
 * grid was pulling megabytes). Mirrors the proven pattern in lib/image-color.ts.
 *
 * Pass the box's CSS pixel width (helper doubles it for retina). Non-Shopify
 * URLs pass through unchanged.
 */
export function cdnImg(url: string | null | undefined, width: number): string {
  if (!url) return ''
  if (!url.includes('cdn.shopify.com')) return url
  const w = Math.round(width * 2) // 2x for retina displays
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}width=${w}`
}
