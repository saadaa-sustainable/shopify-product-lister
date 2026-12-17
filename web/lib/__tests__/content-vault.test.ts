import { createHash } from 'crypto'
import { NextRequest } from 'next/server'
import { proxy } from '../../proxy'
import type { ListingPayload, MediaEntry } from '../content-vault/contract'
import { FixtureMediaTarget, buildFixtureState, mediaTargetFromEnv, normaliseHex } from '../content-vault/media-target'
import { resolveProduct } from '../content-vault/resolve'
import { checkApiKey, syncItem } from '../content-vault/service'
import { SyncStore } from '../content-vault/store'
import { parseBatch, validatePayload } from '../content-vault/validate'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

const SLOTS: Array<[number, string, string]> = [
  [1, 'E01_HeroFront', 'full_body'], [2, 'ModelSpecs', 'model_specs'], [3, 'E02_FullBodyFront', 'full_body'],
  [4, 'E03_SideProfile', 'full_body'], [5, 'E04_StudioBack', 'full_body'], [6, 'E05_MidThighFront', 'mid_seated'],
  [7, 'E06_MidThighRear', 'mid_seated'], [8, 'E07_SeatedBench', 'mid_seated'], [9, 'E08_SeatedPlinth', 'mid_seated'],
  [10, 'E10_MotionDrape', 'candid_motion'], [11, 'E12_EditorialPortrait', 'candid_motion'], [12, 'E13_NecklineDetail', 'closeup_detail'],
  [13, 'E14_SleeveHemDetail', 'closeup_detail'], [14, 'E15_FabricMacro', 'closeup_detail'], [15, 'Infographic', 'infographic'],
]

function media(version = 'v1', skip: number[] = [2, 15]): MediaEntry[] {
  return SLOTS.filter(([p]) => !skip.includes(p)).map(([position, slotCode, segment]) => ({
    position, slotCode, segment, kind: 'image' as const,
    vaultAssetId: `asset-${slotCode}`,
    url: `https://media.saadaa-vault.test/SMDPT/black/${slotCode}-${version}.webp`,
    altText: `Polo — Black — ${slotCode}`,
    contentSha256: sha(`${slotCode}-${version}`),
    deltaE00: 0.8,
  }))
}

function payload(over: Partial<ListingPayload> = {}, m: MediaEntry[] = media()): ListingPayload {
  return {
    idempotencyKey: `scv-${sha(JSON.stringify(m.map(x => `${x.position}:${x.contentSha256}:${x.version ?? 0}`)) + (over.allowPartial ? 'p' : ''))}`,
    payloadVersion: '2026-12-02',
    source: { system: 'saadaa-content-vault', itemId: 'SMDPT:black', exportedAt: '2026-12-02T06:00:00Z' },
    product: { sku: 'SMDPT', externalSku: 'SMPPT', title: "Men's Cotton Pique Polo", shopifyHandle: 'men-polo-t-shirts' },
    variant: { colourwayId: 'black', colourName: 'Black', colourHex: '#1B1B1D' },
    media: m,
    approval: { gatePassedAt: '2026-12-02T05:59:00Z', approvals: [{ approvedBy: 'Admin', approvedAt: '2026-12-02T05:00:00Z', decision: 'approved' }] },
    mode: 'update',
    ...over,
  }
}

const fresh = () => ({ target: new FixtureMediaTarget(null, buildFixtureState()), store: new SyncStore(null) })

