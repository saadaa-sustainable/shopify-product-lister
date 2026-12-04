import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'

/**
 * Original image bytes received from the Content Vault (inline attachments), kept until the
 * submission is decided and, on the fixture target, used as the "live" gallery image.
 * Files are named by content hash (never duplicated, never re-encoded, colour profile kept).
 *
 *  fs   — web/.data/content-vault-media/ (local runs); served by /api/content-vault/media/<name>
 *  blob — Vercel Blob `content-vault-media/<name>`, private; served by the same signed-in route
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

/**
 * Vercel Blob, PRIVATE access (needs a private Blob store): unpublished images are never on a
 * public URL. Browsers load them through /api/content-vault/media/<name>, which checks the
 * Lister session and streams the bytes with the server token.
 */
export function blobMediaStore(token: string): MediaStore {
  return {
    kind: 'blob',
    async save(sha, filename, base64) {
      const { put, head } = await import('@vercel/blob')
      const name = `${sha}.${extFrom(filename)}`
      const pathname = `${BLOB_PREFIX}${name}`
      const exists = await head(pathname, { token }).then(() => true).catch(() => false)
      if (!exists) {
        await put(pathname, Buffer.from(base64, 'base64'), {
          access: 'private', token, addRandomSuffix: false, allowOverwrite: true,
          contentType: MIME[extFrom(name)] ?? 'application/octet-stream',
        })
      }
      return name
    },
    async read(name) {
      if (!isSafeMediaName(name)) return null
      const { get } = await import('@vercel/blob')
      const res = await get(`${BLOB_PREFIX}${name}`, { access: 'private', token }).catch(() => null)
      if (!res || !res.stream) return null
      return Buffer.from(await new Response(res.stream).arrayBuffer())
    },
    url: name => `/api/content-vault/media/${name}`,
  }
}
