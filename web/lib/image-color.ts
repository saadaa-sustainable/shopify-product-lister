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

// Extract the top colour clusters present in a product image's central figure
// (drops near-white background). Returns up to 5 clusters sorted by prevalence, so
// callers can check whether the swatch colour appears in ANY of them — robust to
// multi-garment shots (e.g. beige top + black pants). Small image + timeout for speed.
export function extractPalette(url: string): Promise<RGB[]> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    let settled = false
    const done = (v: RGB[]) => { if (!settled) { settled = true; resolve(v) } }
    const timer = setTimeout(() => done([]), 5000)
    img.onload = () => {
      clearTimeout(timer)
      try {
        const S = 72
        const canvas = document.createElement('canvas')
        canvas.width = S
        canvas.height = S
        const ctx = canvas.getContext('2d')
        if (!ctx) return done([])
        ctx.drawImage(img, 0, 0, S, S)
        const { data } = ctx.getImageData(0, 0, S, S)
        const buckets = new Map<string, { n: number; r: number; g: number; b: number }>()
        // Central figure (drops edge background); keep face/garments/pants as clusters.
        const x0 = Math.floor(S * 0.2), x1 = Math.ceil(S * 0.8)
        const y0 = Math.floor(S * 0.2), y1 = Math.ceil(S * 0.9)
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * S + x) * 4
            const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3]
            if (a < 200) continue
            const max = Math.max(r, g, b), min = Math.min(r, g, b)
            if (max > 234 && min > 218) continue // near-white background
            const key = `${r >> 4}-${g >> 4}-${b >> 4}`
            const bk = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
            bk.n++; bk.r += r; bk.g += g; bk.b += b
            buckets.set(key, bk)
          }
        }
        const arr = [...buckets.values()]
          .sort((a, b) => b.n - a.n)
          .slice(0, 5)
          .map(v => ({ r: Math.round(v.r / v.n), g: Math.round(v.g / v.n), b: Math.round(v.b / v.n) }))
        done(arr)
      } catch {
        done([]) // tainted canvas / CORS
      }
    }
    img.onerror = () => { clearTimeout(timer); done([]) }
    img.src = url.includes('?') ? `${url}&width=100` : `${url}?width=100`
  })
}