describe('content vault: validation', () => {
  it('accepts a full colourway', () => {
    expect(validatePayload(payload())).toEqual([])
  })
  it('rejects duplicate positions, bad hashes, colour drift and non-https urls', () => {
    const m = media()
    m[1].position = m[0].position
    m[2].contentSha256 = 'xyz'
    m[3].deltaE00 = 2.1
    m[4].url = 'http://insecure.test/a.webp'
    const codes = validatePayload(payload({}, m)).map(e => e.code)
    expect(codes).toEqual(expect.arrayContaining(['duplicate_position', 'invalid', 'colour_out_of_tolerance']))
    expect(validatePayload(payload({}, m)).some(e => e.field === 'media[4].url')).toBe(true)
  })
  it('requires every non-pinned slot unless allowPartial', () => {
    const partial = media('v1', [2, 15, 9, 10])
    expect(validatePayload(payload({}, partial)).map(e => e.code)).toContain('missing_slots')
    expect(validatePayload(payload({ allowPartial: true }, partial))).toEqual([])
  })
  it('rejects unapproved approvals and bad keys', () => {
    const p = payload()
    ;(p.approval.approvals[0] as { decision: string }).decision = 'rework'
    p.idempotencyKey = 'nope'
    const codes = validatePayload(p).map(e => e.code)
    expect(codes).toContain('not_approved')
    expect(validatePayload(p).some(e => e.field === 'idempotencyKey')).toBe(true)
  })
  it('limits batch size and duplicate keys', () => {
    expect(parseBatch({ items: Array.from({ length: 11 }, () => payload()) }).ok).toBe(false)
    const dup = parseBatch({ items: [payload(), payload()] })
    expect(dup.ok).toBe(false)
  })
})

describe('content vault: product resolution', () => {
  it('resolves the aliased family tag + colour name (SMDPT → SMPPT, Black)', async () => {
    const { target } = fresh()
    const r = await resolveProduct(target, payload())
    expect(r.ok && r.product.handle).toBe('men-polo-t-shirts-black')
    expect(r.ok && r.matchedBy).toBe('family_colour_name')
  })
  it('falls back to colour hex within tolerance', async () => {
    const { target } = fresh()
    const r = await resolveProduct(target, payload({ variant: { colourwayId: 'x', colourName: 'Jet', colourHex: '#1C1C1E' } }))
    expect(r.ok && r.product.colourName).toBe('Black')
    expect(r.ok && r.matchedBy).toBe('family_colour_hex')
  })
  it('never invents a product', async () => {
    const { target } = fresh()
    const r = await resolveProduct(target, payload({ product: { sku: 'SDWLP', externalSku: 'SDWLP', title: 'Linen pant' } }))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error.code).toBe('product_not_found')
  })
  it('rejects a product id from another family', async () => {
    const { target } = fresh()
    const suost = (await target.findFamily('SUOST'))[0]
    const r = await resolveProduct(target, payload({ product: { sku: 'SMDPT', externalSku: 'SMPPT', title: 'x', shopifyProductId: `gid://shopify/Product/${suost.id}` } }))
    expect(!r.ok && r.error.code).toBe('product_family_mismatch')
  })
  it('normalises rgb() swatches', () => {
    expect(normaliseHex('rgb(167,188,169)')).toBe('#A7BCA9')
  })
  it('disambiguates SUOST Women, Men, and Unisex even when Unisex carries both Men and women tags', async () => {
    const state = buildFixtureState()
    state.products = [
      { id: '9510412746998', handle: 'women-beige-oversized-t-shirt', title: 'Women Beige Oversized T-shirt', tags: ['SUOST', 'SUOST - Women', 'women'], colourName: 'Beige', colourHex: '#D6C8B4' },
      { id: '9510412714230', handle: 'men-beige-oversized-t-shirt', title: 'Men Beige Oversized T-shirt', tags: ['Men', 'SUOST', 'SUOST - Men'], colourName: 'Beige', colourHex: '#D6C8B4' },
      { id: '9347788898550', handle: 'unisex-beige-oversized-t-shirt', title: 'Unisex Beige Oversized T-shirt', tags: ['Men', 'SUOST', 'SUOST - Unisex', 'women'], colourName: 'Beige', colourHex: '#D6C8B4' },
    ]
    const target = new FixtureMediaTarget(null, state)
    const w = await resolveProduct(target, payload({ product: { sku: 'SUOSTW', externalSku: 'SUOST', title: 'Women Oversized T-Shirt', collection: 'WOMEN' }, variant: { colourwayId: 'beige', colourName: 'Beige', colourHex: '#D6C8B4' } }))
    const m = await resolveProduct(target, payload({ product: { sku: 'SUOSTM', externalSku: 'SUOST', title: 'Men Oversized T-Shirt', collection: 'MEN' }, variant: { colourwayId: 'beige', colourName: 'Beige', colourHex: '#D6C8B4' } }))
    const u = await resolveProduct(target, payload({ product: { sku: 'SUOSTC', externalSku: 'SUOST', title: 'Unisex Oversized T-Shirt', collection: 'UNISEX' }, variant: { colourwayId: 'beige', colourName: 'Beige', colourHex: '#D6C8B4' } }))
    expect(w.ok && w.product.id).toBe('9510412746998')
    expect(m.ok && m.product.id).toBe('9510412714230')
    expect(u.ok && u.product.id).toBe('9347788898550')
  })
})

