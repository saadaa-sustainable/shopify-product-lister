import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export async function GET() {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const client = clientFromEnv()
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
