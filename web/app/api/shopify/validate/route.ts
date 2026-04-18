import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, ShopifyClient } from '@/lib/shopify-client'

let _client: ShopifyClient | null = null
function getClient(): ShopifyClient {
  if (!_client) _client = clientFromEnv()
  return _client
}
import { buildMetafieldValue, MetafieldValueError, UnsupportedMetafieldType } from '@/lib/metafield-builder'
import { metafieldColumns, parseWeightMap } from '@/lib/product-payload'
import type { ProductRow } from '@/context/wizard'

interface ValidateBody {
  rows: ProductRow[]
}

async function validateRow(row: ProductRow, rowIdx: number, client: import('@/lib/shopify-client').ShopifyClient): Promise<string[]> {
  const issues: string[] = []

  if (!row.product_name?.trim()) issues.push('product_name is required')

  const optionVals = row.option_values?.trim()
  if (optionVals) {
    const values = optionVals.split(',').map(v => v.trim()).filter(Boolean)
    const weightsRaw = row.variant_weights?.trim()
    if (weightsRaw) {
      const weightMap = parseWeightMap(weightsRaw)
      const missing = values.filter(v => !(v in weightMap))
      if (missing.length) issues.push(`variant_weights missing entries for: ${missing.join(', ')}`)
    }
  }

  for (const { col, ns, key, raw } of metafieldColumns(row)) {
    const def = client.getMetafieldDef(ns, key)
    if (!def) {
      issues.push(`${col}: no Shopify metafield definition found for ${ns}.${key}`)
      continue
    }
    try {
      await buildMetafieldValue(def, raw, client)
    } catch (e) {
      if (e instanceof MetafieldValueError || e instanceof UnsupportedMetafieldType) {
        issues.push(`${col}: ${e.message}`)
      } else {
        issues.push(`${col}: lookup error — ${e}`)
      }
    }
  }

  return issues
}

export async function POST(req: NextRequest) {
  const { rows } = (await req.json()) as ValidateBody
  try {
    const client = getClient()
    await client.loadMetafieldDefinitions()

    const results = await Promise.all(
      rows.map(async (row, i) => ({
        row: i + 2,
        product: row.product_name?.trim() || `Row ${i + 2}`,
        issues: await validateRow(row, i, client),
      }))
    )
    return NextResponse.json({ results })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
