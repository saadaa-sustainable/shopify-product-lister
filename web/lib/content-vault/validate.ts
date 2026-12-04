import {
  IDEMPOTENCY_KEY_RE,
  MAX_ALT_LENGTH,
  MAX_ATTACHMENT_BYTES,
  MAX_BATCH,
  MAX_LIFESTYLE,
  MAX_POSITION,
  PINNED_POSITIONS,
  type FieldError,
  type ListingPayload,
} from './contract'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const SHA_RE = /^[0-9a-f]{64}$/
const HEX_RE = /^#?[0-9a-fA-F]{6}$/
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/

/** Field-level validation of one item. Returns [] when valid. */
export function validatePayload(raw: unknown, at = ''): FieldError[] {
  const errs: FieldError[] = []
  const p = (f: string) => (at ? `${at}.${f}` : f)
  const bad = (field: string, message: string, code = 'invalid') => errs.push({ code, field: p(field), message })

  if (!isObj(raw)) {
    bad('', 'item must be an object')
    return errs
  }
  if (!isStr(raw.idempotencyKey) || !IDEMPOTENCY_KEY_RE.test(raw.idempotencyKey)) bad('idempotencyKey', 'must look like scv-<64 hex>')
  if (!isStr(raw.payloadVersion)) bad('payloadVersion', 'required', 'required')
  if (raw.mode !== 'create' && raw.mode !== 'update') bad('mode', 'must be create or update')
  if (raw.channel !== undefined && raw.channel !== 'ecom' && raw.channel !== 'lifestyle') bad('channel', 'must be ecom or lifestyle')
  const lifestyle = raw.channel === 'lifestyle'
  const maxPos = lifestyle ? MAX_LIFESTYLE : MAX_POSITION

  const src = raw.source
  if (!isObj(src) || src.system !== 'saadaa-content-vault' || !isStr(src.itemId)) bad('source', 'source.system must be saadaa-content-vault with an itemId')

  const prod = raw.product
  if (!isObj(prod)) bad('product', 'required', 'required')
  else {
    if (!isStr(prod.sku)) bad('product.sku', 'required', 'required')
    if (!isStr(prod.externalSku)) bad('product.externalSku', 'required', 'required')
    if (!isStr(prod.title)) bad('product.title', 'required', 'required')
    if (prod.shopifyProductId !== undefined && !/^(gid:\/\/shopify\/Product\/)?\d+$/.test(String(prod.shopifyProductId)))
      bad('product.shopifyProductId', 'must be a Shopify product GID or numeric id')
  }

  const v = raw.variant
  if (!isObj(v)) bad('variant', 'required', 'required')
  else {
    if (!isStr(v.colourwayId)) bad('variant.colourwayId', 'required', 'required')
    if (!isStr(v.colourName)) bad('variant.colourName', 'required', 'required')
    if (!isStr(v.colourHex) || !HEX_RE.test(v.colourHex)) bad('variant.colourHex', 'must be #RRGGBB')
  }

  const ap = raw.approval
  if (!isObj(ap) || !isStr(ap.gatePassedAt) || !Array.isArray(ap.approvals) || ap.approvals.length === 0)
    bad('approval', 'approval.gatePassedAt and at least one approval are required', 'required')
  else if (ap.approvals.some(a => !isObj(a) || a.decision !== 'approved'))
    bad('approval.approvals', 'every approval must have decision "approved"', 'not_approved')

  const media = raw.media
  if (!Array.isArray(media) || media.length === 0) {
    bad('media', 'at least one image is required', 'required')
    return errs
  }
  const seenPos = new Set<number>()
  const seenAsset = new Set<string>()
  media.forEach((m, i) => {
    const f = (k: string) => `media[${i}].${k}`
    if (!isObj(m)) return bad(`media[${i}]`, 'must be an object')
    const pos = m.position
    if (typeof pos !== 'number' || !Number.isInteger(pos) || pos < 1 || pos > maxPos) bad(f('position'), `integer 1..${maxPos}`)
    else if (seenPos.has(pos)) bad(f('position'), `duplicate position ${pos}`, 'duplicate_position')
    else seenPos.add(pos)
    if (!isStr(m.vaultAssetId)) bad(f('vaultAssetId'), 'required', 'required')
    else if (seenAsset.has(m.vaultAssetId)) bad(f('vaultAssetId'), 'same asset sent twice', 'duplicate_asset')
    else seenAsset.add(m.vaultAssetId)
    if (!isStr(m.slotCode)) bad(f('slotCode'), 'required', 'required')
    if (m.kind !== 'image') bad(f('kind'), 'only images can be placed in the PDP gallery', 'unsupported_kind')
    if (!isStr(m.contentSha256) || !SHA_RE.test(m.contentSha256)) bad(f('contentSha256'), 'must be 64 lowercase hex')
    if (typeof m.altText !== 'string') bad(f('altText'), 'required', 'required')
    else if (m.altText.length > MAX_ALT_LENGTH) bad(f('altText'), `max ${MAX_ALT_LENGTH} characters`)
    if (m.deltaE00 !== undefined && (typeof m.deltaE00 !== 'number' || m.deltaE00 > 1.5))
      bad(f('deltaE00'), 'colour error above 1.5 is not accepted', 'colour_out_of_tolerance')

    const hasUrl = isStr(m.url)
    const hasAtt = isStr(m.attachment)
    if (m.preserveExisting === true) return // keeps what is live; no bytes needed
    if (!hasUrl && !hasAtt) bad(f('url'), 'url or attachment is required', 'required')
    if (hasUrl) {
      try {
        if (new URL(m.url as string).protocol !== 'https:') bad(f('url'), 'must be https')
      } catch {
        bad(f('url'), 'not a valid URL')
      }
    }
    if (hasAtt) {
      const a = m.attachment as string
      if (!B64_RE.test(a)) bad(f('attachment'), 'must be plain base64 (no data: prefix)')
      else if (Math.floor((a.length * 3) / 4) > MAX_ATTACHMENT_BYTES) bad(f('attachment'), 'image larger than 20 MB')
    }
  })
  if (!lifestyle && raw.allowPartial !== true && errs.length === 0) {
    const missing: number[] = []
    for (let pos = 1; pos <= MAX_POSITION; pos++) if (!PINNED_POSITIONS.includes(pos) && !seenPos.has(pos)) missing.push(pos)
    if (missing.length) bad('media', `full colourway required (allowPartial is off); missing positions ${missing.join(', ')}`, 'missing_slots')
  }
  return errs
}

export type BatchParse =
  | { ok: true; items: ListingPayload[] }
  | { ok: false; errors: FieldError[] }

/** Accepts `{ items: [...] }` or a single item. */
export function parseBatch(body: unknown): BatchParse {
  const items = isObj(body) && Array.isArray(body.items) ? body.items : [body]
  if (items.length === 0) return { ok: false, errors: [{ code: 'required', field: 'items', message: 'no items' }] }
  if (items.length > MAX_BATCH) return { ok: false, errors: [{ code: 'too_many', field: 'items', message: `max ${MAX_BATCH} items per request` }] }
  const errors = items.flatMap((it, i) => validatePayload(it, items.length > 1 || (isObj(body) && Array.isArray(body.items)) ? `items[${i}]` : ''))
  if (errors.length) return { ok: false, errors }
  const keys = new Set<string>()
  for (const it of items as ListingPayload[]) {
    if (keys.has(it.idempotencyKey)) return { ok: false, errors: [{ code: 'duplicate_key', field: 'items', message: `idempotencyKey ${it.idempotencyKey} appears twice` }] }
    keys.add(it.idempotencyKey)
  }
  return { ok: true, items: items as ListingPayload[] }
}
