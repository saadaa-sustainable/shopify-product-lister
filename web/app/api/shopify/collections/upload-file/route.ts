import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  filename: string
  mimeType?: string
  data: string // base64 (no data: prefix)
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.data || !body.filename) {
      return NextResponse.json({ error: 'filename and data are required' }, { status: 400 })
    }
    const bytes = Buffer.from(body.data, 'base64')

    const client = clientFromEnv()
    const { gid, url } = await client.uploadFileWebp({
      filename: body.filename,
      mimeType: body.mimeType ?? 'image/webp',
      bytes,
    })

    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection File Uploaded',
      `"${body.filename}" → ${gid}`,
      { imageUrl: url || undefined },
    )

    return NextResponse.json({ gid, url })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Upload failed' }, { status: 500 })
  }
}

// Big files can still be processing when POST gives up waiting: the editor polls this for the CDN url.
export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  const gid = req.nextUrl.searchParams.get('gid') ?? ''
  if (!/^gid:\/\/shopify\/MediaImage\/\d+$/.test(gid)) return NextResponse.json({ error: 'gid must be a MediaImage GID' }, { status: 400 })
  try {
    const urls = await clientFromEnv().fileUrls([gid])
    return NextResponse.json({ url: urls[gid] ?? '' })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Lookup failed' }, { status: 500 })
  }
}
