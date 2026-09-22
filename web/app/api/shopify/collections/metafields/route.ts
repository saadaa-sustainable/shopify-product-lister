import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type CollectionMetafieldValue } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  collectionId: string
  collectionTitle?: string
  metafields: CollectionMetafieldValue[]
  imageUrls?: string[]
  changeDetails?: string
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId || !Array.isArray(body.metafields)) {
      return NextResponse.json({ error: 'collectionId and metafields are required' }, { status: 400 })
    }

    const client = clientFromEnv()
    // Empty values mean "remove this metafield" — route them to delete, since
    // metafieldsSet can't set an empty file_reference/list.
    const isEmpty = (v: string) => v === '' || v === '[]'
    const toSet = body.metafields.filter(m => !isEmpty(m.value))
    const toDelete = body.metafields.filter(m => isEmpty(m.value))
    const errors = [
      ...(await client.setCollectionMetafields(body.collectionId, toSet)),
      ...(await client.deleteCollectionMetafields(body.collectionId, toDelete.map(m => ({ namespace: m.namespace, key: m.key })))),
    ]
    if (errors.length) {
      return NextResponse.json({ error: errors.join('; ') }, { status: 400 })
    }

    const caller = await getSessionUser()
    const details = body.changeDetails
      ? `"${body.collectionTitle ?? body.collectionId}" — ${body.changeDetails}`
      : `"${body.collectionTitle ?? body.collectionId}" — ${body.metafields.length} field(s): ${body.metafields.map(m => `${m.namespace}.${m.key}`).join(', ')}`
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection Metafields Updated',
      details,
      {
        imageUrls: body.imageUrls,
        history: {
          area: 'collections', subjectId: body.collectionId, subject: body.collectionTitle,
          changes: body.changeDetails ? body.changeDetails.split('  |  ') : undefined,
        },
      },
    )

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Save failed' }, { status: 500 })
  }
}
