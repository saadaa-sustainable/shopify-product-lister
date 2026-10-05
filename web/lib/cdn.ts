/**
 * Append a Shopify CDN width transform so displayed thumbnails download at the
 * size they render, not full-res originals shrunk into tiny boxes (a 40-item
 * grid was pulling megabytes). Mirrors the proven pattern in lib/image-color.ts.
 *
 * Pass the box's CSS pixel width (helper doubles it for retina; product photos
 * pass scale 2.5 so a garment never looks soft). Non-Shopify URLs pass through unchanged.
 */
export function cdnImg(url: string | null | undefined, width: number, scale = 2): string {
  if (!url) return ''
  if (!url.includes('cdn.shopify.com')) return url
  const w = Math.round(width * scale)
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}width=${w}`
}
