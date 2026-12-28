import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { buildRuleSet, validateRules, type RuleInput } from '@/lib/collection-rules'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  title: string
  descriptionHtml?: string
  imageSrc?: string | null
  mode: 'smart' | 'manual'
  matchAny?: boolean
  rules?: RuleInput[]
  productIds?: string[]
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.title?.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 })
    }

    let ruleSet: { appliedDisjunctively: boolean; rules: RuleInput[] } | null = null
    if (body.mode === 'smart') {
      const err = validateRules(body.rules ?? [])
      if (err) return NextResponse.json({ error: err }, { status: 400 })
      ruleSet = buildRuleSet(body.matchAny ?? false, body.rules ?? [])
    }

    const client = clientFromEnv()
    const created = await client.createCollection({
      title: body.title.trim(),
      descriptionHtml: body.descriptionHtml,
      imageSrc: body.imageSrc,
      ruleSet,
    })
    if (created.userErrors.length || !created.id) {
      return NextResponse.json({ error: created.userErrors.join('; ') || 'Create failed' }, { status: 400 })
    }

    let productErrors: string[] = []
    if (body.mode === 'manual' && body.productIds?.length) {
      productErrors = await client.addProductsToCollection(created.id, body.productIds)
    }

    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection Created',
      `"${body.title.trim()}" (${body.mode}) — ${created.handle}`,
      { history: { area: 'collections', subjectId: created.id, subject: body.title.trim(), changes: [`Created as ${body.mode} collection — /collections/${created.handle}`] } },
    )

    return NextResponse.json({ id: created.id, handle: created.handle, productErrors })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Create failed' }, { status: 500 })
  }
}
