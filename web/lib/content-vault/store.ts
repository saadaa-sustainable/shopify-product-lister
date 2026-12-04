import fs from 'fs'
import path from 'path'
import type { AuditEvent, FinalReworkItem, ListingPayload, PlacementReceipt } from './contract'

/**
 * Idempotency + media-ownership ledger for the Content Vault endpoint.
 * A small JSON file (default web/.data/content-vault-sync.json, gitignored), kept in memory
 * and written atomically. Deliberately NOT in the shared Supabase: this is integration state.
 *
 * Note: on Vercel the filesystem is ephemeral, so a hosted deployment should move this to a
 * database table before going live. Local runs (the only supported mode today) are durable.
 */

export interface OwnedMedia {
  listerMediaId: string
  productId: string
  vaultAssetId: string
  slotCode: string
  contentSha256: string
  placedAt: string
}

export type SubmissionStatus = 'pending_review' | 'approved' | 'rejected' | 'superseded'

/** One Content Vault transfer waiting for (or past) final approval in the Lister. */
export interface Submission {
  idempotencyKey: string
  itemId: string
  status: SubmissionStatus
  /** Payload as received; inline attachments are moved to files and referenced by `attachmentFile`. */
  payload: ListingPayload & { media: Array<ListingPayload['media'][number] & { attachmentFile?: string }> }
  product: { id: string; handle: string; title: string; colourName?: string }
  /** What the product gallery looked like when the submission arrived (for side-by-side review). */
  liveAtSubmit: Array<{ position: number; id: string; src: string }>
  submittedAt: string
  decidedAt?: string
  decidedBy?: string
  note?: string
  /** Last placement error when an approval could not be applied (submission stays pending). */
  lastError?: string
  supersededBy?: string
  decidedRole?: string
  reworkItems?: FinalReworkItem[]
  /** Final Approved = locked, publish-ready. */
  locked?: boolean
  /** Reasons Final Approval is blocked (e.g. a slot flagged in an earlier Final Rework is unchanged). */
  blockers?: string[]
  audit?: AuditEvent[]
}

interface StoreState {
  version: 1
  receipts: Record<string, PlacementReceipt>
  media: Record<string, OwnedMedia>
  submissions?: Record<string, Submission>
}

export class SyncStore {
  private state: StoreState
  private readonly inflightKeys = new Set<string>()
  private readonly inflightProducts = new Set<string>()
  /** True when something changed since load (hosted mode flushes it to Blob). */
  dirty = false

  constructor(private readonly file: string | null, seed?: unknown) {
    this.state = (seed as StoreState | undefined) ?? this.load()
  }

  snapshot(): unknown {
    return this.state
  }

  private load(): StoreState {
    if (this.file && fs.existsSync(this.file)) {
      try {
        return JSON.parse(fs.readFileSync(this.file, 'utf8')) as StoreState
      } catch { /* start fresh */ }
    }
    return { version: 1, receipts: {}, media: {} }
  }

  private save() {
    this.dirty = true
    if (!this.file) return
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 1))
    fs.renameSync(tmp, this.file)
  }

  getReceipt(key: string): PlacementReceipt | null {
    return this.state.receipts[key] ?? null
  }

  /** Only successful receipts are stored, so a rejected item can be fixed and resent with the same key. */
  saveReceipt(r: PlacementReceipt) {
    this.state.receipts[r.idempotencyKey] = r
    this.save()
  }

  getSubmission(key: string): Submission | null {
    return this.state.submissions?.[key] ?? null
  }

  listSubmissions(): Submission[] {
    return Object.values(this.state.submissions ?? {}).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
  }

  saveSubmission(s: Submission) {
    this.state.submissions ??= {}
    this.state.submissions[s.idempotencyKey] = s
    this.save()
  }

  getMedia(listerMediaId: string): OwnedMedia | null {
    return this.state.media[listerMediaId] ?? null
  }

  recordMedia(m: OwnedMedia) {
    this.state.media[m.listerMediaId] = m
    this.save()
  }

  forgetMedia(ids: string[]) {
    for (const id of ids) delete this.state.media[id]
    this.save()
  }

  /** Claims the key and product for one in-flight placement; false = someone else holds it. */
  begin(key: string, productId?: string): boolean {
    if (this.inflightKeys.has(key)) return false
    if (productId && this.inflightProducts.has(productId)) return false
    this.inflightKeys.add(key)
    if (productId) this.inflightProducts.add(productId)
    return true
  }

  isInflight(key: string): boolean {
    return this.inflightKeys.has(key)
  }

  end(key: string, productId?: string) {
    this.inflightKeys.delete(key)
    if (productId) this.inflightProducts.delete(productId)
  }
}

let cached: SyncStore | null = null

export function syncStoreFromEnv(dir: string): SyncStore {
  cached ??= new SyncStore(path.join(dir, 'content-vault-sync.json'))
  return cached
}
