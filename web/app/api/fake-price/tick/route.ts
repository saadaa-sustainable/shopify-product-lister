// Vercel Cron endpoint — fires every minute via vercel.json
// Also callable manually for testing
import { NextRequest, NextResponse } from 'next/server'
import { getDueCampaigns, getExpiredCampaigns, getCampaign } from '@/lib/fake-price-campaigns'
import { themeClientFromEnv } from '@/lib/shopify-theme-client'
import { PATCH_TARGETS, patchContent, revertContent, hasSentinels } from '@/lib/fake-price-liquid-patcher'
import { updateCampaign } from '@/lib/fake-price-campaigns'
import type { PatchProduct } from '@/lib/fake-price-liquid-patcher'

export const runtime = 'nodejs'

async function applyOrRevert(campaignId: string, mode: 'apply' | 'revert') {
  const campaign = await getCampaign(campaignId)
  if (!campaign) return

  const themeClient = themeClientFromEnv()
  const patchProducts: PatchProduct[] = campaign.products.map(p => ({
    title: p.title,
    category: p.category,
    tag: p.tag,
    fakePricePaise: p.fakePricePaise,
    fakeMrpPaise: p.fakeMrpPaise,
  }))

  const errors: string[] = []

  for (const target of PATCH_TARGETS) {
    try {
      const asset = await themeClient.getAsset(campaign.themeId, target.assetKey)
      if (!hasSentinels(asset.value)) {
        errors.push(`${target.assetKey}: no sentinels`)
        continue
      }
      const { patched, found } = mode === 'apply'
        ? patchContent(asset.value, target.generateContent(patchProducts))
        : revertContent(asset.value)
      if (!found) {
        errors.push(`${target.assetKey}: sentinel block not found`)
        continue
      }
      await themeClient.putAsset(campaign.themeId, target.assetKey, patched)
    } catch (err) {
      errors.push(`${target.assetKey}: ${String(err)}`)
    }
  }

  await updateCampaign(campaignId, {
    status: errors.length > 0 ? 'error' : mode === 'apply' ? 'active' : 'reverted',
    ...(mode === 'apply' ? { appliedAt: new Date().toISOString() } : { revertedAt: new Date().toISOString() }),
    errorMsg: errors.length > 0 ? errors.join('; ') : undefined,
  })
}

export async function GET(req: NextRequest) {
  // Protect with a secret so only Vercel cron can call this
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const auth = req.headers.get('authorization')
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  try {
    const due     = await getDueCampaigns()
    const expired = await getExpiredCampaigns()

    await Promise.all([
      ...due.map(c => applyOrRevert(c.id, 'apply')),
      ...expired.map(c => applyOrRevert(c.id, 'revert')),
    ])

    return NextResponse.json({
      applied:  due.map(c => c.id),
      reverted: expired.map(c => c.id),
      ts: new Date().toISOString(),
    })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
