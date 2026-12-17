import { MAX_POSITION, PINNED_POSITIONS, type ListingPayload, type MediaEntry, type Placement } from './contract'
import type { GalleryImage, MediaTarget, TargetProduct } from './media-target'
import type { SyncStore } from './store'

/**
 * Places approved Vault images on one product's gallery at their exact positions.
 *
 *  1. Read the live gallery.
 *  2. For each position 1..15 decide: keep (same image already there / pinned / not sent),
 *     reuse (the same approved image is elsewhere on the product → move it), or upload.
 *  3. Reorder so every slot sits at its position; images the Vault does not own that sit
 *     beyond 15 stay, after the 15.
 *  4. Read back and verify the order.
 *  5. Only then delete images the Vault replaced (never a pinned card).
 * Any failure before step 5 removes what this run uploaded and restores the original order.
 */

export interface PlacementResult {
  placements: Placement[]
  removed: string[]
}

export class PlacementError extends Error {
  constructor(message: string, readonly code = 'placement_failed') {
    super(message)
    this.name = 'PlacementError'
  }
}

const extOf = (e: MediaEntry) => {
  const fromName = e.filename?.match(/\.([a-z0-9]+)$/i)?.[1]
  const fromUrl = e.url?.split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1]
  return (fromName || fromUrl || 'webp').toLowerCase()
}

export async function placeListing(
  target: MediaTarget,
  store: SyncStore,
  payload: ListingPayload,
  product: TargetProduct,
  now = () => new Date().toISOString(),
): Promise<PlacementResult> {
  const pid = product.id
  const original = (await target.listImages(pid)).sort((a, b) => a.position - b.position)
  const byPos = new Map<number, MediaEntry>(payload.media.map(m => [m.position, m]))
  const styleCode = payload.product.externalSku.toUpperCase()

  // Images on this product the Vault placed before, keyed by content hash (for moves / no-ops).
  const ownedBySha = new Map<string, GalleryImage>()
  for (const img of original) {
    const own = store.getMedia(img.id)
    if (own && own.productId === pid && !ownedBySha.has(own.contentSha256)) ownedBySha.set(own.contentSha256, img)
  }

  const final = new Map<number, { img: GalleryImage; action: Placement['action']; entry?: MediaEntry }>()
  const used = new Set<string>()
  const superseded: GalleryImage[] = []
  const added: GalleryImage[] = []

  const rollback = async () => {
    for (const img of added) await target.deleteImage(pid, img.id).catch(() => {})
    for (const img of original) await target.setPosition(pid, img.id, img.position).catch(() => {})
  }

  try {
    // Pass 1: reuse what is already there.
    for (let pos = 1; pos <= MAX_POSITION; pos++) {
      const entry = byPos.get(pos)
      const current = original[pos - 1]
      if (!entry || entry.preserveExisting) {
        if (current && !used.has(current.id)) { final.set(pos, { img: current, action: 'kept', entry }); used.add(current.id) }
        continue
      }
      const same = ownedBySha.get(entry.contentSha256)
      if (same && !used.has(same.id)) { final.set(pos, { img: same, action: 'kept', entry }); used.add(same.id) }
    }
    // Pass 2: upload the rest; whatever sat in that slot is superseded.
    for (let pos = 1; pos <= MAX_POSITION; pos++) {
      const entry = byPos.get(pos)
      if (!entry || entry.preserveExisting || final.has(pos)) continue
      const current = original[pos - 1]
      const img = await target.addImage(pid, {
        url: entry.url, attachment: entry.attachment, alt: entry.altText,
        filename: `${styleCode}_${pos}_${entry.slotCode}.${extOf(entry)}`,
      })
      added.push(img)
      used.add(img.id)
      final.set(pos, { img, action: current ? 'replaced' : 'added', entry })
    }
    for (const img of original) if (!used.has(img.id) && img.position <= MAX_POSITION) superseded.push(img)

    // Pinned cards that were replaced are kept (after the 15), never deleted.
    const isPinnedCard = (img: GalleryImage) => PINNED_POSITIONS.includes(img.position)
    const keepAfter = superseded.filter(isPinnedCard)
    const toDelete = superseded.filter(img => !isPinnedCard(img))
    const extras = original.filter(img => !used.has(img.id) && img.position > MAX_POSITION)

    const desired: GalleryImage[] = [
      ...[...final.keys()].sort((a, b) => a - b).map(p => (final.get(p) as { img: GalleryImage }).img),
      ...keepAfter,
      ...extras,
      ...toDelete, // parked at the end until verified, then removed
    ]

    for (let i = 0; i < desired.length; i++) await target.setPosition(pid, desired[i].id, i + 1)

    // Allow brief Shopify read-after-write propagation before declaring a position mismatch.
    let mismatch = -1
    for (let check = 0; check < 3; check++) {
      const after = (await target.listImages(pid)).sort((a, b) => a.position - b.position)
      mismatch = desired.findIndex((img, i) => after[i]?.id !== img.id)
      if (mismatch < 0) break
      if (check < 2) await new Promise(resolve => setTimeout(resolve, 500))
    }
    if (mismatch >= 0) throw new PlacementError(`verification failed at position ${mismatch + 1}`, 'verification_failed')

    for (const img of toDelete) await target.deleteImage(pid, img.id)
    store.forgetMedia(toDelete.map(i => i.id))

    const sortedPos = [...final.keys()].sort((a, b) => a - b)
    const placements: Placement[] = sortedPos.map((pos, i) => {
      const f = final.get(pos) as { img: GalleryImage; action: Placement['action']; entry?: MediaEntry }
      const slotCode = f.entry?.slotCode ?? (pos === 2 ? 'ModelSpecs' : pos === 15 ? 'Infographic' : `existing_${pos}`)
      if (f.entry && !f.entry.preserveExisting) {
        store.recordMedia({
          listerMediaId: f.img.id, productId: pid, vaultAssetId: f.entry.vaultAssetId, slotCode,
          contentSha256: f.entry.contentSha256, placedAt: now(),
        })
      }
      return {
        position: pos, livePosition: i + 1, slotCode,
        vaultAssetId: f.entry && !f.entry.preserveExisting ? f.entry.vaultAssetId : undefined,
        listerMediaId: f.img.id, url: f.img.src, action: f.action,
      }
    })
    return { placements, removed: toDelete.map(i => i.id) }
  } catch (e) {
    await rollback()
    if (e instanceof PlacementError) throw e
    throw new PlacementError(e instanceof Error ? e.message : String(e))
  }
}
