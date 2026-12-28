import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  collectionId: string
  imageSrc: string
  collectionTitle?: string
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId || !body.imageSrc) {
      return NextResponse.json({ error: 'collectionId and imageSrc are required' }, { status: 400 })
    }

    const client = clientFromEnv()
    const errors = await client.setCollectionImage(body.collectionId, body.imageSrc)
    if (errors.length) {
      return NextResponse.json({ error: errors.join('; ') }, { status: 400 })
    }

    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection Image Updated',
      `"${body.collectionTitle ?? body.collectionId}" image set`,
      { imageUrl: body.imageSrc, history: { area: 'collections', subjectId: body.collectionId, subject: body.collectionTitle, changes: [`Collection image replaced — ${body.imageSrc}`] } },
    )

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Update failed' }, { status: 500 })
  }
}
