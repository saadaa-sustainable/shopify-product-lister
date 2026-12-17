import fs from 'fs'
import path from 'path'
import type { MediaTargetKind } from './contract'
import { FIXTURE_FAMILIES } from './fixture-seed'
import { fsMediaStore, sha256Hex, type MediaStore } from './media-files'

/**
 * Where Content Vault images are written.
 *
 *  fixture      (default) — a file-backed stand-in for Shopify product galleries. No network.
 *  shopify-dev  — a Shopify DEVELOPMENT store with its own credentials
 *                 (CONTENT_VAULT_SHOPIFY_STORE / CONTENT_VAULT_SHOPIFY_TOKEN). Refuses the live store.
 *  shopify-live — the live store via SHOPIFY_STORE / SHOPIFY_ACCESS_TOKEN. Locked unless
 *                 CONTENT_VAULT_ALLOW_LIVE=1 (CLAUDE.md RULE #1: live Shopify writes need explicit sign-off).
 */

export const LIVE_STORE = 'saadaa-design.myshopify.com'

export interface TargetProduct {
  /** Numeric Shopify product id as a string. */
  id: string
  handle: string
  title: string
  tags: string[]
  /** custom.product_variant_name */
  colourName?: string
  /** custom.product_variant_value, normalised to #RRGGBB when possible */
  colourHex?: string
  status?: string
}

export interface GalleryImage {
  id: string
  /** 1-based */
  position: number
  src: string
  alt: string
}

export interface NewImage {
  url?: string
  attachment?: string
  filename: string
  alt: string
}

export interface MediaTarget {
  readonly kind: MediaTargetKind
  readonly label: string
  getProduct(id: string): Promise<TargetProduct | null>
  findByHandle(handle: string): Promise<TargetProduct | null>
  /** Every product carrying the style-code tag (one product per colour). */
  findFamily(styleCode: string): Promise<TargetProduct[]>
  listImages(productId: string): Promise<GalleryImage[]>
  addImage(productId: string, img: NewImage): Promise<GalleryImage>
  /** Move one image to a 1-based position; the others shift (Shopify semantics). */
  setPosition(productId: string, imageId: string, position: number): Promise<void>
  deleteImage(productId: string, imageId: string): Promise<void>
  adminUrl(productId: string): string
  /** Lifestyle test destination (fixture only): replace the product's lifestyle gallery. */
  setLifestyle?(productId: string, imgs: NewImage[]): Promise<GalleryImage[]>
  listLifestyle?(productId: string): Promise<GalleryImage[]>
}

