import { buildFixtureState, dataDir, FixtureMediaTarget, mediaTargetFromEnv, ShopifyMediaTarget, type FixtureState, type MediaTarget } from './media-target'
import { blobMediaStore, fsMediaStore, type MediaStore } from './media-files'
import { SyncStore, syncStoreFromEnv } from './store'

/**
 * Per-request integration context: media target + sync store + media files.
 *
 *  fs   (local `npm run dev`): long-lived singletons backed by web/.data/*.json.
 *  blob (hosted, BLOB_READ_WRITE_TOKEN set; private store, private blobs): state is loaded fresh from Vercel
 *       Blob on every request (serverless instances share nothing) and written back with an ETag
 *       check; a concurrent write reruns the handler on fresh state (up to 3 tries).
 */

export interface CvContext {
  target: MediaTarget
  store: SyncStore
  media: MediaStore
  storage: 'fs' | 'blob'
}

/** One document holds both, so a placement and its receipt are saved atomically. */
const STATE_PATH = 'content-vault-state/state.json'
interface HostedState { sync: unknown; fixture: FixtureState | null }

/**
 * Off by default on any Vercel deployment (production and previews): nothing is read from or
 * written to Blob, the filesystem or Shopify until CONTENT_VAULT_ENABLED=1 is set on purpose.
 * Local `npm run dev` (no VERCEL env) keeps working as before.
 */
export function contentVaultEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !env.VERCEL || env.CONTENT_VAULT_ENABLED === '1'
}

export const CONTENT_VAULT_DISABLED_MESSAGE =
  'The Content Vault feed is switched off on this deployment. Set CONTENT_VAULT_ENABLED=1 to turn it on.'

export class ContentVaultDisabledError extends Error {
  constructor() { super(CONTENT_VAULT_DISABLED_MESSAGE) }
}

export function storageMode(env: NodeJS.ProcessEnv = process.env): 'fs' | 'blob' {
  return env.BLOB_READ_WRITE_TOKEN && env.CONTENT_VAULT_STORAGE !== 'fs' ? 'blob' : 'fs'
}

type Loaded<T> = { data: T | null; etag: string | null }

async function readBlobJson<T>(pathname: string, token: string): Promise<Loaded<T>> {
  const { get, head } = await import('@vercel/blob')
  // ETag from head(): get() reports the ETag of the (possibly compressed) response, which
  // conditional writes do not accept. Head first, so a newer body only causes a retry.
  const meta = await head(pathname, { token }).catch(() => null)
  if (!meta) return { data: null, etag: null }
  // Private: the review ledger (unpublished submissions, notes) must never be on a public URL.
  const res = await get(pathname, { access: 'private', token, useCache: false }).catch(() => null)
  if (!res || !res.stream) return { data: null, etag: null }
  return { data: JSON.parse(await new Response(res.stream).text()) as T, etag: meta.etag }
}

async function writeBlobJson(pathname: string, data: unknown, token: string, etag: string | null) {
  const { put } = await import('@vercel/blob')
  await put(pathname, JSON.stringify(data), {
    access: 'private', token, addRandomSuffix: false, contentType: 'application/json',
    ...(etag ? { ifMatch: etag } : { allowOverwrite: true }),
  })
}

class ConflictError extends Error {}

/**
 * Runs `fn` with a context and persists whatever it changed. In blob mode a write conflict
 * (another request saved first) reruns `fn` on the fresh state.
 */
export async function withContext<T>(fn: (ctx: CvContext) => Promise<T>, env: NodeJS.ProcessEnv = process.env): Promise<T> {
  if (!contentVaultEnabled(env)) throw new ContentVaultDisabledError()
  if (storageMode(env) === 'fs') {
    const t = mediaTargetFromEnv(env)
    if (!t.ok) throw new Error(t.error)
    const dir = dataDir()
    return fn({ target: t.target, store: syncStoreFromEnv(dir), media: fsMediaStore(dir), storage: 'fs' })
  }
  // Hosted: never touch the (read-only) filesystem; the fixture lives in Blob.
  const isFixture = (env.CONTENT_VAULT_MEDIA_TARGET || 'fixture') === 'fixture'
  const t = isFixture ? ({ ok: true, target: { kind: 'fixture' } } as const) : mediaTargetFromEnv(env)
  if (!t.ok) throw new Error(t.error)

  const token = env.BLOB_READ_WRITE_TOKEN as string
  const media = blobMediaStore(token)
  for (let attempt = 1; ; attempt++) {
    const loaded = await readBlobJson<HostedState>(STATE_PATH, token)
    const store = new SyncStore(null, loaded.data?.sync ?? { version: 1, receipts: {}, media: {} })
    const fixture = isFixture ? new FixtureMediaTarget(null, loaded.data?.fixture ?? buildFixtureState(), media) : null
    const target: MediaTarget = fixture ?? (t.target as unknown as ShopifyMediaTarget)
    const result = await fn({ target, store, media, storage: 'blob' })
    if (!store.dirty && !fixture?.dirty && loaded.data) return result
    try {
      await writeBlobJson(STATE_PATH, { sync: store.snapshot(), fixture: fixture?.snapshot() ?? null }, token, loaded.etag)
      return result
    } catch (e) {
      if (attempt >= 3) throw new ConflictError(`Could not save (busy): ${String(e)}`)
    }
  }
}
