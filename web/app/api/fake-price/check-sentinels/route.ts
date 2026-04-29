import { NextRequest, NextResponse } from 'next/server'
import { themeClientFromEnv } from '@/lib/shopify-theme-client'
import { hasSentinels, PATCH_TARGETS } from '@/lib/fake-price-liquid-patcher'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const themeId = parseInt(req.nextUrl.searchParams.get('themeId') ?? '')
  if (!themeId) return NextResponse.json({ error: 'themeId required' }, { status: 400 })

  try {
    const client = themeClientFromEnv()
    const results: { assetKey: string; hasMarkers: boolean; error?: string }[] = []

    for (const target of PATCH_TARGETS) {
      try {
        const asset = await client.getAsset(themeId, target.assetKey)
        results.push({ assetKey: target.assetKey, hasMarkers: hasSentinels(asset.value) })
      } catch (err) {
        results.push({ assetKey: target.assetKey, hasMarkers: false, error: String(err) })
      }
    }

    const allReady = results.every(r => r.hasMarkers)
    return NextResponse.json({ results, allReady })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