describe('content vault: placement', () => {
  it('places all 13 approved slots at exact positions and keeps pinned #02 and #15', async () => {
    const { target, store } = fresh()
    const product = (await target.findByHandle('men-polo-t-shirts-black'))!
    const before = await target.listImages(product.id)
    const out = await syncItem(target, store, payload())
    expect(out.httpStatus).toBe(200)
    expect(out.receipt.status).toBe('listed')
    const after = await target.listImages(product.id)
    expect(after).toHaveLength(15)
    expect(after[1].id).toBe(before[1].id) // model specs untouched
    expect(after[14].id).toBe(before[14].id) // infographic untouched
    for (const pl of out.receipt.placements) expect(pl.livePosition).toBe(pl.position)
    const byPos = Object.fromEntries(out.receipt.placements.map(p => [p.position, p]))
    expect(byPos[1].slotCode).toBe('E01_HeroFront')
    expect(byPos[1].action).toBe('replaced')
    expect(byPos[2].action).toBe('kept')
    expect(byPos[15].action).toBe('kept')
    expect(after[0].src).toContain('E01_HeroFront-v1')
    expect(out.receipt.removed).toHaveLength(13) // old photos replaced, cards kept
  })

  it('is idempotent: same key replays the receipt with zero writes', async () => {
    const { target, store } = fresh()
    const p = payload()
    const first = await syncItem(target, store, p)
    const product = (await target.findByHandle('men-polo-t-shirts-black'))!
    const snapshot = JSON.stringify(await target.listImages(product.id))
    const add = jest.spyOn(target, 'addImage')
    const second = await syncItem(target, store, p)
    expect(second.replayed).toBe(true)
    expect(second.receipt).toEqual(first.receipt)
    expect(add).not.toHaveBeenCalled()
    expect(JSON.stringify(await target.listImages(product.id))).toBe(snapshot)
  })

  it('a changed key updates only the changed slots (out_of_sync flow)', async () => {
    const { target, store } = fresh()
    await syncItem(target, store, payload())
    const m = media()
    const hero = m.find(x => x.position === 1)!
    hero.contentSha256 = sha('hero-v2'); hero.url = 'https://media.saadaa-vault.test/hero-v2.webp'
    const add = jest.spyOn(target, 'addImage')
    const out = await syncItem(target, store, payload({}, m))
    expect(add).toHaveBeenCalledTimes(1)
    const acts = Object.fromEntries(out.receipt.placements.map(p => [p.position, p.action]))
    expect(acts[1]).toBe('replaced')
    expect(Object.values(acts).filter(a => a === 'kept')).toHaveLength(14)
    const product = (await target.findByHandle('men-polo-t-shirts-black'))!
    expect(await target.listImages(product.id)).toHaveLength(15)
  })

  it('a reorder in the Vault moves existing images instead of re-uploading', async () => {
    const { target, store } = fresh()
    await syncItem(target, store, payload())
    const m = media()
    const a = m.find(x => x.position === 3)!, b = m.find(x => x.position === 4)!
    a.position = 4; b.position = 3
    const add = jest.spyOn(target, 'addImage')
    const out = await syncItem(target, store, payload({}, m))
    expect(add).not.toHaveBeenCalled()
    const byPos = Object.fromEntries(out.receipt.placements.map(p => [p.position, p.slotCode]))
    expect(byPos[3]).toBe('E03_SideProfile')
    expect(byPos[4]).toBe('E02_FullBodyFront')
  })

  it('replaces a pinned card only when explicitly sent, and keeps the old card after #15', async () => {
    const { target, store } = fresh()
    const product = (await target.findByHandle('men-polo-t-shirts-black'))!
    const oldCard = (await target.listImages(product.id))[1]
    const out = await syncItem(target, store, payload({}, media('v1', [15])))
    expect(out.receipt.placements.find(p => p.position === 2)?.action).toBe('replaced')
    const after = await target.listImages(product.id)
    expect(after.findIndex(i => i.id === oldCard.id)).toBe(15) // position 16, not deleted
  })

  it('partial mode leaves unsent slots exactly as they are', async () => {
    const { target, store } = fresh()
    const product = (await target.findByHandle('men-polo-t-shirts-black'))!
    const before = await target.listImages(product.id)
    const out = await syncItem(target, store, payload({ allowPartial: true }, media('v1', [2, 15, 6, 7, 8, 9])))
    expect(out.httpStatus).toBe(200)
    const after = await target.listImages(product.id)
    for (const pos of [6, 7, 8, 9]) expect(after[pos - 1].id).toBe(before[pos - 1].id)
  })

  it('fills a short gallery in order (product with only 6 photos)', async () => {
    const { target, store } = fresh()
    const out = await syncItem(target, store, payload({
      product: { sku: 'SMFCT', externalSku: 'SMFCT', title: 'Flat knit collared' },
      variant: { colourwayId: 'black', colourName: 'Black', colourHex: '#1B1B1D' },
    }))
    expect(out.httpStatus).toBe(200)
    const acts = out.receipt.placements.map(p => p.action)
    expect(acts.filter(a => a === 'added').length).toBeGreaterThan(0)
    expect(out.receipt.placements.map(p => p.livePosition)).toEqual(out.receipt.placements.map((_, i) => i + 1))
  })

  it('rolls back uploads when placement fails mid-way', async () => {
    const { target, store } = fresh()
    const product = (await target.findByHandle('men-polo-t-shirts-black'))!
    const before = await target.listImages(product.id)
    let n = 0
    const realAdd = target.addImage.bind(target)
    jest.spyOn(target, 'addImage').mockImplementation(async (pid, img) => {
      if (++n === 5) throw new Error('Shopify 502')
      return realAdd(pid, img)
    })
    const out = await syncItem(target, store, payload())
    expect(out.httpStatus).toBe(502)
    expect(out.receipt.status).toBe('rejected')
    expect((await target.listImages(product.id)).map(i => i.id)).toEqual(before.map(i => i.id))
    expect(store.getReceipt(payload().idempotencyKey)).toBeNull()
  })

  it('a rejected item is not stored, so it can be fixed and resent with the same key', async () => {
    const { target, store } = fresh()
    const p = payload({ product: { sku: 'SDWLP', externalSku: 'SDWLP', title: 'x' } })
    const out = await syncItem(target, store, p)
    expect(out.httpStatus).toBe(422)
    expect(store.getReceipt(p.idempotencyKey)).toBeNull()
  })
})

