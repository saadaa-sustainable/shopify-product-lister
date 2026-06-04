import { NextRequest, NextResponse } from 'next/server'
import { shopifyForRequest } from '@/lib/brands/server'
import { findConflicts, type ProductCheck, type ExistingVariant } from './conflict-checker'

interface CheckBody {
  products: ProductCheck[]
}

export async function POST(req: NextRequest) {
  try {
    const { products } = (await req.json()) as CheckBody

    const client = await shopifyForRequest()

    const allSkus = products.flatMap(p => p.skus).filter(Boolean)
    const allTitles = products.map(p => p.title).filter(Boolean)

    const [existingVariants, existingTitles] = await Promise.all([
      allSkus.length > 0 ? client.findVariantsBySku(allSkus) : Promise.resolve([] as ExistingVariant[]),
      client.findProductsByTitle(allTitles),
    ])

    const conflicts = findConflicts(products, existingVariants, existingTitles)
    return NextResponse.json({ conflicts })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
