/**
 * Demo products for the fixture media target (Content Vault integration, local testing only).
 * Mirrors the Content Vault demo catalogue: style codes are the Shopify family tags
 * (Vault SKU SMDPT is aliased to SMPPT), colours match the Vault palette.
 * SDWLP / SDALC / SULRS are deliberately absent so "no matching product" is testable.
 */

export interface FixtureFamily {
  styleCode: string
  handle: string
  title: string
  gender: 'Men' | 'Women' | 'Unisex'
  /** How many photos each colour already has live (pinned cards at 2 and 15 when ≥ 15). */
  existingImages: number
  colours: Array<{ name: string; hex: string }>
}

const C = {
  offWhite: { name: 'Off White', hex: '#F2EFE9' },
  beige: { name: 'Beige', hex: '#D6C8B4' },
  black: { name: 'Black', hex: '#1B1B1D' },
  roseTaupe: { name: 'Rose Taupe', hex: '#A88480' },
  midnightBlue: { name: 'Midnight Blue', hex: '#222E42' },
  mesaTaupe: { name: 'Mesa Taupe', hex: '#9E8D7F' },
  maroon: { name: 'Maroon', hex: '#5C2228' },
  germanGrey: { name: 'German Grey', hex: '#5E6266' },
  deepOlive: { name: 'Deep Olive', hex: '#4B5342' },
  sage: { name: 'Sage', hex: '#8D9A8B' },
  terracotta: { name: 'Terracotta', hex: '#B06D54' },
  lightBlue: { name: 'Light Blue', hex: '#9EB4C7' },
  warmTaupe: { name: 'Warm Taupe', hex: '#9A8D80' },
}

export const FIXTURE_FAMILIES: FixtureFamily[] = [
  { styleCode: 'SMPPT', handle: 'men-polo-t-shirts', title: "Men's Cotton Pique Polo T-Shirt", gender: 'Men', existingImages: 15,
    colours: [C.offWhite, C.beige, C.black, C.roseTaupe, C.midnightBlue, C.mesaTaupe, C.maroon, C.germanGrey, C.deepOlive] },
  { styleCode: 'SUOST', handle: 'unisex-oversized-t-shirts', title: 'Unisex Oversized Round Neck T-Shirt', gender: 'Unisex', existingImages: 15,
    colours: [C.mesaTaupe, C.maroon, C.black, C.offWhite, C.beige, C.midnightBlue, C.roseTaupe, C.germanGrey, C.sage] },
  { styleCode: 'SDJRT', handle: 'women-round-neck-t-shirts', title: "Women's Relaxed Round Neck T-Shirt", gender: 'Women', existingImages: 15,
    colours: [C.midnightBlue, C.beige, C.black, C.offWhite, C.roseTaupe, C.mesaTaupe, C.maroon, C.germanGrey, C.terracotta] },
  { styleCode: 'SDJVT', handle: 'women-v-neck-t-shirts', title: "Women's Relaxed V-Neck T-Shirt", gender: 'Women', existingImages: 15,
    colours: [C.mesaTaupe, C.black, C.offWhite, C.roseTaupe, C.midnightBlue, C.maroon, C.germanGrey, C.beige] },
  { styleCode: 'SMFCT', handle: 'men-flat-knit-collared-t-shirt', title: "Men's Flat Knit Collared T-Shirt", gender: 'Men', existingImages: 6,
    colours: [C.black, C.offWhite, C.beige, C.lightBlue, C.warmTaupe] },
  { styleCode: 'SMJRT', handle: 'men-round-neck-t-shirts', title: "Men's Regular-Fit Round Neck T-Shirt", gender: 'Men', existingImages: 15,
    colours: [C.black, C.offWhite, C.beige, C.midnightBlue, C.germanGrey, C.maroon, C.deepOlive, C.mesaTaupe] },
  { styleCode: 'SMFRT', handle: 'men-flat-knit-round-neck-t-shirt', title: "Men's Flat Knit Round Neck T-Shirt", gender: 'Men', existingImages: 15,
    colours: [C.black, C.offWhite, C.beige, C.germanGrey] },
]