describe('content vault: auth and target guards', () => {
  it('401 missing, 403 wrong, 503 unset, ok when equal', () => {
    expect(checkApiKey(null, 'k')).toMatchObject({ ok: false, status: 401 })
    expect(checkApiKey('bad', 'k')).toMatchObject({ ok: false, status: 403 })
    expect(checkApiKey('k', undefined)).toMatchObject({ ok: false, status: 503 })
    expect(checkApiKey('k', 'k')).toEqual({ ok: true })
  })
  it('proxy lets the key header through but still 401s a bare call', async () => {
    const mk = (h: Record<string, string> = {}) => new NextRequest(new URL('/api/integrations/content-vault/sync', 'https://lister.test'), { headers: h })
    expect((await proxy(mk({ 'x-content-vault-key': 'anything' }))).status).toBe(200)
    expect((await proxy(mk())).status).toBe(401)
  })
  it('live target is locked by default and dev target refuses the live store', () => {
    expect(mediaTargetFromEnv({ CONTENT_VAULT_MEDIA_TARGET: 'shopify-live', SHOPIFY_STORE: 's', SHOPIFY_ACCESS_TOKEN: 't' } as unknown as NodeJS.ProcessEnv).ok).toBe(false)
    expect(mediaTargetFromEnv({ CONTENT_VAULT_MEDIA_TARGET: 'shopify-dev', CONTENT_VAULT_SHOPIFY_STORE: 'saadaa-design.myshopify.com', CONTENT_VAULT_SHOPIFY_TOKEN: 't' } as unknown as NodeJS.ProcessEnv).ok).toBe(false)
    expect(mediaTargetFromEnv({ CONTENT_VAULT_MEDIA_TARGET: 'shopify-dev', CONTENT_VAULT_SHOPIFY_STORE: 'saadaa-dev.myshopify.com', CONTENT_VAULT_SHOPIFY_TOKEN: 't' } as unknown as NodeJS.ProcessEnv).ok).toBe(true)
  })
})

