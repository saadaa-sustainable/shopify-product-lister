import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  definitionId: string
  fields: { key: string; value: string }[]
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    if (!body.definitionId || !Array.isArray(body.fields)) {
      return NextResponse.json({ error: 'definitionId and fields are required' }, { status: 400 })
    }

    const client = clientFromEnv()
    const created = await client.createMetaobject(body.definitionId, body.fields)
    if (created.userErrors.length || !created.id) {
      return NextResponse.json({ error: created.userErrors.join('; ') || 'Create failed' }, { status: 400 })
    }

    const caller = await getSessionUser()
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Metaobject Created',
      `"${created.displayName}" — ${created.id}`,
      { history: { area: 'collections', subjectId: created.id, subject: created.displayName } },
    )

    return NextResponse.json({ id: created.id, displayName: created.displayName })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Create failed' }, { status: 500 })
  }
}