export const numericId = (id: string) => String(id).replace(/^gid:\/\/shopify\/Product\//, '')

/** "rgb(167,188,169)" | "#a7bca9" | "a7bca9" → "#A7BCA9" */
export function normaliseHex(v: string | undefined | null): string | undefined {
  if (!v) return undefined
  const s = v.trim()
  const rgb = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  if (rgb) return '#' + rgb.slice(1, 4).map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase()
  const hex = s.match(/^#?([0-9a-f]{6})$/i)
  return hex ? `#${hex[1].toUpperCase()}` : undefined
}

// ─────────────────────────────────────────────────────────────────────────────
// Fixture target
// ─────────────────────────────────────────────────────────────────────────────

export interface FixtureState {
  version: 1
  nextImageId: number
  products: TargetProduct[]
  images: Record<string, GalleryImage[]>
  /** Lifestyle test galleries (no Shopify equivalent). */
  lifestyle?: Record<string, GalleryImage[]>
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function buildFixtureState(): FixtureState {
  const state: FixtureState = { version: 1, nextImageId: 7_000_000_001, products: [], images: {} }
  let pid = 9_100_000_001
  for (const fam of FIXTURE_FAMILIES) {
    for (const c of fam.colours) {
      const id = String(pid++)
      const handle = `${fam.handle}-${slug(c.name)}`
      state.products.push({
        id, handle, title: `${fam.title} - ${c.name}`, tags: [fam.styleCode, fam.gender], colourName: c.name, colourHex: c.hex, status: 'active',
      })
      // Every fixture product starts with a "live" gallery: old photos plus the two pinned cards.
      const imgs: GalleryImage[] = []
      for (let pos = 1; pos <= fam.existingImages; pos++) {
        const label = pos === 2 ? 'model-specs-card' : pos === 15 ? 'gsm-care-infographic' : `old-photo-${pos}`
        imgs.push({
          id: String(state.nextImageId++),
          position: pos,
          src: `https://fixture.lister.test/cdn/${handle}/${fam.styleCode}_${pos}-${label}.webp`,
          alt: `${fam.title} - ${c.name} - ${label}`,
        })
      }
      state.images[id] = imgs
    }
  }
  return state
}

function renumber(list: GalleryImage[]) {
  list.forEach((img, i) => { img.position = i + 1 })
}

export class FixtureMediaTarget implements MediaTarget {
  readonly kind = 'fixture' as const
  readonly label = 'Fixture stand-in (no Shopify calls)'
  private state: FixtureState
  /** True when something changed since load (hosted mode flushes it to Blob). */
  dirty = false

  /** file = null keeps everything in memory (tests / hosted mode). */
  constructor(private readonly file: string | null, seed?: FixtureState, private readonly media?: MediaStore) {
    this.state = seed ?? this.load()
  }

  snapshot(): FixtureState {
    return this.state
  }

  /** Uploaded bytes become a real, viewable image (stored by content hash). */
  private async srcFor(id: string, img: NewImage): Promise<string> {
    if (img.attachment && this.media) {
      const bytes = Buffer.from(img.attachment, 'base64')
      return this.media.url(await this.media.save(sha256Hex(bytes), img.filename, img.attachment))
    }
    return img.url ?? `https://fixture.lister.test/cdn/uploads/${id}/${img.filename}`
  }

  private load(): FixtureState {
    if (this.file && fs.existsSync(this.file)) {
      try {
        return JSON.parse(fs.readFileSync(this.file, 'utf8')) as FixtureState
      } catch { /* fall through to a fresh seed */ }
    }
    const fresh = buildFixtureState()
    this.save(fresh)
    return fresh
  }

  private save(s = this.state) {
    this.dirty = true
    if (!this.file) return
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(s, null, 1))
    fs.renameSync(tmp, this.file)
  }

  private gallery(productId: string): GalleryImage[] {
    const id = numericId(productId)
    if (!this.state.images[id]) throw new Error(`fixture: product ${id} not found`)
    return this.state.images[id]
  }

  async getProduct(id: string) {
    return this.state.products.find(p => p.id === numericId(id)) ?? null
  }
  async findByHandle(handle: string) {
    return this.state.products.find(p => p.handle === handle) ?? null
  }
  async findFamily(styleCode: string) {
    const code = styleCode.toUpperCase()
    return this.state.products.filter(p => p.tags.some(t => t.toUpperCase() === code))
  }
  async listImages(productId: string) {
    return this.gallery(productId).map(i => ({ ...i }))
  }
  async addImage(productId: string, img: NewImage) {
    const list = this.gallery(productId)
    const id = String(this.state.nextImageId++)
    const src = await this.srcFor(id, img)
    const row: GalleryImage = { id, position: list.length + 1, src, alt: img.alt }
    list.push(row)
    this.save()
    return { ...row }
  }
  async setPosition(productId: string, imageId: string, position: number) {
    const list = this.gallery(productId)
    const from = list.findIndex(i => i.id === imageId)
    if (from < 0) throw new Error(`fixture: image ${imageId} not on product ${productId}`)
    const [img] = list.splice(from, 1)
    list.splice(Math.max(0, Math.min(list.length, position - 1)), 0, img)
    renumber(list)
    this.save()
  }
  async deleteImage(productId: string, imageId: string) {
    const list = this.gallery(productId)
    const at = list.findIndex(i => i.id === imageId)
    if (at >= 0) list.splice(at, 1)
    renumber(list)
    this.save()
  }
  adminUrl(productId: string) {
    return `https://fixture.lister.test/admin/products/${numericId(productId)}`
  }

  async setLifestyle(productId: string, imgs: NewImage[]) {
    const pid = numericId(productId)
    if (!this.state.images[pid]) throw new Error(`fixture: product ${pid} not found`)
    const out: GalleryImage[] = []
    for (const img of imgs) {
      const id = String(this.state.nextImageId++)
      out.push({ id, position: out.length + 1, src: await this.srcFor(id, img), alt: img.alt })
    }
    this.state.lifestyle ??= {}
    this.state.lifestyle[pid] = out
    this.save()
    return out.map(i => ({ ...i }))
  }

  async listLifestyle(productId: string) {
    return (this.state.lifestyle?.[numericId(productId)] ?? []).map(i => ({ ...i }))
  }

  /** Test/demo helper: drop all changes and reseed. */
  reset() {
    this.state = buildFixtureState()
    this.save()
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Shopify target (dev store, or live when explicitly unlocked)
// ─────────────────────────────────────────────────────────────────────────────

export class ShopifyMediaTarget implements MediaTarget {
  readonly label: string
  constructor(
    readonly kind: 'shopify-dev' | 'shopify-live',
    private readonly store: string,
    private readonly token: string,
    private readonly version: string,
  ) {
    this.label = `${kind === 'shopify-live' ? 'LIVE' : 'Dev'} Shopify store ${store}`
  }

  private get base() { return `https://${this.store}/admin/api/${this.version}` }

  private async sleep(ms: number) {
    await new Promise(resolve => setTimeout(resolve, ms))
  }

  private async rest<T>(method: string, p: string, body?: unknown): Promise<T> {
    const maxAttempts = 5
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const res = await fetch(`${this.base}${p}`, {
        method,
        headers: { 'X-Shopify-Access-Token': this.token, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      })
      if (method === 'DELETE' && res.status === 404) return {} as T
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts - 1) {
        const ra = Number(res.headers.get('Retry-After'))
        const waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : Math.min(600 * 2 ** attempt, 6_000)
        await this.sleep(waitMs)
        continue
      }
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(`Shopify ${method} ${p} → ${res.status}: ${JSON.stringify((json as { errors?: unknown }).errors ?? json)}`)
      return json as T
    }
    throw new Error(`Shopify ${method} ${p} failed after retries`)
  }

  private async gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const maxAttempts = 5
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const res = await fetch(`${this.base}/graphql.json`, {
        method: 'POST',
        headers: { 'X-Shopify-Access-Token': this.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        cache: 'no-store',
      })
      const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: Array<{ extensions?: { code?: string } }> }
      const throttled = res.status === 429 || Boolean(json.errors?.some(e => e?.extensions?.code === 'THROTTLED'))
      if ((throttled || res.status >= 500) && attempt < maxAttempts - 1) {
        const ra = Number(res.headers.get('Retry-After'))
        const waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : Math.min(600 * 2 ** attempt, 6_000)
        await this.sleep(waitMs)
        continue
      }
      if (!res.ok || json.errors) throw new Error(`Shopify GraphQL → ${res.status}: ${JSON.stringify(json.errors ?? json)}`)
      return json.data as T
    }
    throw new Error('Shopify GraphQL failed after retries')
  }

  private static readonly PRODUCT_FIELDS = `id handle title tags status
    vname: metafield(namespace: "custom", key: "product_variant_name") { value }
    vvalue: metafield(namespace: "custom", key: "product_variant_value") { value }`

  private static toProduct(n: { id: string; handle: string; title: string; tags: string[]; status: string; vname?: { value: string } | null; vvalue?: { value: string } | null }): TargetProduct {
    return {
      id: numericId(n.id), handle: n.handle, title: n.title, tags: n.tags, status: n.status,
      colourName: n.vname?.value ?? undefined, colourHex: normaliseHex(n.vvalue?.value),
    }
  }

  async getProduct(id: string) {
    const d = await this.gql<{ product: Parameters<typeof ShopifyMediaTarget.toProduct>[0] | null }>(
      `query($id: ID!) { product(id: $id) { ${ShopifyMediaTarget.PRODUCT_FIELDS} } }`,
      { id: `gid://shopify/Product/${numericId(id)}` },
    )
    return d.product ? ShopifyMediaTarget.toProduct(d.product) : null
  }
  async findByHandle(handle: string) {
    const d = await this.gql<{ productByHandle: Parameters<typeof ShopifyMediaTarget.toProduct>[0] | null }>(
      `query($h: String!) { productByHandle(handle: $h) { ${ShopifyMediaTarget.PRODUCT_FIELDS} } }`,
      { h: handle },
    )
    return d.productByHandle ? ShopifyMediaTarget.toProduct(d.productByHandle) : null
  }
  async findFamily(styleCode: string) {
    const clean = styleCode.replace(/['"*]/g, '').trim()
    const d = await this.gql<{ products: { nodes: Parameters<typeof ShopifyMediaTarget.toProduct>[0][] } }>(
      `query($q: String!) { products(first: 100, query: $q) { nodes { ${ShopifyMediaTarget.PRODUCT_FIELDS} } } }`,
      { q: `tag:'${clean}' OR sku:${clean}*` },
    )
    const seen = new Set<string>()
    return d.products.nodes
      .map(ShopifyMediaTarget.toProduct)
      .filter(p => {
        if (seen.has(p.id)) return false
        seen.add(p.id)
        return true
      })
  }
  async listImages(productId: string) {
    const d = await this.rest<{ images: Array<{ id: number; position: number; src: string; alt: string | null }> }>(
      'GET', `/products/${numericId(productId)}/images.json`,
    )
    return d.images.map(i => ({ id: String(i.id), position: i.position, src: i.src, alt: i.alt ?? '' })).sort((a, b) => a.position - b.position)
  }
  async addImage(productId: string, img: NewImage) {
    const image: Record<string, string> = { alt: img.alt, filename: img.filename }
    if (img.attachment) image.attachment = img.attachment
    else if (img.url) image.src = img.url
    const d = await this.rest<{ image: { id: number; position: number; src: string; alt: string | null } }>(
      'POST', `/products/${numericId(productId)}/images.json`, { image },
    )
    return { id: String(d.image.id), position: d.image.position, src: d.image.src, alt: d.image.alt ?? '' }
  }
  async setPosition(productId: string, imageId: string, position: number) {
    await this.rest('PUT', `/products/${numericId(productId)}/images/${imageId}.json`, { image: { id: Number(imageId), position } })
  }
  async deleteImage(productId: string, imageId: string) {
    await this.rest('DELETE', `/products/${numericId(productId)}/images/${imageId}.json`)
  }
  adminUrl(productId: string) {
    return `https://admin.shopify.com/store/${this.store.replace('.myshopify.com', '')}/products/${numericId(productId)}`
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Factory
// ─────────────────────────────────────────────────────────────────────────────

export function dataDir(): string {
  return process.env.CONTENT_VAULT_DATA_DIR || path.join(process.cwd(), '.data')
}

let cachedFixture: FixtureMediaTarget | null = null

export type TargetResult = { ok: true; target: MediaTarget } | { ok: false; error: string }

export function mediaTargetFromEnv(env: NodeJS.ProcessEnv = process.env): TargetResult {
  const kind = (env.CONTENT_VAULT_MEDIA_TARGET || 'fixture') as MediaTargetKind
  const version = env.SHOPIFY_API_VERSION || '2025-10'
  if (kind === 'fixture') {
    cachedFixture ??= new FixtureMediaTarget(path.join(dataDir(), 'content-vault-fixture.json'), undefined, fsMediaStore(dataDir()))
    return { ok: true, target: cachedFixture }
  }
  if (kind === 'shopify-dev') {
    const store = env.CONTENT_VAULT_SHOPIFY_STORE, token = env.CONTENT_VAULT_SHOPIFY_TOKEN
    if (!store || !token) return { ok: false, error: 'shopify-dev needs CONTENT_VAULT_SHOPIFY_STORE and CONTENT_VAULT_SHOPIFY_TOKEN' }
    if (store.toLowerCase() === LIVE_STORE) return { ok: false, error: 'shopify-dev refuses the live store; use a development store' }
    return { ok: true, target: new ShopifyMediaTarget('shopify-dev', store, token, version) }
  }
  if (kind === 'shopify-live') {
    if (env.CONTENT_VAULT_ALLOW_LIVE !== '1') return { ok: false, error: 'Live Shopify writes are locked (set CONTENT_VAULT_ALLOW_LIVE=1 only after explicit sign-off)' }
    const store = env.SHOPIFY_STORE, token = env.SHOPIFY_ACCESS_TOKEN
    if (!store || !token) return { ok: false, error: 'SHOPIFY_STORE and SHOPIFY_ACCESS_TOKEN must be set' }
    return { ok: true, target: new ShopifyMediaTarget('shopify-live', store, token, version) }
  }
  return { ok: false, error: `Unknown CONTENT_VAULT_MEDIA_TARGET "${kind}"` }
}
