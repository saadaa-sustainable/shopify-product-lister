import { NextRequest, NextResponse } from 'next/server'
import { getCampaign, updateCampaign } from '@/lib/fake-price-campaigns'
import { themeClientFromEnv } from '@/lib/shopify-theme-client'
import { PATCH_TARGETS, patchContent, hasSentinels } from '@/lib/fake-price-liquid-patcher'
import type { PatchProduct } from '@/lib/fake-price-liquid-patcher'
import { getSessionUser } from '@/lib/auth'
import { logFakePriceAction } from '@/lib/fake-price-log'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  try {
    const { id } = await req.json() as { id: string }
    const campaign = await getCampaign(id)
    if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 })
    if (campaign.status === 'active') return NextResponse.json({ error: 'Already active' }, { status: 400 })

    const themeClient = themeClientFromEnv()
    const patchProducts: PatchProduct[] = campaign.products.map(p => ({
      title: p.title,
      category: p.category,
      tag: p.tag,
      fakePricePaise: p.fakePricePaise,
      fakeMrpPaise: p.fakeMrpPaise,
    }))

    const results: { assetKey: string; ok: boolean; error?: string }[] = []
    let anyFailed = false

    for (const target of PATCH_TARGETS) {
      try {
        const asset = await themeClient.getAsset(campaign.themeId, target.assetKey)
        if (!hasSentinels(asset.value)) {
          results.push({ assetKey: target.assetKey, ok: false, error: 'Sentinel markers not found — add SD_FAKE_PRICE_START/END comments to this file' })
          anyFailed = true
          continue
        }
        const injection = target.generateContent(patchProducts)
        const { patched, found } = patchContent(asset.value, injection)
        if (!found) {
          results.push({ assetKey: target.assetKey, ok: false, error: 'Could not locate sentinel block' })
          anyFailed = true
          continue
        }
        await themeClient.putAsset(campaign.themeId, target.assetKey, patched)
        results.push({ assetKey: target.assetKey, ok: true })
      } catch (err) {
        results.push({ assetKey: target.assetKey, ok: false, error: String(err) })
        anyFailed = true
      }
    }

    const updated = await updateCampaign(id, {
      status: anyFailed ? 'error' : 'active',
      appliedAt: new Date().toISOString(),
      errorMsg: anyFailed ? results.filter(r => !r.ok).map(r => `${r.assetKey}: ${r.error}`).join('; ') : undefined,
    })

    const caller = await getSessionUser()
    logFakePriceAction({
      userName: caller?.name ?? 'System',
      role: caller?.role ?? '',
      action: 'Applied',
      campaignLabel: campaign.label,
      tag: campaign.tag,
      themeName: campaign.themeName,
      productCount: campaign.products.length,
      status: anyFailed ? 'error' : 'active',
    })

    return NextResponse.json({ results, campaign: updated })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
