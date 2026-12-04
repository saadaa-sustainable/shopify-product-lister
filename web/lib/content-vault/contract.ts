/**
 * Content Vault → Lister ingestion contract (v2026-12-02).
 *
 * The SAADAA Product Content Vault sends approved E-Com PDP images for one style × colourway
 * (= one Shopify product, because every colour is its own product here). The Lister places
 * each image at its exact gallery position and returns a placement receipt.
 *
 * Mirrors `src/lib/lister/types.ts` + `listerPayload.schema.json` in the Content Vault.
 * Keep both sides in sync when this file changes.
 */

export const CONTRACT_VERSION = '2026-12-02' as const

/** Max items in one POST. */
export const MAX_BATCH = 10
/** Canonical PDP length. Positions are 1-based. */
export const MAX_POSITION = 15
/** Pinned cards: kept as they are on Shopify unless an approved replacement is sent explicitly. */
export const PINNED_POSITIONS: readonly number[] = [2, 15]
/** Shopify image alt text limit we enforce. */
export const MAX_ALT_LENGTH = 512
/** Max decoded size for an inline (base64) image. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
export const IDEMPOTENCY_KEY_RE = /^scv-[0-9a-f]{64}$/

export interface MediaEntry {
  /** 1-based PDP position = Shopify gallery position. */
  position: number
  vaultAssetId: string
  /** Vault slot file token, e.g. E01_HeroFront, ModelSpecs, Infographic. */
  slotCode: string
  segment?: string
  kind: 'image' | 'video' | 'gif'
  /** Public HTTPS URL Shopify can fetch. Either url or attachment is required. */
  url?: string
  /** Base64 image bytes (no data: prefix) for assets that are not publicly hosted. */
  attachment?: string
  /** Original filename/extension hint for attachments, e.g. "E01_HeroFront.webp". */
  filename?: string
  /** Lister-internal: stored file for an attachment held for final approval (never sent by the Vault). */
  attachmentFile?: string
  /** Vault iteration of this asset (bumps on every re-approval after rework). */
  version?: number
  altText: string
  aspectRatio?: string
  width?: number
  height?: number
  contentSha256: string
  deltaE00?: number
  /** Content Vault asks to keep what is already on Shopify at this position. */
  preserveExisting?: boolean
}

export interface ListingPayload {
  idempotencyKey: string
  payloadVersion: string
  source: { system: 'saadaa-content-vault'; itemId: string; exportedAt: string }
  product: {
    /** Vault SKU, e.g. SMDPT. */
    sku: string
    /** Style code as tagged on Shopify (alias already applied), e.g. SMPPT. */
    externalSku: string
    title: string
    collection?: string
    fabric?: string
    gsm?: string
    descriptionNote?: string
    shopifyHandle?: string
    shopifyProductId?: string
  }
  variant: { colourwayId: string; colourName: string; colourHex: string }
  media: MediaEntry[]
  approval: {
    gatePassedAt: string
    approvals: Array<{ approvedBy: string; approvedAt: string; decision: 'approved'; note?: string }>
    ledgerHeadHash?: string
  }
  /** Always an update of an existing product's gallery: this endpoint never creates products. */
  mode: 'create' | 'update'
  /** When true, slots missing from `media` are left as they are on Shopify. */
  allowPartial?: boolean
  /**
   * ecom (default): the 15-slot PDP gallery. lifestyle: test destination (stand-in only) — a
   * per-product lifestyle gallery, replaced by the approved set; itemId ends with `#lifestyle`.
   */
  channel?: 'ecom' | 'lifestyle'
}

/** Max images in a lifestyle transfer. */
export const MAX_LIFESTYLE = 30

export type PlacementAction = 'added' | 'replaced' | 'kept'

export interface Placement {
  /** Vault slot position (1..15). */
  position: number
  /** Actual position on the product after placement (equals `position` unless an earlier slot is empty). */
  livePosition: number
  slotCode: string
  vaultAssetId?: string
  listerMediaId: string
  url: string
  action: PlacementAction
}

export interface FieldError {
  code: string
  field?: string
  message: string
}

export type ReceiptStatus = 'listed' | 'accepted' | 'processing' | 'rejected'

export interface PlacementReceipt {
  listingId: string
  status: ReceiptStatus
  idempotencyKey: string
  itemId?: string
  shopifyProductId?: string
  adminUrl?: string
  placements: Placement[]
  /** Images the Vault replaced and the Lister removed after placement was verified. */
  removed?: string[]
  errors?: FieldError[]
  target: MediaTargetKind
  completedAt: string
  /**
   * Final approval in the Lister (review queue mode). `accepted` + pending_review = waiting for
   * the Lister team; approved → status `listed` with placements; rejected → status `rejected` + note.
   */
  review?: ReviewState
}

export interface ReviewState {
  /** rejected = Final Rework requested (loops back to the Content Vault); approved = Final Approved, locked. */
  status: 'pending_review' | 'approved' | 'rejected' | 'superseded'
  submittedAt: string
  decidedAt?: string
  decidedBy?: string
  /** Role of whoever decided (role-based actors, e.g. "Final Approver"). */
  decidedRole?: string
  note?: string
  /** Final Rework: exactly what to fix, per slot / section / content field. */
  reworkItems?: FinalReworkItem[]
  /** Final Approved listings are locked as publish-ready. */
  locked?: boolean
  /** Bi-directional audit trail for this listing (Vault approvals + Lister decisions). */
  audit?: AuditEvent[]
}

/** Role-based actors used across both apps. */
export const ROLES = { reviewer: 'Content Reviewer', creator: 'Creator / Editor', finalApprover: 'Final Approver' } as const

export interface FinalReworkItem {
  /** ecom slot, lifestyle image, listing content field, or the listing as a whole. */
  section: 'ecom' | 'lifestyle' | 'content' | 'listing'
  position?: number
  slotCode?: string
  vaultAssetId?: string
  /** For section "content": title | fabric | gsm | description. */
  field?: string
  note: string
}

export interface AuditEvent {
  at: string
  actor: string
  role: string
  action: 'vault_approved' | 'received' | 'final_rework_requested' | 'final_approved' | 'superseded'
  /** Slot (e.g. "03 E02_FullBodyFront"), section or content field the event is about. */
  target?: string
  note?: string
  version?: number
}

/** Unified lifecycle shared by both apps (see docs/content-vault-integration.md). */
export type UnifiedStatus =
  | 'draft'
  | 'in_review_vault'
  | 'rework_vault'
  | 'approved_vault'
  | 'in_lister'
  | 'final_rework'
  | 'final_approved'

/** queue (default): transfers wait for final approval in the Lister. direct: place immediately. */
export type ReviewMode = 'queue' | 'direct'

export type MediaTargetKind = 'fixture' | 'shopify-dev' | 'shopify-live'
