// Practice listing for the UI Canvas: shown when no live Content Vault listing is waiting, so the
// Vault-style approval panel is always visible. Built from SAADAA's own SDJRT Beige catalogue shots
// (public/content-vault-sample). Nothing here is sent to the server or Shopify.

export const SAMPLE_KEY = 'sample:SDJRT:beige:practice'

const media = [
  {
    "position": 1,
    "slotCode": "E01_HeroFront",
    "vaultAssetId": "sample-01",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 01 · Hero Front (E01)",
    "version": 1,
    "previewUrl": "/content-vault-sample/01.webp"
  },
  {
    "position": 2,
    "slotCode": "ModelSpecs",
    "vaultAssetId": "sample-02",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 02 · Model Specs Card",
    "version": 1,
    "preserveExisting": true
  },
  {
    "position": 3,
    "slotCode": "E02_FullBodyFront",
    "vaultAssetId": "sample-03",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 03 · Full Body Front (E02)",
    "version": 1,
    "previewUrl": "/content-vault-sample/03.webp"
  },
  {
    "position": 4,
    "slotCode": "E03_SideProfile",
    "vaultAssetId": "sample-04",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 04 · Side Profile 90° (E03)",
    "version": 1,
    "previewUrl": "/content-vault-sample/04.webp"
  },
  {
    "position": 5,
    "slotCode": "E04_StudioBack",
    "vaultAssetId": "sample-05",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 05 · Studio Back Turn (E04)",
    "version": 1,
    "previewUrl": "/content-vault-sample/05.webp"
  },
  {
    "position": 6,
    "slotCode": "E05_MidThighFront",
    "vaultAssetId": "sample-06",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 06 · Mid-Thigh Atelier Front (E05)",
    "version": 1,
    "previewUrl": "/content-vault-sample/06.webp"
  },
  {
    "position": 7,
    "slotCode": "E06_MidThighRear",
    "vaultAssetId": "sample-07",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 07 · Mid-Thigh Rear Oblique (E06)",
    "version": 1,
    "previewUrl": "/content-vault-sample/07.webp"
  },
  {
    "position": 8,
    "slotCode": "E07_SeatedBench",
    "vaultAssetId": "sample-08",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 08 · Seated Gallery Bench (E07)",
    "version": 1,
    "previewUrl": "/content-vault-sample/08.webp"
  },
  {
    "position": 9,
    "slotCode": "E08_SeatedPlinth",
    "vaultAssetId": "sample-09",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 09 · Seated Plinth / Stool (E08–E09)",
    "version": 1,
    "previewUrl": "/content-vault-sample/09.webp"
  },
  {
    "position": 10,
    "slotCode": "E10_MotionDrape",
    "vaultAssetId": "sample-10",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 10 · Candid Stride & Drape (E10)",
    "version": 1,
    "previewUrl": "/content-vault-sample/10.webp"
  },
  {
    "position": 11,
    "slotCode": "E12_EditorialPortrait",
    "vaultAssetId": "sample-11",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 11 · Editorial Glance / Portrait (E11–E12)",
    "version": 1,
    "previewUrl": "/content-vault-sample/11.webp"
  },
  {
    "position": 12,
    "slotCode": "E13_NecklineDetail",
    "vaultAssetId": "sample-12",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 12 · USP Neckline / Collar Detail (E13)",
    "version": 1,
    "previewUrl": "/content-vault-sample/12.webp"
  },
  {
    "position": 13,
    "slotCode": "E14_SleeveHemDetail",
    "vaultAssetId": "sample-13",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 13 · USP Sleeve & Hem Detail (E14)",
    "version": 1,
    "previewUrl": "/content-vault-sample/13.webp"
  },
  {
    "position": 14,
    "slotCode": "E15_FabricMacro",
    "vaultAssetId": "sample-14",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 14 · USP Fabric Macro Art (E15)",
    "version": 1,
    "previewUrl": "/content-vault-sample/14.webp"
  },
  {
    "position": 15,
    "slotCode": "Infographic",
    "vaultAssetId": "sample-15",
    "altText": "Women's Relaxed Round Neck T-Shirt — Beige — 15 · GSM & Care Infographic / Flatlay",
    "version": 1,
    "preserveExisting": true
  }
]

export function sampleSubmission() {
  return {
    idempotencyKey: SAMPLE_KEY,
    itemId: 'sample-SDJRT-beige',
    status: 'pending_review' as const,
    payload: {
      product: {"sku": "SDJRT", "externalSku": "SDJRT", "title": "Women's Relaxed Round Neck T-Shirt", "fabric": "100% Combed Cotton Jersey", "gsm": "180 GSM", "descriptionNote": "Clean everyday relaxed round neck cut engineered for breathable all-day drape", "collection": "WOMEN"},
      variant: { colourName: 'Beige', colourHex: '#D6C8B4' },
      media,
      approval: { approvals: [{ approvedBy: 'Content Reviewer (practice)', approvedAt: new Date().toISOString() }] },
    },
    product: { id: 'sample', handle: 'practice-listing', title: "Women's Relaxed Round Neck T-Shirt - Beige" },
    liveAtSubmit: [],
    submittedAt: new Date().toISOString(),
    audit: [],
    problems: [],
    receipt: null,
  }
}
