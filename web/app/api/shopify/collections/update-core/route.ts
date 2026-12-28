import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  collectionId: string
  collectionTitle?: string
  title?: string
  descriptionHtml?: string
  templateSuffix?: string | null
  seoTitle?: string
  seoDescription?: string
  changedFields?: string[]
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId) {
      return NextResponse.json({ error: 'collectionId is required' }, { status: 400 })
    }
    const client = clientFromEnv()
    const errors = await client.updateCollectionCore(body.collectionId, {
      title: body.title,
      descriptionHtml: body.descriptionHtml,
      templateSuffix: body.templateSuffix,
      seoTitle: body.seoTitle,
      seoDescription: body.seoDescription,
    })
    if (errors.length) {
      return NextResponse.json({ error: errors.join('; ') }, { status: 400 })
    }

    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection Updated',
      `"${body.collectionTitle ?? body.collectionId}" — ${(body.changedFields ?? []).join(', ') || 'core fields'}`,
      { history: { area: 'collections', subjectId: body.collectionId, subject: body.collectionTitle, changes: [`Updated: ${(body.changedFields ?? []).join(', ') || 'core fields'}`] } },
    )

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Update failed' }, { status: 500 })
  }
}
