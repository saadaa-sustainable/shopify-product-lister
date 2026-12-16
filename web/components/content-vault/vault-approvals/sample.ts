// Practice listing for the UI Canvas: shown when no live Content Vault E-Com listing is waiting,
// so the universal Vault-style full-screen approval grid, multi-select, and lightbox are always
// ready to use. Built from SAADAA's own SUOST Unisex Oversized T-Shirt (Beige) E-Com shoot
// (public/content-vault-sample). Nothing here is sent to the server or Shopify.

export const SAMPLE_KEY = 'sample:SUOST:beige:practice'
export const SAMPLE_LIFESTYLE_KEY = 'sample:SUOST:beige:lifestyle:practice'

const ecomMedia = [
  {
    position: 1,
    slotCode: 'E01_HeroFront',
    vaultAssetId: 'sample-suost-01',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 01 · Hero Front (E01)',
    version: 1,
    deltaE00: 0.72,
    previewUrl: '/content-vault-sample/01.webp',
  },
  {
    position: 2,
    slotCode: 'ModelSpecs',
    vaultAssetId: 'sample-suost-02',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 02 · Model Specs Card',
    version: 1,
    preserveExisting: true,
  },
  {
    position: 3,
    slotCode: 'E02_FullBodyFront',
    vaultAssetId: 'sample-suost-03',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 03 · Full Body Front (E02)',
    version: 1,
    deltaE00: 0.84,
    previewUrl: '/content-vault-sample/03.webp',
  },
  {
    position: 4,
    slotCode: 'E03_SideProfile',
    vaultAssetId: 'sample-suost-04',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 04 · Side Profile 90° (E03)',
    version: 1,
    deltaE00: 0.91,
    previewUrl: '/content-vault-sample/04.webp',
  },
  {
    position: 5,
    slotCode: 'E04_StudioBack',
    vaultAssetId: 'sample-suost-05',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 05 · Studio Back Turn (E04)',
    version: 1,
    deltaE00: 0.68,
    previewUrl: '/content-vault-sample/05.webp',
  },
  {
    position: 6,
    slotCode: 'E05_MidThighFront',
    vaultAssetId: 'sample-suost-06',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 06 · Mid-Thigh Atelier Front (E05)',
    version: 1,
    deltaE00: 1.05,
    previewUrl: '/content-vault-sample/06.webp',
  },
  {
    position: 7,
    slotCode: 'E06_MidThighRear',
    vaultAssetId: 'sample-suost-07',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 07 · Mid-Thigh Rear Oblique (E06)',
    version: 1,
    deltaE00: 0.79,
    previewUrl: '/content-vault-sample/07.webp',
  },
  {
    position: 8,
    slotCode: 'E07_SeatedBench',
    vaultAssetId: 'sample-suost-08',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 08 · Seated Gallery Bench (E07)',
    version: 1,
    deltaE00: 0.88,
    previewUrl: '/content-vault-sample/08.webp',
  },
  {
    position: 9,
    slotCode: 'E08_SeatedPlinth',
    vaultAssetId: 'sample-suost-09',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 09 · Seated Plinth / Stool (E08–E09)',
    version: 1,
    deltaE00: 0.95,
    previewUrl: '/content-vault-sample/09.webp',
  },
  {
    position: 10,
    slotCode: 'E10_MotionDrape',
    vaultAssetId: 'sample-suost-10',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 10 · Candid Stride & Drape (E10)',
    version: 1,
    deltaE00: 0.76,
    previewUrl: '/content-vault-sample/10.webp',
  },
  {
    position: 11,
    slotCode: 'E12_EditorialPortrait',
    vaultAssetId: 'sample-suost-11',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 11 · Editorial Glance / Portrait (E11–E12)',
    version: 1,
    deltaE00: 0.82,
    previewUrl: '/content-vault-sample/11.webp',
  },
  {
    position: 12,
    slotCode: 'E13_NecklineDetail',
    vaultAssetId: 'sample-suost-12',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 12 · USP Neckline / Collar Detail (E13)',
    version: 1,
    deltaE00: 0.64,
    previewUrl: '/content-vault-sample/12.webp',
  },
  {
    position: 13,
    slotCode: 'E14_SleeveHemDetail',
    vaultAssetId: 'sample-suost-13',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 13 · USP Sleeve & Hem Detail (E14)',
    version: 1,
    deltaE00: 0.71,
    previewUrl: '/content-vault-sample/13.webp',
  },
  {
    position: 14,
    slotCode: 'E15_FabricMacro',
    vaultAssetId: 'sample-suost-14',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 14 · USP Fabric Macro Art (E15)',
    version: 1,
    deltaE00: 0.61,
    previewUrl: '/content-vault-sample/14.webp',
  },
  {
    position: 15,
    slotCode: 'Infographic',
    vaultAssetId: 'sample-suost-15',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 15 · GSM & Care Infographic / Flatlay',
    version: 1,
    preserveExisting: true,
  },
]

