import { ROLES, type AuditEvent, type FieldError, type FinalReworkItem, type ListingPayload, type PlacementReceipt, type ReviewMode } from './contract'
import type { MediaTarget } from './media-target'
import type { MediaStore } from './media-files'
import { placeListing, PlacementError } from './place'
import { resolveProduct } from './resolve'
import type { ItemOutcome } from './service'
import type { Submission, SyncStore } from './store'
import { warmUrls } from '@/lib/warm-photos'

/**
 * Stage 3 — Lister UI Canvas (final review). In `queue` mode (default) a Content Vault transfer is
 * checked, matched to its Shopify product and parked as `pending_review`; nothing touches the
 * gallery until the Final Approver decides on the /content-vault canvas:
 *   Final Approval → images placed at their exact slots, listing locked as publish-ready.
 *   Final Rework   → slot / section / content-field notes loop back to the Content Vault, where the
 *                    fix and a new iteration are approved again and re-synced.
 * Final Approval stays blocked while a slot flagged in an earlier Final Rework comes back unchanged
 * (same file, same Vault iteration). Every step is written to the listing's audit trail.
 */

export function reviewModeFromEnv(env: NodeJS.ProcessEnv = process.env): ReviewMode {
  return env.CONTENT_VAULT_REVIEW === 'direct' ? 'direct' : 'queue'
}

const now = () => new Date().toISOString()

/** The receipt the Vault sees for a submission, whatever stage it is at. */
export function receiptFor(store: SyncStore, target: MediaTarget, key: string): PlacementReceipt | null {
  const sub = store.getSubmission(key)
  const placed = store.getReceipt(key)
  const review = sub
    ? {
        status: sub.status, submittedAt: sub.submittedAt, decidedAt: sub.decidedAt, decidedBy: sub.decidedBy,
        decidedRole: sub.decidedRole, note: sub.note, reworkItems: sub.reworkItems, locked: sub.locked, audit: sub.audit,
      }
    : undefined
  if (placed) return review ? { ...placed, review } : placed
  if (!sub) return null
  const base: PlacementReceipt = {
    listingId: `cv_${sub.product.id}`,
    status: 'accepted',
    idempotencyKey: key,
    itemId: sub.itemId,
    shopifyProductId: `gid://shopify/Product/${sub.product.id}`,
    adminUrl: target.adminUrl(sub.product.id),
    placements: [],
    target: target.kind,
    completedAt: sub.decidedAt ?? sub.submittedAt,
    review,
  }
  if (sub.status === 'rejected')
    return { ...base, status: 'rejected', errors: [{ code: 'final_rework_requested', message: sub.note || 'Final Rework requested in Saadaa Lister' }] }
  if (sub.status === 'superseded')
    return { ...base, status: 'rejected', errors: [{ code: 'superseded', message: 'A newer transfer of this colourway replaced this one' }] }
  return base
}

export async function submitForReview(
  target: MediaTarget,
  store: SyncStore,
  p: ListingPayload,
  mediaStore: MediaStore | null,
): Promise<ItemOutcome> {
  const existing = receiptFor(store, target, p.idempotencyKey)
  if (existing) return { httpStatus: 200, replayed: true, receipt: existing }

  const res = await resolveProduct(target, p)
  if (!res.ok) {
    return {
      httpStatus: 422, replayed: false,
      receipt: { listingId: '', status: 'rejected', idempotencyKey: p.idempotencyKey, itemId: p.source.itemId, placements: [], errors: [res.error], target: target.kind, completedAt: now() },
    }
  }
  const product = res.product

  // Move inline bytes to files so the store stays small and the review page can show them.
  const media = await Promise.all(p.media.map(async m => {
    if (!m.attachment || !mediaStore) return { ...m }
    const { attachment, ...rest } = m
    return { ...rest, attachmentFile: await mediaStore.save(m.contentSha256, m.filename, attachment) }
  }))

  // A newer transfer of the same colourway replaces any submission still waiting.
  const at = now()
  const sameItem = store.listSubmissions().filter(o => o.itemId === p.source.itemId && (o.payload.channel ?? 'ecom') === (p.channel ?? 'ecom'))
  for (const old of sameItem) {
    if (old.status === 'pending_review') {
      store.saveSubmission({
        ...old, status: 'superseded', decidedAt: at, supersededBy: p.idempotencyKey,
        audit: [...(old.audit ?? []), { at, actor: 'Content Vault', role: ROLES.reviewer, action: 'superseded', note: 'A newer Vault iteration arrived' }],
      })
    }
  }

  // Guardrail: slots flagged in the latest Final Rework must come back as a new Vault iteration.
  const lastRework = sameItem.filter(o => o.status === 'rejected').sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))[0]
  const blockers = lastRework ? unresolvedRework(lastRework, p) : []

  // Audit: carry the Vault approvals (with iteration numbers) into the Lister's trail.
  const vaultEvents: AuditEvent[] = p.media.map(m => {
    const appr = p.approval.approvals[p.media.indexOf(m)] ?? p.approval.approvals[0]
    return {
      at: appr?.approvedAt ?? p.approval.gatePassedAt, actor: appr?.approvedBy ?? 'unknown', role: ROLES.reviewer,
      action: 'vault_approved', target: `${String(m.position).padStart(2, '0')} ${m.slotCode}`, version: m.version,
    }
  })
  const history = lastRework?.audit ?? []

  const live = await target.listImages(product.id)
  const sub: Submission = {
    idempotencyKey: p.idempotencyKey,
    itemId: p.source.itemId,
    status: 'pending_review',
    payload: { ...p, media },
    product: { id: product.id, handle: product.handle, title: product.title, colourName: product.colourName },
    liveAtSubmit: live.map(i => ({ position: i.position, id: i.id, src: i.src })),
    submittedAt: at,
    blockers,
    audit: [
      ...history,
      ...vaultEvents,
      { at, actor: 'Content Vault', role: ROLES.reviewer, action: 'received', note: blockers.length ? `Blocked: ${blockers.join('; ')}` : `${p.media.length} approved ${p.media.length === 1 ? 'item' : 'items'} arrived for final review` },
    ],
  }
  store.saveSubmission(sub)
  return { httpStatus: 200, replayed: false, receipt: receiptFor(store, target, p.idempotencyKey) as PlacementReceipt }
}

