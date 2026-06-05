import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  filename: string
  mimeType?: string
  data: string // base64 (no data: prefix)
}

export async function POST(req: NextRequest) {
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

    const caller = await getSessionUser()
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