const lifestyleMedia = [
  {
    position: 1,
    slotCode: 'L01_DaylightHero',
    vaultAssetId: 'sample-suost-life-01',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 01 · Daylight Editorial Hero',
    version: 1,
    deltaE00: 0.89,
    previewUrl: '/content-vault-sample/lifestyle/01-editorial.webp',
  },
  {
    position: 2,
    slotCode: 'L02_WomenEditorial',
    vaultAssetId: 'sample-suost-life-02',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 02 · Women Lifestyle Editorial',
    version: 1,
    deltaE00: 0.94,
    previewUrl: '/content-vault-sample/lifestyle/02-women.webp',
  },
  {
    position: 3,
    slotCode: 'L03_MenEditorial',
    vaultAssetId: 'sample-suost-life-03',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 03 · Men Lifestyle Editorial',
    version: 1,
    deltaE00: 0.81,
    previewUrl: '/content-vault-sample/lifestyle/03-men.webp',
  },
  {
    position: 4,
    slotCode: 'L04_CoupleEditorial',
    vaultAssetId: 'sample-suost-life-04',
    altText: 'Unisex Oversized Round Neck T-Shirt (210 GSM) — Beige — 04 · Couple Lifestyle Editorial',
    version: 1,
    deltaE00: 1.02,
    previewUrl: '/content-vault-sample/lifestyle/04-couple.webp',
  },
]

export function sampleSubmission() {
  return {
    idempotencyKey: SAMPLE_KEY,
    itemId: 'sample-SUOST-beige',
    status: 'pending_review' as const,
    payload: {
      channel: 'ecom' as const,
      product: {
        sku: 'SUOST',
        externalSku: 'SUOST',
        title: 'Unisex Oversized Round Neck T-Shirt (210 GSM)',
        fabric: '100% Organic Cotton Jersey',
        gsm: '210 GSM',
        descriptionNote: 'Dropped shoulder boxy drape with structured rib-knit mock collar',
        collection: 'UNISEX',
      },
      variant: { colourName: 'Beige', colourHex: '#D6C8B4' },
      media: ecomMedia,
      approval: { approvals: [{ approvedBy: 'Content Reviewer (practice)', approvedAt: new Date().toISOString() }] },
    },
    product: { id: 'sample', handle: 'unisex-oversized-t-shirts', title: 'Unisex Oversized Round Neck T-Shirt (210 GSM) - Beige' },
    liveAtSubmit: [],
    submittedAt: new Date().toISOString(),
    audit: [],
    problems: [],
    receipt: null,
  }
}

export function sampleLifestyleSubmission() {
  return {
    idempotencyKey: SAMPLE_LIFESTYLE_KEY,
    itemId: 'sample-SUOST-beige-lifestyle',
    status: 'pending_review' as const,
    payload: {
      channel: 'lifestyle' as const,
      product: {
        sku: 'SUOST',
        externalSku: 'SUOST',
        title: 'Unisex Oversized Round Neck T-Shirt (210 GSM)',
        fabric: '100% Organic Cotton Jersey',
        gsm: '210 GSM',
        descriptionNote: 'Daylight lifestyle editorial set for Unisex Oversized T-Shirt campaign & lookbook review',
        collection: 'UNISEX',
      },
      variant: { colourName: 'Beige', colourHex: '#D6C8B4' },
      media: lifestyleMedia,
      approval: { approvals: [{ approvedBy: 'Content Reviewer (practice)', approvedAt: new Date().toISOString() }] },
    },
    product: { id: 'sample-lifestyle', handle: 'unisex-oversized-t-shirts-lifestyle', title: 'Unisex Oversized Round Neck T-Shirt (210 GSM) - Beige (Lifestyle)' },
    liveAtSubmit: [],
    submittedAt: new Date().toISOString(),
    audit: [],
    problems: [],
    receipt: null,
  }
}

// Active practice listings for approval: E-Com only for now (sampleLifestyleSubmission stays available above).
export function sampleSubmissions() {
  return [sampleSubmission()]
}