export class ReviewError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 | 502) {
    super(message)
    this.name = 'ReviewError'
  }
}

/** Slots flagged in a Final Rework that came back with the same file and the same Vault iteration. */
export function unresolvedRework(rework: Submission, next: ListingPayload): string[] {
  const out: string[] = []
  for (const item of rework.reworkItems ?? []) {
    if (item.section === 'content' || item.section === 'listing') continue
    const before = rework.payload.media.find(m => m.position === item.position || (item.vaultAssetId && m.vaultAssetId === item.vaultAssetId))
    const after = next.media.find(m => m.position === before?.position)
    if (before && after && after.contentSha256 === before.contentSha256 && (after.version ?? 0) <= (before.version ?? 0))
      out.push(`Slot ${String(before.position).padStart(2, '0')} (${before.slotCode}) is unchanged since the Final Rework`)
  }
  return out
}

/** Final Approval: places the images at their exact Shopify positions (#01–#15) and locks the listing. */
export async function approveSubmission(
  target: MediaTarget,
  store: SyncStore,
  key: string,
  user: string,
  mediaStore: MediaStore | null,
  role: string = ROLES.finalApprover,
  opts: { force?: boolean } = {},
): Promise<PlacementReceipt> {
  const sub = store.getSubmission(key)
  if (!sub) throw new ReviewError('Submission not found', 404)
  if (sub.status !== 'pending_review') throw new ReviewError(`Already ${sub.status === 'rejected' ? 'sent back for Final Rework' : sub.status.replace('_', ' ')}`, 409)
  if (sub.blockers?.length && !opts.force) {
    throw new ReviewError(`Final Approval is blocked until the Final Rework is re-approved in the Content Vault: ${sub.blockers.join('; ')}`, 409)
  }

  const media = await Promise.all(sub.payload.media.map(async m => {
    if (!m.attachmentFile) return m
    const bytes = mediaStore ? await mediaStore.read(m.attachmentFile) : null
    if (!bytes) throw new ReviewError(`Image file for slot ${m.position} (${m.slotCode}) is missing`, 409)
    const { attachmentFile, ...rest } = m
    return { ...rest, attachment: bytes.toString('base64'), filename: m.filename ?? attachmentFile }
  }))
  const payload: ListingPayload = { ...sub.payload, media }

  // Look up by stored product id first; if the submission was queued on an earlier stand-in
  // target (fixture id) or moved, re-resolve cleanly against the active Shopify target.
  let product = await target.getProduct(sub.product.id)
  if (!product) {
    const resolved = await resolveProduct(target, payload)
    if (resolved.ok) product = resolved.product
  }
  if (!product) throw new ReviewError(`No matching Shopify product found for ${payload.product.externalSku} (${payload.variant.colourName})`, 409)
  if (!store.begin(key, product.id)) throw new ReviewError('This product is being updated right now; try again', 409)
  try {
    const { placements, removed } =
      (payload.channel ?? 'ecom') === 'lifestyle'
        ? await placeLifestyle(target, payload, product.id)
        : await placeListing(target, store, payload, product)
    const decidedAt = now()
    const receipt: PlacementReceipt = {
      listingId: `cv_${product.id}`,
      status: 'listed',
      idempotencyKey: key,
      itemId: sub.itemId,
      shopifyProductId: `gid://shopify/Product/${product.id}`,
      adminUrl: target.adminUrl(product.id),
      placements,
      removed,
      target: target.kind,
      completedAt: decidedAt,
    }
    store.saveReceipt(receipt)
    store.saveSubmission({
      ...sub,
      product: { id: product.id, handle: product.handle, title: product.title, colourName: product.colourName },
      status: 'approved',
      decidedAt,
      decidedBy: user,
      decidedRole: role,
      locked: true,
      lastError: undefined,
      audit: [...(sub.audit ?? []), { at: decidedAt, actor: user, role, action: 'final_approved', note: `Uploaded to ${target.kind} · ${placements.length} ${placements.length === 1 ? 'image' : 'images'} placed` }],
    })
    if (target.kind !== 'fixture') {
      const cdnUrls = placements.map(p => p.url).filter(u => /^https:\/\//.test(u))
      if (cdnUrls.length) void warmUrls(cdnUrls).catch(() => {})
    }
    return receiptFor(store, target, key) as PlacementReceipt
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    store.saveSubmission({ ...sub, lastError: message })
    throw new ReviewError(`Could not place the images: ${message}`, e instanceof PlacementError ? 502 : 502)
  } finally {
    store.end(key, product.id)
  }
}

const SECTIONS = new Set(['ecom', 'lifestyle', 'content', 'listing'])

/** Cleans and checks Final Rework items against the submission (exact slots only). */
export function normaliseReworkItems(sub: Submission, raw: unknown): FinalReworkItem[] {
  const list = Array.isArray(raw) ? raw : []
  const out: FinalReworkItem[] = []
  for (const r of list.slice(0, 40)) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const note = typeof o.note === 'string' ? o.note.trim().slice(0, 500) : ''
    const section = typeof o.section === 'string' && SECTIONS.has(o.section) ? (o.section as FinalReworkItem['section']) : null
    if (!section || note.length < 3) continue
    const item: FinalReworkItem = { section, note }
    if (section === 'ecom' || section === 'lifestyle') {
      const pos = Number(o.position)
      const m = sub.payload.media.find(x => x.position === pos)
      if (!m) continue // only slots that were actually sent
      Object.assign(item, { position: m.position, slotCode: m.slotCode, vaultAssetId: m.vaultAssetId })
    }
    if (section === 'content') item.field = typeof o.field === 'string' ? o.field.slice(0, 40) : 'listing'
    out.push(item)
  }
  return out
}

