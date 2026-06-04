import { NextRequest, NextResponse } from 'next/server'
import { ShopifyClient } from '@/lib/shopify-client'
import { shopifyForRequest, getActiveBrand } from '@/lib/brands/server'
import { buildMetafieldValue, MetafieldValueError, UnsupportedMetafieldType } from '@/lib/metafield-builder'
import { metafieldColumns, parseWeightMap } from '@/lib/product-payload'
import { generateSkus, resolveColorName } from '@/lib/sku-generator'
import type { BrandConfig } from '@/lib/brands/types'
import type { ProductRow } from '@/context/wizard'

interface ValidateBody {
  rows: ProductRow[]
}

async function validateRow(row: ProductRow, rowIdx: number, client: ShopifyClient, brand: BrandConfig): Promise<string[]> {
  const issues: string[] = []

  if (!row.product_name?.trim()) issues.push('product_name is required')

  const sizeVals = (brand.variants === 'size+fabric' ? row.option1_values : row.option_values)?.trim()

  if (sizeVals) {
    const values = sizeVals.split(',').map(v => v.trim()).filter(Boolean)

    const weightsRaw = row.variant_weights?.trim()
    if (weightsRaw) {
      const weightMap = parseWeightMap(weightsRaw)
      const missing = values.filter(v => !(v in weightMap))
      if (missing.length) issues.push(`variant_weights missing entries for: ${missing.join(', ')}`)
    }
  }

  if (brand.sku === 'manual') {
    if (!row.sku?.trim()) issues.push('sku is required (manual SKU brand)')
  } else if (sizeVals && !row.sku?.trim()) {
    const values = sizeVals.split(',').map(v => v.trim()).filter(Boolean)
    const result = generateSkus({ tags: row.tags ?? '', optionValues: values, colorName: resolveColorName(row) })
    if (result.error) issues.push(`SKU auto-generation failed: ${result.error}`)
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
    const client = await shopifyForRequest()
    const brand = await getActiveBrand()
    await client.loadMetafieldDefinitions()

    const results = await Promise.all(
      rows.map(async (row, i) => ({
        row: i + 2,
        product: row.product_name?.trim() || `Row ${i + 2}`,
        issues: await validateRow(row, i, client, brand),
      }))
    )

    const generatedSkus: Record<number, Record<string, string>> = {}
    if (brand.sku !== 'manual') {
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
    }

    return NextResponse.json({ results, generatedSkus })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
