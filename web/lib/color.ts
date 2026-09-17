// Parse "rgb(102,111,81)" (or "102,111,81") into an uppercase hex code.
export function rgbToHex(value: string): string | null {
  const m = value.match(/(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/)
  if (!m) return value.startsWith('#') ? value.toUpperCase() : null
  const h = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0')
  return `#${h(m[1])}${h(m[2])}${h(m[3])}`.toUpperCase()
}

// Storefront colour-family groups (same list as the theme's FAMILY_GROUPS tag filter).
export const COLOR_GROUP_NAMES = new Set(['Black', 'White', 'Neutral', 'Grey', 'Blue', 'Green', 'Yellow', 'Pink', 'Maroon', 'Brown', 'Purple'])

const NAME_HINTS: [RegExp, string][] = [
  [/black|charcoal|onyx|jet/i, 'Black'],
  [/white|ivory|cream|off-?white|snow/i, 'White'],
  [/pink|rose|blush|peach|coral|salmon|fuchsia|magenta/i, 'Pink'],
  [/beige|taupe|sand|ecru|khaki|oat|stone|nude|camel|fawn|tan\b|natural|linen/i, 'Neutral'],
  [/gr[ae]y|slate|ash|silver|pewter/i, 'Grey'],
  [/blue|navy|indigo|denim|teal|cobalt|sky|aqua|turquoise/i, 'Blue'],
  [/green|olive|sage|jade|mint|emerald|moss|pista|lime|forest|khaki green/i, 'Green'],
  [/yellow|mustard|lemon|gold|ochre|saffron|amber/i, 'Yellow'],
  [/maroon|wine|burgundy|red|cherry|rust|brick|crimson|scarlet|oxblood/i, 'Maroon'],
  [/brown|coffee|chocolate|mocha|walnut|cocoa|espresso|bronze|copper/i, 'Brown'],
  [/purple|violet|lavender|lilac|mauve|plum|brinjal|aubergine|grape|orchid/i, 'Purple'],
]

// Colour name → storefront group. Name keywords first (the shade names are the ground truth),
// hue buckets as fallback. Order of NAME_HINTS matters: "Rose Taupe" → Pink hits before Neutral.
export function colorGroup(name: string, value: string): string | null {
  for (const [re, g] of NAME_HINTS) if (re.test(name)) return g
  const hex = rgbToHex(value)
  if (!hex) return null
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d !== 0) {
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h = (h * 60 + 360) % 360
  }
  if (l < 0.15) return 'Black'
  if (l > 0.85 && s < 0.2) return 'White'
  if (s < 0.12) return l > 0.55 ? 'Neutral' : 'Grey'
  if (h < 15 || h >= 345) return l < 0.4 ? 'Maroon' : 'Pink'
  if (h < 45) return l > 0.6 ? 'Neutral' : 'Brown'
  if (h < 70) return 'Yellow'
  if (h < 170) return 'Green'
  if (h < 260) return 'Blue'
  return l > 0.65 ? 'Pink' : 'Purple'
}

/** Ordered for a picker — same order the storefront's FAMILY_GROUPS uses. */
export const COLOR_GROUP_LIST = ['Black', 'White', 'Neutral', 'Grey', 'Blue', 'Green', 'Yellow', 'Pink', 'Maroon', 'Brown', 'Purple'] as const