/** Final Rework: loops the listing back to the Content Vault with slot/section-level notes. */
export function rejectSubmission(store: SyncStore, key: string, user: string, noteOrItems: string | unknown[], role: string = ROLES.finalApprover): Submission {
  const sub = store.getSubmission(key)
  if (!sub) throw new ReviewError('Submission not found', 404)
  if (sub.status !== 'pending_review') throw new ReviewError(`Already ${sub.status.replace('_', ' ')}`, 409)
  const items =
    typeof noteOrItems === 'string'
      ? noteOrItems.trim().length >= 3 ? [{ section: 'listing' as const, note: noteOrItems.trim().slice(0, 500) }] : []
      : normaliseReworkItems(sub, noteOrItems)
  if (items.length === 0) throw new ReviewError('Add at least one note (on a slot, section or the listing) so the Content Vault team knows what to fix', 400)
  const at = now()
  const label = (i: FinalReworkItem) =>
    i.position ? `${String(i.position).padStart(2, '0')} ${i.slotCode}` : i.section === 'content' ? `content: ${i.field}` : i.section
  const summary = items.map(i => `${label(i)} — ${i.note}`).join(' · ').slice(0, 900)
  const next: Submission = {
    ...sub, status: 'rejected', decidedAt: at, decidedBy: user, decidedRole: role, note: summary, reworkItems: items,
    audit: [...(sub.audit ?? []), ...items.map(i => ({ at, actor: user, role, action: 'final_rework_requested' as const, target: label(i), note: i.note }))],
  }
  store.saveSubmission(next)
  return next
}

/** Errors shown per submission in the review page (e.g. a deleted image file). Local files only. */
export async function submissionProblems(sub: Submission, mediaStore: MediaStore | null): Promise<FieldError[]> {
  const out: FieldError[] = []
  if (!mediaStore || mediaStore.kind === 'blob') return out
  for (const m of sub.payload.media) {
    if (m.attachmentFile && !(await mediaStore.read(m.attachmentFile)))
      out.push({ code: 'missing_file', field: `media[${m.position}]`, message: `Slot ${m.position} file is missing` })
  }
  return out
}

/**
 * Lifestyle test destination: Shopify has no lifestyle gallery, so only the fixture target keeps
 * one (per product). Approval replaces that gallery with the approved set, in position order.
 */
export async function placeLifestyle(target: MediaTarget, payload: ListingPayload, productId: string) {
  if (!target.setLifestyle) throw new PlacementError('Lifestyle has no destination on this target (test section exists only on the stand-in)', 'unsupported_channel')
  const ordered = [...payload.media].sort((a, b) => a.position - b.position)
  const imgs = await target.setLifestyle(
    productId,
    ordered.map(m => ({ url: m.url, attachment: m.attachment, alt: m.altText, filename: `${payload.product.externalSku}_LS${m.position}_${m.slotCode}.${(m.filename ?? m.url ?? '').split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? 'webp'}` })),
  )
  const placements = ordered.map((m, i) => ({
    position: m.position, livePosition: i + 1, slotCode: m.slotCode, vaultAssetId: m.vaultAssetId,
    listerMediaId: imgs[i].id, url: imgs[i].src, action: 'added' as const,
  }))
  return { placements, removed: [] as string[] }
}
