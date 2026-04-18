import { ShopifyClient } from './shopify-client'
import type { MetafieldDef } from './shopify-client'

export class MetafieldValueError extends Error {}
export class UnsupportedMetafieldType extends Error {}

export interface BuildResult {
  value: string
  typeName: string
}

function splitList(raw: string): string[] {
  return raw.split(/[,|]/).map(s => s.trim()).filter(Boolean)
}

function richTextJson(text: string): string {
  let s = text.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<\/p>|<\/div>|<\/li>/gi, '\n')
  s = s.replace(/<[^>]+>/g, '').trim()
  s = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\\n/g, '\n').replace(/\|/g, '\n')

  if (!s) return ''

  let children = s.split('\n').map(line => ({
    type: 'paragraph' as const,
    children: [{ type: 'text' as const, value: line.trim() }],
  }))

  // Trim leading/trailing blank paragraphs
  while (children.length && children[0].children[0].value === '') children.shift()
  while (children.length && children[children.length - 1].children[0].value === '') children.pop()

  if (!children.length) return ''
  return JSON.stringify({ type: 'root', children })
}

export async function buildMetafieldValue(
  def: MetafieldDef,
  raw: string,
  client: ShopifyClient,
): Promise<BuildResult | null> {
  const v = raw.trim()
  if (!v) return null

  const t = def.type.name

  if (['single_line_text_field', 'multi_line_text_field', 'color', 'url'].includes(t)) {
    return { value: v, typeName: t }
  }

  if (t === 'rich_text_field') {
    const json = richTextJson(v)
    return json ? { value: json, typeName: t } : null
  }

  if (t === 'boolean') {
    return { value: ['true', 'yes', '1', 'y'].includes(v.toLowerCase()) ? 'true' : 'false', typeName: t }
  }

  if (t === 'number_integer') {
    const n = parseInt(v, 10)
    if (isNaN(n)) throw new MetafieldValueError(`Not a valid integer: '${v}'`)
    return { value: String(n), typeName: t }
  }

  if (t === 'number_decimal') {
    const n = parseFloat(v)
    if (isNaN(n)) throw new MetafieldValueError(`Not a valid decimal: '${v}'`)
    return { value: String(n), typeName: t }
  }

  if (t === 'product_reference') {
    const gid = await client.getProductIdByHandle(v)
    if (!gid) throw new MetafieldValueError(`Product handle not found: '${v}'`)
    return { value: gid, typeName: t }
  }

  if (t === 'list.product_reference') {
    const handles = splitList(v)
    const gids: string[] = []
    for (const h of handles) {
      const gid = await client.getProductIdByHandle(h)
      if (!gid) throw new MetafieldValueError(`Product handle not found: '${h}'`)
      gids.push(gid)
    }
    return { value: JSON.stringify(gids), typeName: t }
  }

  if (t === 'metaobject_reference' || t === 'list.metaobject_reference') {
    const moDefGid = ShopifyClient.extractMetaobjectDefinitionId(def)
    if (!moDefGid) throw new MetafieldValueError(`Metafield '${def.key}' has no metaobject_definition_id validation`)
    const moType = await client.getMetaobjectTypeForDef(moDefGid)
    if (!moType) throw new MetafieldValueError(`Could not determine metaobject type for def ${moDefGid}`)

    if (t === 'metaobject_reference') {
      const gid = await client.getMetaobjectIdByHandle(moType, v)
      if (!gid) throw new MetafieldValueError(`Metaobject handle not found (type=${moType}): '${v}'`)
      return { value: gid, typeName: t }
    }

    const handles = splitList(v)
    const gids: string[] = []
    for (const h of handles) {
      const gid = await client.getMetaobjectIdByHandle(moType, h)
      if (!gid) throw new MetafieldValueError(`Metaobject handle not found (type=${moType}): '${h}'`)
      gids.push(gid)
    }
    return { value: JSON.stringify(gids), typeName: t }
  }

  throw new UnsupportedMetafieldType(
    `Type '${t}' is not yet supported (metafield: ${def.namespace}.${def.key})`
  )
}
