import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { findConflicts, type ProductCheck, type ExistingVariant } from './conflict-checker'

interface CheckBody {
  products: ProductCheck[]
}

export async function POST(req: NextRequest) {
  try {
    const { products } = (await req.json()) as CheckBody

    const client = clientFromEnv()

    const allSkus = products.flatMap(p => p.skus).filter(Boolean)

    if (allSkus.length === 0) {
      return NextResponse.json({ conflicts: [] })
    }

    const existingVariants: ExistingVariant[] = await client.findVariantsBySku(allSkus)

    const conflicts = findConflicts(products, existingVariants)
    return NextResponse.json({ conflicts })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
