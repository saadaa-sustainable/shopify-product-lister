// Client-side dominant-color extraction + comparison for swatch QA.
// Browser-only (uses Image + canvas).

export interface RGB { r: number; g: number; b: number }

export function parseColor(value: string): RGB | null {
  const m = value.match(/(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/)
  if (m) return { r: +m[1], g: +m[2], b: +m[3] }
  const hex = value.trim().replace('#', '')
  if (/^[0-9a-f]{6}$/i.test(hex)) return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) }
  return null
}

export function rgbToHex({ r, g, b }: RGB): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase()
}

// Perceptual-ish weighted RGB distance (0 = identical; ~entire range up to ~765).
export function colorDistance(a: RGB, b: RGB): number {
  const rm = (a.r + b.r) / 2
  const dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db)
}

// Below this distance the stored swatch is considered a good match for the image.
export const MATCH_THRESHOLD = 70

// Extract the dominant garment colour from a product image: sample the central
// region, drop near-white background and near-black, then pick the densest colour bucket.
export function extractDominantColor(url: string): Promise<RGB | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const S = 84
        const canvas = document.createElement('canvas')
        canvas.width = S
        canvas.height = S
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0, S, S)
        const { data } = ctx.getImageData(0, 0, S, S)
        const buckets = new Map<string, { n: number; r: number; g: number; b: number }>()
        const lo = Math.floor(S * 0.25)
        const hi = Math.ceil(S * 0.75)
        for (let y = lo; y < hi; y++) {
          for (let x = lo; x < hi; x++) {
            const i = (y * S + x) * 4
            const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3]
            if (a < 200) continue
            const max = Math.max(r, g, b), min = Math.min(r, g, b)
            if (max > 235 && min > 222) continue // near-white background
            if (max < 22) continue               // near-black shadow
            const key = `${r >> 4}-${g >> 4}-${b >> 4}`
            const bk = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
            bk.n++; bk.r += r; bk.g += g; bk.b += b
            buckets.set(key, bk)
          }
        }
        let best: { n: number; r: number; g: number; b: number } | null = null
        for (const v of buckets.values()) if (!best || v.n > best.n) best = v
        if (!best) return resolve(null)
        resolve({ r: Math.round(best.r / best.n), g: Math.round(best.g / best.n), b: Math.round(best.b / best.n) })
      } catch {
        resolve(null) // tainted canvas / CORS
      }
    }
    img.onerror = () => resolve(null)
    img.src = url.includes('?') ? `${url}&width=220` : `${url}?width=220`
  })
}
