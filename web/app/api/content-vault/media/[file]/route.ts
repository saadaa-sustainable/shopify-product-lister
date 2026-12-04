import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { CONTENT_VAULT_DISABLED_MESSAGE, contentVaultEnabled, storageMode } from '@/lib/content-vault/context'
import { dataDir } from '@/lib/content-vault/media-target'
import { MIME, blobMediaStore, fsMediaStore, isSafeMediaName } from '@/lib/content-vault/media-files'

/** Serves a Content Vault image held for final approval / placed on the stand-in (signed-in users). */
export const runtime = 'nodejs'

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!contentVaultEnabled()) return NextResponse.json({ error: CONTENT_VAULT_DISABLED_MESSAGE }, { status: 503 })
  const { file } = await ctx.params
  if (!isSafeMediaName(file)) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (storageMode() === 'blob') return NextResponse.redirect(blobMediaStore(process.env.BLOB_READ_WRITE_TOKEN as string).url(file))
  const bytes = await fsMediaStore(dataDir()).read(file)
  if (!bytes) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const ext = file.split('.').pop()!.toLowerCase()
  return new NextResponse(new Uint8Array(bytes), {
    headers: { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': 'private, max-age=31536000, immutable' },
  })
}