describe('content vault: final-approval queue', () => {
  const fs = require('fs') as typeof import('fs')
  const os = require('os') as typeof import('os')
  const path = require('path') as typeof import('path')
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cv-review-'))
  const { submitForReview, approveSubmission, rejectSubmission, receiptFor } = require('../content-vault/review') as typeof import('../content-vault/review')
  const { receiveItem } = require('../content-vault/service') as typeof import('../content-vault/service')
  const { fsMediaStore } = require('../content-vault/media-files') as typeof import('../content-vault/media-files')

  it('parks a transfer as pending without touching the gallery, and replays are no-ops', async () => {
    const { target, store } = fresh()
    const product = (await target.findByHandle('men-polo-t-shirts-black'))!
    const before = await target.listImages(product.id)
    const p = payload()
    const out = await receiveItem(target, store, p, { mode: 'queue', media: null })
    expect(out.httpStatus).toBe(200)
    expect(out.receipt.status).toBe('accepted')
    expect(out.receipt.review?.status).toBe('pending_review')
    expect(out.receipt.placements).toEqual([])
    expect((await target.listImages(product.id)).map(i => i.id)).toEqual(before.map(i => i.id))
    const again = await submitForReview(target, store, p, null)
    expect(again.replayed).toBe(true)
    expect(store.listSubmissions()).toHaveLength(1)
  })

  it('approve places the images at exact slots and the receipt turns listed', async () => {
    const { target, store } = fresh()
    const p = payload()
    await submitForReview(target, store, p, null)
    const receipt = await approveSubmission(target, store, p.idempotencyKey, 'Lister Admin', null)
    expect(receipt.status).toBe('listed')
    expect(receipt.review?.status).toBe('approved')
    expect(receipt.review?.decidedBy).toBe('Lister Admin')
    expect(receipt.placements.find(x => x.position === 1)?.action).toBe('replaced')
    expect(receipt.placements.find(x => x.position === 2)?.action).toBe('kept')
    expect(receiptFor(store, target, p.idempotencyKey)?.status).toBe('listed')
    await expect(approveSubmission(target, store, p.idempotencyKey, 'x', null)).rejects.toMatchObject({ status: 409 })
  })

  it('reject keeps the gallery, returns the note, and the same key stays rejected on resend', async () => {
    const { target, store } = fresh()
    const p = payload()
    await submitForReview(target, store, p, null)
    expect(() => rejectSubmission(store, p.idempotencyKey, 'Lister Admin', '')).toThrow(/note/)
    rejectSubmission(store, p.idempotencyKey, 'Lister Admin', 'Hero crop cuts the hem')
    const r = receiptFor(store, target, p.idempotencyKey)!
    expect(r.status).toBe('rejected')
    expect(r.errors?.[0]).toMatchObject({ code: 'final_rework_requested', message: 'listing — Hero crop cuts the hem' })
    const resend = await submitForReview(target, store, p, null)
    expect(resend.replayed).toBe(true)
    expect(resend.receipt.status).toBe('rejected')
  })

  it('a newer transfer of the same colourway supersedes the one still waiting', async () => {
    const { target, store } = fresh()
    const first = payload()
    await submitForReview(target, store, first, null)
    const m = media('v2')
    const second = payload({}, m)
    await submitForReview(target, store, second, null)
    expect(store.getSubmission(first.idempotencyKey)?.status).toBe('superseded')
    expect(receiptFor(store, target, first.idempotencyKey)?.errors?.[0].code).toBe('superseded')
    expect(store.getSubmission(second.idempotencyKey)?.status).toBe('pending_review')
  })

  it('stores inline bytes as files for review and restores them exactly on approve', async () => {
    const { target, store } = fresh()
    const dir = tmp()
    const m = media()
    const bytes = Buffer.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4])
    m[0] = { ...m[0], url: undefined, attachment: bytes.toString('base64'), filename: 'E01_HeroFront.webp' }
    const p = payload({}, m)
    await submitForReview(target, store, p, fsMediaStore(dir))
    const sub = store.getSubmission(p.idempotencyKey)!
    const hero = sub.payload.media.find(x => x.position === 1)!
    expect(hero.attachment).toBeUndefined()
    expect(hero.attachmentFile).toBe(`${m[0].contentSha256}.webp`)
    expect(fs.readFileSync(path.join(dir, 'content-vault-media', hero.attachmentFile!))).toEqual(bytes)
    const add = jest.spyOn(target, 'addImage')
    await approveSubmission(target, store, p.idempotencyKey, 'Admin', fsMediaStore(dir))
    const heroCall = add.mock.calls.find(c => c[1].filename.includes('E01_HeroFront'))!
    expect(heroCall[1].attachment).toBe(bytes.toString('base64'))
  })
})

