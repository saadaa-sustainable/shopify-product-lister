import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  id: string
  fields: { key: string; value: string }[]
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.id || !Array.isArray(body.fields)) {
      return NextResponse.json({ error: 'id and fields are required' }, { status: 400 })
    }
    const client = clientFromEnv()
    const r = await client.updateMetaobject(body.id, body.fields)
    if (r.userErrors.length) {
      return NextResponse.json({ error: r.userErrors.join('; ') }, { status: 400 })
    }

    logChange(caller?.name ?? 'Unknown', caller?.role ?? '', 'Metaobject Updated', `"${r.displayName}" — ${body.id}`,
      { history: { area: 'collections', subjectId: body.id, subject: r.displayName } })

    return NextResponse.json({ displayName: r.displayName })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Update failed' }, { status: 500 })
  }
}
