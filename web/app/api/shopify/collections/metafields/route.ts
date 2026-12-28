import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type CollectionMetafieldValue } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { parseFileRefs, type HistoryImageChange } from '@/lib/lister-history'

export const runtime = 'nodejs'

interface Body {
  collectionId: string
  collectionTitle?: string
  metafields: CollectionMetafieldValue[]
  imageUrls?: string[]
  changeDetails?: string
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId || !Array.isArray(body.metafields)) {
      return NextResponse.json({ error: 'collectionId and metafields are required' }, { status: 400 })
    }

    const client = clientFromEnv()

    // Image fields: capture the images they held BEFORE the write, so history can show what was replaced or
    // removed (once overwritten, nothing else remembers it). Best-effort — never blocks the save.
    const imageFields = body.metafields.filter(m => /file_reference/.test(m.type))
    let beforeValues: Record<string, string> = {}
    if (imageFields.length) {
      try { beforeValues = await client.getCollectionMetafieldValues(body.collectionId, imageFields) } catch { beforeValues = {} }
    }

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

    // Resolve old and new image URLs for history.
    let images: HistoryImageChange[] = []
    if (imageFields.length) {
      try {
        const beforeIds = imageFields.map(m => parseFileRefs(beforeValues[`${m.namespace}.${m.key}`]))
        const afterIds = imageFields.map(m => parseFileRefs(m.value))
        const urls = await client.fileUrls([...beforeIds.flat(), ...afterIds.flat()])
        images = imageFields.map((m, i) => ({
          field: m.name || m.key.replace(/_/g, ' '),
          before: beforeIds[i].map(g => urls[g]).filter(Boolean),
          after: afterIds[i].map(g => urls[g]).filter(Boolean),
        }))
      } catch { images = [] }
    }
    const imageLabels = new Set(images.map(i => i.field))
    const describeImage = (i: HistoryImageChange) =>
      `${i.field}: ${!i.after.length ? 'removed' : !i.before.length ? 'added' : 'replaced'}` +
      (i.after.length > 1 || i.before.length > 1 ? ` (${i.before.length} → ${i.after.length} images)` : '')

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
          // Image fields get a short "replaced / added / removed" line; the thumbnails carry the detail.
          changes: [
            ...(body.changeDetails ? body.changeDetails.split('  |  ') : body.metafields.map(m => `${m.name || m.key.replace(/_/g, ' ')} updated`))
              .filter(line => !imageLabels.has(line.split(':')[0].trim())),
            ...images.map(describeImage),
          ],
          images,
        },
      },
    )

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Save failed' }, { status: 500 })
  }
}
