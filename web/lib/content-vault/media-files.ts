import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'

/**
 * Original image bytes received from the Content Vault (inline attachments), kept until the
 * submission is decided and, on the fixture target, used as the "live" gallery image.
 * Files are named by content hash (never duplicated, never re-encoded, colour profile kept).
 *
 *  fs   — web/.data/content-vault-media/ (local runs); served by /api/content-vault/media/<name>
 *  blob — Vercel Blob `content-vault-media/<name>` (hosted test deployments); public CDN URL
 */

const SAFE_NAME = /^[0-9a-f]{64}\.(webp|jpe?g|png|gif|avif|tiff?)$/i

export const MIME: Record<string, string> = {
  webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff',
}

export function extFrom(filename: string | undefined): string {
  const e = filename?.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase() ?? 'webp'
  return MIME[e] ? e : 'webp'
}

export function isSafeMediaName(name: string) {
  return SAFE_NAME.test(name)
}

export const sha256Hex = (b: Buffer) => createHash('sha256').update(b).digest('hex')

export interface MediaStore {
  readonly kind: 'fs' | 'blob' | 'memory'
  /** Stores bytes (base64) under `<sha>.<ext>`; returns the file name. */
  save(sha256: string, filename: string | undefined, base64: string): Promise<string>
  read(name: string): Promise<Buffer | null>
  /** URL a browser can load the image from. */
  url(name: string): string
}

export function mediaDir(dataDir: string) {
  return path.join(dataDir, 'content-vault-media')
}

export function fsMediaStore(dataDir: string): MediaStore {
  return {
    kind: 'fs',
    async save(sha, filename, base64) {
      const name = `${sha}.${extFrom(filename)}`
      const dir = mediaDir(dataDir)
      fs.mkdirSync(dir, { recursive: true })
      const file = path.join(dir, name)
      if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.from(base64, 'base64'))
      return name
    },
    async read(name) {
      if (!isSafeMediaName(name)) return null
      const file = path.join(mediaDir(dataDir), name)
      return fs.existsSync(file) ? fs.readFileSync(file) : null
    },
    url: name => `/api/content-vault/media/${name}`,
  }
}

/** In-memory store for tests. */
export function memoryMediaStore(): MediaStore & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>()
  return {
    kind: 'memory',
    files,
    async save(sha, filename, base64) {
      const name = `${sha}.${extFrom(filename)}`
      if (!files.has(name)) files.set(name, Buffer.from(base64, 'base64'))
      return name
    },
    async read(name) {
      return files.get(name) ?? null
    },
    url: name => `/api/content-vault/media/${name}`,
  }
}

const BLOB_PREFIX = 'content-vault-media/'

/** Store id is embedded in the read-write token: vercel_blob_rw_<storeId>_<secret>. */
export function blobStoreId(token: string): string | null {
  return token.match(/^vercel_blob_rw_([a-z0-9]+)_/i)?.[1] ?? null
}

export function blobMediaStore(token: string, env: NodeJS.ProcessEnv = process.env): MediaStore {
  // Newer read-write tokens don't carry the store id, so the public host can be configured.
  const storeId = (env.BLOB_STORE_ID ?? '').replace(/^store_/, '') || blobStoreId(token)
  const base = env.CONTENT_VAULT_BLOB_BASE_URL
    ? env.CONTENT_VAULT_BLOB_BASE_URL.replace(/\/?$/, '/')
    : storeId ? `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com/` : ''
  return {
    kind: 'blob',
    async save(sha, filename, base64) {
      const { put, head } = await import('@vercel/blob')
      const name = `${sha}.${extFrom(filename)}`
      const pathname = `${BLOB_PREFIX}${name}`
      const exists = await head(pathname, { token }).then(() => true).catch(() => false)
      if (!exists) {
        await put(pathname, Buffer.from(base64, 'base64'), {
          access: 'public', token, addRandomSuffix: false, allowOverwrite: true,
          contentType: MIME[extFrom(name)] ?? 'application/octet-stream', cacheControlMaxAge: 31_536_000,
        })
      }
      return name
    },
    async read(name) {
      if (!isSafeMediaName(name)) return null
      const r = await fetch(`${base}${BLOB_PREFIX}${name}`)
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null
    },
    url: name => `${base}${BLOB_PREFIX}${name}`,
  }
}