describe('content vault: lifestyle test destination', () => {
  const { submitForReview, approveSubmission } = require('../content-vault/review') as typeof import('../content-vault/review')
  const { memoryMediaStore } = require('../content-vault/media-files') as typeof import('../content-vault/media-files')

  const lifestylePayload = (n = 3) => {
    const m: MediaEntry[] = Array.from({ length: n }, (_, i) => ({
      position: i + 1, slotCode: `Lifestyle${i + 1}`, kind: 'image' as const, vaultAssetId: `life-${i}`,
      attachment: Buffer.from(`img-${i}`).toString('base64'), filename: `life-${i}.webp`,
      altText: `Lifestyle ${i + 1}`, contentSha256: sha(`life-${i}`),
    }))
    return payload({ channel: 'lifestyle', source: { system: 'saadaa-content-vault', itemId: 'SMDPT:black#lifestyle', exportedAt: 'x' } }, m)
  }

  it('accepts a lifestyle set (no 15-slot rule) and places it in the stand-in lifestyle gallery on approval', async () => {
    const { target, store } = fresh()
    const media = memoryMediaStore()
    const fx = new FixtureMediaTarget(null, buildFixtureState(), media)
    expect(validatePayload(lifestylePayload())).toEqual([])
    const p = lifestylePayload()
    const out = await submitForReview(fx, store, p, media)
    expect(out.receipt.review?.status).toBe('pending_review')
    const product = (await fx.findByHandle('men-polo-t-shirts-black'))!
    const ecomBefore = await fx.listImages(product.id)
    const receipt = await approveSubmission(fx, store, p.idempotencyKey, 'Admin', media)
    expect(receipt.status).toBe('listed')
    const life = await fx.listLifestyle(product.id)
    expect(life).toHaveLength(3)
    expect(life[0].src).toMatch(/^\/api\/content-vault\/media\/[0-9a-f]{64}\.webp$/)
    expect((await fx.listImages(product.id)).map(i => i.id)).toEqual(ecomBefore.map(i => i.id)) // PDP untouched
    void target
  })

  it('lifestyle is refused on a target without a lifestyle section', async () => {
    const { store } = fresh()
    const fx = new FixtureMediaTarget(null, buildFixtureState())
    const noLife = Object.assign(Object.create(Object.getPrototypeOf(fx)), fx, { setLifestyle: undefined })
    const p = lifestylePayload(1)
    await submitForReview(noLife, store, p, null)
    await expect(approveSubmission(noLife, store, p.idempotencyKey, 'Admin', null)).rejects.toThrow(/Lifestyle has no destination/)
  })
})

