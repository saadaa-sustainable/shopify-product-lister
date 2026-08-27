import { NextRequest, NextResponse } from 'next/server'
import { themeClientFromEnv } from '@/lib/shopify-theme-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

const SETTINGS = 'config/settings_data.json'
const SECTION = 'mobile-app-nav'

// One entry of the app nav, flattened for the UI. `kind` mirrors the section's block types.
export interface NavBlock {
  id: string
  kind: string
  title: string
  url?: string
  badge?: string
  image?: string
}

interface SectionShape {
  type?: string
  blocks?: Record<string, { type: string; settings?: Record<string, unknown> }>
  block_order?: string[]
}

interface SettingsShape {
  current?: { sections?: Record<string, SectionShape> }
}

function stripJsonComments(s: string): string {
  return s.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, '')
}

async function readSettings() {
  const client = themeClientFromEnv()
  const themes = await client.listThemes()
  const main = themes.find(t => t.role === 'main')
  if (!main) throw new Error('No published theme found')
  const asset = await client.getAsset(main.id, SETTINGS)
  const raw = stripJsonComments(asset.value)
  const data = JSON.parse(raw) as SettingsShape
  const section = data.current?.sections?.[SECTION]
  if (!section) throw new Error(`Section "${SECTION}" not found in ${SETTINGS}`)
  return { client, themeId: main.id, data, section }
}

function toBlocks(section: SectionShape): NavBlock[] {
  const order = section.block_order ?? Object.keys(section.blocks ?? {})
  return order.map(id => {
    const b = section.blocks?.[id]
    const s = (b?.settings ?? {}) as Record<string, string>
    return {
      id,
      kind: b?.type ?? 'unknown',
      title: s.title ?? s.text ?? '',
      url: s.url,
      badge: s.badge_text,
      image: s.image,
    }
  })
}

// GET — the nav in render order
export async function GET() {
  try {
    const { section } = await readSettings()
    return NextResponse.json({ blocks: toBlocks(section) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}

interface Body {
  order?: string[]                                   // full block_order, top to bottom
  edits?: Record<string, { title?: string; url?: string; badge?: string }>
  remove?: string[]
}

// POST — persist a new order and/or per-block edits back into settings_data.json
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    const { client, themeId, data, section } = await readSettings()

    if (body.remove?.length) {
      for (const id of body.remove) {
        delete section.blocks?.[id]
        section.block_order = (section.block_order ?? []).filter(x => x !== id)
      }
    }

    if (body.edits) {
      for (const [id, patch] of Object.entries(body.edits)) {
        const b = section.blocks?.[id]
        if (!b) continue
        b.settings = b.settings ?? {}
        if (patch.title !== undefined) b.settings.title = patch.title
        if (patch.url !== undefined) b.settings.url = patch.url
        if (patch.badge !== undefined) b.settings.badge_text = patch.badge
      }
    }

    if (body.order?.length) {
      const known = new Set(Object.keys(section.blocks ?? {}))
      const next = body.order.filter(id => known.has(id))
      for (const id of known) if (!next.includes(id)) next.push(id)   // never drop a block silently
      section.block_order = next
    }

    await client.putAsset(themeId, SETTINGS, JSON.stringify(data, null, 2))

    const caller = await getSessionUser()
    const parts: string[] = []
    if (body.order?.length) parts.push('reordered')
    if (body.edits && Object.keys(body.edits).length) parts.push(`${Object.keys(body.edits).length} edited`)
    if (body.remove?.length) parts.push(`${body.remove.length} removed`)
    logChange(caller?.name ?? 'Unknown', caller?.role ?? '', 'Mobile Nav Updated', `App nav — ${parts.join(', ') || 'saved'}`)

    return NextResponse.json({ ok: true, blocks: toBlocks(section) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Save failed' }, { status: 500 })
  }
}
