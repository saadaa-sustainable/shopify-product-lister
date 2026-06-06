// Parse "rgb(102,111,81)" (or "102,111,81") into an uppercase hex code.
export function rgbToHex(value: string): string | null {
  const m = value.match(/(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/)
  if (!m) return value.startsWith('#') ? value.toUpperCase() : null
  const h = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0')
  return `#${h(m[1])}${h(m[2])}${h(m[3])}`.toUpperCase()
}