describe('content vault: two-stage workflow (UI Canvas)', () => {
  const { submitForReview, approveSubmission, rejectSubmission, receiptFor } = require('../content-vault/review') as typeof import('../content-vault/review')
  const withVersion = (v: number, m = media()) => m.map(x => ({ ...x, version: v }))

  it('Final Rework flags exact slots + content, records audit, and blocks Final Approval on an unchanged resend', async () => {
    const { target, store } = fresh()
    const p1 = payload({}, withVersion(1))
    await submitForReview(target, store, p1, null)
    expect(() => rejectSubmission(store, p1.idempotencyKey, 'FA', [{ section: 'ecom', position: 99, note: 'no such slot' }])).toThrow(/at least one note/)
    const sub = rejectSubmission(store, p1.idempotencyKey, 'Final Approver (test)', [
      { section: 'ecom', position: 3, note: 'Crop cuts the hem' },
      { section: 'content', field: 'title', note: 'Say 2-Button' },
    ])
    expect(sub.reworkItems).toEqual([
      expect.objectContaining({ section: 'ecom', position: 3, slotCode: 'E02_FullBodyFront', vaultAssetId: 'asset-E02_FullBodyFront' }),
      expect.objectContaining({ section: 'content', field: 'title' }),
    ])
    const r = receiptFor(store, target, p1.idempotencyKey)!
    expect(r.status).toBe('rejected')
    expect(r.review?.reworkItems).toHaveLength(2)
    expect(r.review?.audit?.map(e => e.action)).toEqual(expect.arrayContaining(['vault_approved', 'received', 'final_rework_requested']))

    // Same file, same iteration at slot 03 (only the key changed) → arrives, advisory blocker set.
    const m2 = withVersion(1)
    m2[0] = { ...m2[0], contentSha256: sha('hero-new') }
    const p2 = payload({}, m2)
    await submitForReview(target, store, p2, null)
    expect(store.getSubmission(p2.idempotencyKey)?.blockers?.[0]).toMatch(/Slot 03 .* unchanged/)
    await expect(approveSubmission(target, store, p2.idempotencyKey, 'FA', null)).rejects.toThrow(/blocked/)

    // Re-approved in the Vault as a new iteration → no blocker → Final Approval locks the listing.
    const m3 = withVersion(1)
    m3[1] = { ...m3[1], version: 2 }
    const p3 = payload({}, m3)
    await submitForReview(target, store, p3, null)
    expect(store.getSubmission(p2.idempotencyKey)?.status).toBe('superseded')
    expect(store.getSubmission(p3.idempotencyKey)?.blockers).toEqual([])
    const done = await approveSubmission(target, store, p3.idempotencyKey, 'Final Approver (test)', null)
    expect(done.review?.locked).toBe(true)
    expect(done.review?.decidedRole).toBe('Final Approver')
    expect(done.review?.audit?.at(-1)?.action).toBe('final_approved')
  })

  it('allows Final Approver force-finalize without blocker lock and auto re-resolves stale fixture product IDs', async () => {
    const { target, store } = fresh()
    const p1 = payload({}, withVersion(1))
    await submitForReview(target, store, p1, null)
    // Simulate a submission queued earlier against a fixture product ID before switching to live Shopify.
    const stored = store.getSubmission(p1.idempotencyKey)!
    store.saveSubmission({ ...stored, product: { ...stored.product, id: '9999999999' }, blockers: ['Slot 03 advisory'] })
    const receipt = await approveSubmission(target, store, p1.idempotencyKey, 'Final Approver', null, undefined, { force: true })
    expect(receipt.status).toBe('listed')
    expect(receipt.review?.status).toBe('approved')
    expect(receipt.placements.length).toBeGreaterThan(0)
  })

  it('disambiguates SUOST Women / Men / Unisex products via collection and resolves Jet Black / Mocha Taupe aliases', async () => {
    const multiTarget = {
      kind: 'shopify-live' as const,
      label: 'test',
      getProduct: async () => null,
      findByHandle: async () => null,
      findFamily: async () => [
        { id: '101', handle: 'women-black-oversized-t-shirt', title: 'Women Black Oversized T-shirt', tags: ['SUOST', 'Women'], colourName: 'Black', colourHex: '#1B1B1D' },
        { id: '102', handle: 'men-black-oversized-t-shirt', title: 'Men Black Oversized T-shirt', tags: ['SUOST', 'Men'], colourName: 'Black', colourHex: '#1B1B1D' },
        { id: '103', handle: 'unisex-black-oversized-t-shirt', title: 'Unisex Black Oversized T-shirt', tags: ['SUOST', 'Unisex'], colourName: 'Black', colourHex: '#1B1B1D' },
        { id: '104', handle: 'women-mesa-taupe-oversized-t-shirt', title: 'Women Mesa Taupe Oversized T-shirt', tags: ['SUOST', 'Women'], colourName: 'Mesa Taupe', colourHex: '#9E8D7F' },
      ],
      listImages: async () => [],
      addImage: async () => ({ id: '1', position: 1, src: '', alt: '' }),
      setPosition: async () => {},
      deleteImage: async () => {},
      adminUrl: () => '',
    }

    const pWomen = payload({
      product: { sku: 'SUOSTW', externalSku: 'SUOST', title: 'Women Oversized T-Shirt', collection: 'WOMEN' },
      variant: { colourwayId: 'black', colourName: 'Jet Black', colourHex: '#1B1B1D' },
    })
    const pMen = payload({
      product: { sku: 'SUOSTM', externalSku: 'SUOST', title: 'Men Oversized T-Shirt', collection: 'MEN' },
      variant: { colourwayId: 'black', colourName: 'Jet Black', colourHex: '#1B1B1D' },
    })
    const pCouple = payload({
      product: { sku: 'SUOSTC', externalSku: 'SUOST', title: 'Unisex Oversized T-Shirt', collection: 'UNISEX' },
      variant: { colourwayId: 'black', colourName: 'Black', colourHex: '#1B1B1D' },
    })
    const pMocha = payload({
      product: { sku: 'SUOSTW', externalSku: 'SUOST', title: 'Women Oversized T-Shirt', collection: 'WOMEN' },
      variant: { colourwayId: 'mesa-taupe', colourName: 'Mocha Taupe', colourHex: '#9E8D7F' },
    })

    const rW = await resolveProduct(multiTarget, pWomen)
    const rM = await resolveProduct(multiTarget, pMen)
    const rC = await resolveProduct(multiTarget, pCouple)
    const rMocha = await resolveProduct(multiTarget, pMocha)
    expect(rW.ok && rW.product.id).toBe('101')
    expect(rM.ok && rM.product.id).toBe('102')
    expect(rC.ok && rC.product.id).toBe('103')
    expect(rMocha.ok && rMocha.product.id).toBe('104')
  })
})

describe('content vault: off by default on Vercel', () => {
  const { contentVaultEnabled, withContext } = require('../content-vault/context') as typeof import('../content-vault/context')
  it('is on locally, off on any Vercel deployment unless CONTENT_VAULT_ENABLED=1', () => {
    expect(contentVaultEnabled({} as unknown as NodeJS.ProcessEnv)).toBe(true)
    expect(contentVaultEnabled({ VERCEL: '1' } as unknown as NodeJS.ProcessEnv)).toBe(false)
    expect(contentVaultEnabled({ VERCEL: '1', CONTENT_VAULT_ENABLED: '1' } as unknown as NodeJS.ProcessEnv)).toBe(true)
  })
  it('refuses before touching storage when off', async () => {
    const fn = jest.fn()
    await expect(withContext(fn, { VERCEL: '1', BLOB_READ_WRITE_TOKEN: 'x' } as unknown as NodeJS.ProcessEnv)).rejects.toThrow(/switched off/)
    expect(fn).not.toHaveBeenCalled()
  })
})
