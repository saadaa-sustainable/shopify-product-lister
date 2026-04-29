import { NextResponse } from 'next/server'
import { themeClientFromEnv } from '@/lib/shopify-theme-client'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const client = themeClientFromEnv()
    const themes = await client.listThemes()
    return NextResponse.json({
      themes: themes.map(t => ({
        id: t.id,
        name: t.name,
        role: t.role,
        updatedAt: t.updated_at,
      })),
    })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
