import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv, ShopifyClient } from '@/lib/shopify-client'
import { buildMetafieldValue, MetafieldValueError, UnsupportedMetafieldType } from '@/lib/metafield-builder'
import { metafieldColumns, parseWeightMap, parseSkuMap } from '@/lib/product-payload'
import { generateSkus, resolveColorName } from '@/lib/sku-generator'
import { findConflicts, type ExistingVariant } from '@/app/api/shopify/check-duplicates/conflict-checker'
import type { ProductRow } from '@/context/wizard'

interface ValidateBody {
  rows: ProductRow[]
}

async function validateRow(row: ProductRow, rowIdx: number, client: ShopifyClient): Promise<string[]> {
  const issues: string[] = []

  if (!row.product_name?.trim()) issues.push('product_name is required')

  const optionVals = row.option_values?.trim()
  const skuRaw = row.sku?.trim()

  if (optionVals) {
    const values = optionVals.split(',').map(v => v.trim()).filter(Boolean)

    const weightsRaw = row.variant_weights?.trim()
    if (weightsRaw) {
      const weightMap = parseWeightMap(weightsRaw)
      const missing = values.filter(v => !(v in weightMap))
      if (missing.length) issues.push(`variant_weights missing entries for: ${missing.join(', ')}`)
    }

    if (!skuRaw) {
      const colorName = resolveColorName(row)
      const result = generateSkus({ tags: row.tags ?? '', optionValues: values, colorName })
      if (result.error) issues.push(`SKU auto-generation failed: ${result.error}`)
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
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  const { rows } = (await req.json()) as ValidateBody
  try {
    const client = clientFromEnv()
    await client.loadMetafieldDefinitions()

    const results = await Promise.all(
      rows.map(async (row, i) => ({
        row: i + 2,
        product: row.product_name?.trim() || `Row ${i + 2}`,
        issues: await validateRow(row, i, client),
      }))
    )

    const generatedSkus: Record<number, Record<string, string>> = {}
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const skuRaw = row.sku?.trim()
      const optionVals = row.option_values?.trim()
      if (!skuRaw && optionVals) {
        const values = optionVals.split(',').map(v => v.trim()).filter(Boolean)
        const colorName = resolveColorName(row)
        const result = generateSkus({ tags: row.tags ?? '', optionValues: values, colorName })
        if (!result.error) generatedSkus[i] = result.skus
      }
    }

    // Does this product already exist? The sheet can be perfectly formed and still be a
    // re-upload of something live, which the Publish step would refuse — say so here, where
    // the summary claims the batch is ready.
    let existing: number[] = []
    try {
      const checks = rows.map((row, i) => {
        const skuRaw = row.sku?.trim()
        const values = (row.option_values?.trim() ?? '').split(',').map(v => v.trim()).filter(Boolean)
        const skus = skuRaw
          ? Object.values(parseSkuMap(skuRaw, values))
          : Object.values(generatedSkus[i] ?? {})
        return { title: row.product_name?.trim() ?? '', skus }
      })
      const allSkus = checks.flatMap(c => c.skus).filter(Boolean)
      const allTitles = checks.map(c => c.title).filter(Boolean)
      const [variants, titles] = await Promise.all([
        allSkus.length ? client.findVariantsBySku(allSkus) : Promise.resolve([] as ExistingVariant[]),
        client.findProductsByTitle(allTitles),
      ])
      const clash = new Set(findConflicts(checks, variants, titles).map(c => c.title.toLowerCase()))
      existing = checks
        .map((c, i) => (c.title && clash.has(c.title.toLowerCase()) ? i + 2 : -1))
        .filter(n => n > 0)
    } catch { /* advisory: the Publish step still runs the blocking check */ }

    return NextResponse.json({ results, generatedSkus, existing })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
