import { NextRequest, NextResponse } from 'next/server'
import { createCampaign, deleteCampaign } from '@/lib/fake-price-campaigns'
import type { CampaignProduct } from '@/lib/fake-price-campaigns'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as {
      label: string
      tag: string
      themeId: number
      themeName: string
      products: CampaignProduct[]
      startAt: string
      endAt: string
    }

    if (!body.label || !body.tag || !body.themeId || !body.products?.length || !body.startAt || !body.endAt) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (new Date(body.startAt) >= new Date(body.endAt)) {
      return NextResponse.json({ error: 'startAt must be before endAt' }, { status: 400 })
    }

    const campaign = await createCampaign({
      label: body.label,
      tag: body.tag,
      themeId: body.themeId,
      themeName: body.themeName,
      products: body.products,
      startAt: body.startAt,
      endAt: body.endAt,
    })

    return NextResponse.json({ campaign })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { id } = await req.json() as { id: string }
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
    const ok = await deleteCampaign(id)
    return NextResponse.json({ ok })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
