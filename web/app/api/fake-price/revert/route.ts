import { NextRequest, NextResponse } from 'next/server'
import { getCampaign, updateCampaign } from '@/lib/fake-price-campaigns'
import { themeClientFromEnv } from '@/lib/shopify-theme-client'
import { PATCH_TARGETS, patchContent, hasSentinels, REVERT_PLACEHOLDER } from '@/lib/fake-price-liquid-patcher'
import type { PatchProduct } from '@/lib/fake-price-liquid-patcher'
import { getSessionUser } from '@/lib/auth'
import { logFakePriceAction } from '@/lib/fake-price-log'

export const runtime = 'nodejs'

interface RevertPrice { title: string; fakePricePaise: number; fakeMrpPaise: number }

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { id: string; revertPrices?: RevertPrice[] }
    const { id, revertPrices } = body
    const campaign = await getCampaign(id)
    if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 })

    const themeClient = themeClientFromEnv()
    const results: { assetKey: string; ok: boolean; error?: string }[] = []
    let anyFailed = false

    // Build patch products from revertPrices if provided, otherwise use original campaign products
    const patchProducts: PatchProduct[] = revertPrices
      ? campaign.products.map(p => {
          const override = revertPrices.find(r => r.title === p.title)
          return {
            title: p.title,
            category: p.category,
            tag: p.tag,
            fakePricePaise: override?.fakePricePaise ?? p.currentPricePaise,
            fakeMrpPaise: override?.fakeMrpPaise ?? p.currentComparePaise,
          }
        })
      : []

    for (const target of PATCH_TARGETS) {
      try {
        const asset = await themeClient.getAsset(campaign.themeId, target.assetKey)
        if (!hasSentinels(asset.value)) {
          results.push({ assetKey: target.assetKey, ok: false, error: 'Sentinel markers not found' })
          anyFailed = true
          continue
        }
        // If revertPrices provided, patch with new prices; otherwise clear to placeholder
        const injection = patchProducts.length > 0
          ? target.generateContent(patchProducts)
          : REVERT_PLACEHOLDER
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
      status: anyFailed ? 'error' : 'reverted',
      revertedAt: new Date().toISOString(),
      errorMsg: anyFailed ? results.filter(r => !r.ok).map(r => `${r.assetKey}: ${r.error}`).join('; ') : undefined,
    })

    const caller = await getSessionUser()
    logFakePriceAction({
      userName: caller?.name ?? 'System',
      role: caller?.role ?? '',
      action: 'Reverted',
      campaignLabel: campaign.label,
      tag: campaign.tag,
      themeName: campaign.themeName,
      productCount: campaign.products.length,
      status: anyFailed ? 'error' : 'reverted',
    })

    return NextResponse.json({ results, campaign: updated })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
