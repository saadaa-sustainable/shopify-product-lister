import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import {
  INDEX_TEMPLATE, splitIndex, joinIndex, listPills, targetPills, addCode, removeCode, classify,
  type Pill, type Gender, type Part,
} from '@/lib/home-pills'
import { styleTagOf } from '@/lib/prelaunch'

export const runtime = 'nodejs'

/**
 * Home-page placement for a launch.
 *
 * Putting a style code in a pill's tag list is what puts the drop on the home page, so it is the
 * third thing a launch turns on alongside the price and the PDP template — and the third thing
 * someone has to remember to turn off. Read and written straight from templates/index.json.
 */

/** Product tags for one style code, to work out which pills it belongs in. */
async function tagsForCode(client: ShopifyClient, code: string): Promise<{ tags: string[]; count: number }> {
  const d = await client.graphql<{ products: { nodes: { tags: string[] }[] } }>(
    `query($q: String!) { products(first: 30, query: $q) { nodes { tags } } }`,
    { q: `tag:${code}` })
  const nodes = d.products.nodes ?? []
  // Colours of one style share their category tags; the union tolerates a single mis-tagged colour.
  const union = new Set<string>()
  for (const n of nodes) for (const t of n.tags) union.add(t)
  return { tags: [...union], count: nodes.length }
}

function summarize(pills: Pill[]) {
  return pills.map(p => ({
    sectionId: p.sectionId,
    blockId: p.blockId,
    title: p.title,
    gender: p.gender,
    showAll: p.showAll,
    disabled: p.sectionDisabled,
    codes: p.codes,
  }))
}

// GET — every pill and the style codes it carries.
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const client = clientFromEnv()
    const theme = await mainTheme(client)
    const raw = (await readThemeFiles(client, theme.id, [INDEX_TEMPLATE])).get(INDEX_TEMPLATE)
    if (!raw) return NextResponse.json({ error: `${INDEX_TEMPLATE} not found on ${theme.name}` }, { status: 502 })
    const pills = listPills(splitIndex(raw).doc)
    return NextResponse.json({ theme: theme.name, pills: summarize(pills) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Read failed' }, { status: 500 })
  }
}

interface Body {
  action: 'add' | 'remove'
  tag: string
  /** Optional overrides when the product tags do not say it clearly enough. */
  gender?: Gender
  part?: Part
}

// POST { action, tag } — put a style code on the home page, or take it off.
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = (await req.json()) as Body
    const code = styleTagOf([body.tag?.trim() ?? ''])
    if (!code) return NextResponse.json({ error: `"${body.tag}" is not a style code` }, { status: 400 })
    if (body.action !== 'add' && body.action !== 'remove') {
      return NextResponse.json({ error: 'action must be add or remove' }, { status: 400 })
    }

    const client = clientFromEnv()
    const theme = await mainTheme(client)
    const raw = (await readThemeFiles(client, theme.id, [INDEX_TEMPLATE])).get(INDEX_TEMPLATE)
    if (!raw) return NextResponse.json({ error: `${INDEX_TEMPLATE} not found on ${theme.name}` }, { status: 502 })
    const { banner, doc } = splitIndex(raw)

    let changed: Pill[]
    if (body.action === 'remove') {
      changed = removeCode(doc, code)
      if (!changed.length) return NextResponse.json({ error: `${code} is not in any pill` }, { status: 404 })
    } else {
      const { tags, count } = await tagsForCode(client, code)
      if (!count) return NextResponse.json({ error: `No products carry tag "${code}"` }, { status: 404 })
      const read = classify(tags)
      const gender = body.gender ?? read.gender
      const part = body.part ?? read.part
      if (!gender || !part) {
        return NextResponse.json({
          error: `${code} does not carry the tags that say where it goes (gender ${read.gender ?? '?'}, part ${read.part ?? '?'}). Tag the products Women/Men and Topwear/Bottomwear, or pass gender and part.`,
          needsPlacement: true, gender: read.gender, part: read.part,
        }, { status: 409 })
      }
      const targets = targetPills(listPills(doc), gender, part)
      if (!targets.length) return NextResponse.json({ error: `No pill matches ${gender}/${part}` }, { status: 404 })
      changed = addCode(doc, code, targets)
      if (!changed.length) return NextResponse.json({ error: `${code} is already in all ${targets.length} matching pill(s)` }, { status: 409 })
    }

    await writeThemeFile(client, theme.id, INDEX_TEMPLATE, joinIndex(banner, doc), { actor: user.name })

    const where = changed.map(p => p.title).join(', ')
    logChange(user.name, user.role,
      body.action === 'add' ? 'Home Page Pills — code added' : 'Home Page Pills — code removed',
      `${code} ${body.action === 'add' ? 'added to' : 'removed from'} ${changed.length} pill(s): ${where}`,
      { history: { area: 'prelaunch', subject: `Home page · ${code}` } })

    return NextResponse.json({ ok: true, code, changed: summarize(changed), pills: summarize(listPills(doc)) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Operation failed' }, { status: 500 })
  }
}
