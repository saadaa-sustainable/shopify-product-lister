import { NextResponse } from 'next/server'
import { shopifyForRequest } from '@/lib/brands/server'

export async function GET() {
  try {
    const client = await shopifyForRequest()
    await client.loadMetafieldDefinitions()
    // Expose the internal cache as a plain object
    const defs: Record<string, unknown>[] = []
    // @ts-expect-error accessing private for serialization
    for (const def of client['metafieldDefCache'].values()) defs.push(def)
    return NextResponse.json({ defs })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
