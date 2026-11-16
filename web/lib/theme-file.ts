import type { ShopifyClient } from '@/lib/shopify-client'
import { listerDbEnabled, recordChange, saveSnapshot, sha256 } from '@/lib/lister-db'

/** Reading and writing files on the published theme. */

export interface Theme {
  id: string
  name: string
}

export async function mainTheme(client: ShopifyClient): Promise<Theme> {
  const d = await client.graphql<{ themes: { nodes: Theme[] } }>(
    `{ themes(first: 1, roles: MAIN) { nodes { id name } } }`)
  const t = d.themes.nodes[0]
  if (!t?.id) throw new Error('No published theme found')
  return t
}

/** Bodies come back one chunk per file; 8 per request keeps each response small. Larger files
 *  (seen from ~270 KB) arrive as a signed download URL instead of inline text, so those are
 *  fetched — reading only the inline variant silently returned '' for them. */
export async function readThemeFiles(client: ShopifyClient, themeId: string, filenames: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let i = 0; i < filenames.length; i += 8) {
    const names = filenames.slice(i, i + 8)
    const d = await client.graphql<{ theme: { files: { nodes: { filename: string; body: { content?: string; url?: string } }[] } } }>(
      `query($id: ID!, $names: [String!]!) {
         theme(id: $id) {
           files(filenames: $names, first: 20) {
             nodes { filename body {
               ... on OnlineStoreThemeFileBodyText { content }
               ... on OnlineStoreThemeFileBodyUrl { url }
             } }
           }
         }
       }`, { id: themeId, names })
    await Promise.all(d.theme.files.nodes.map(async n => {
      if (n.body?.url) {
        const res = await fetch(n.body.url)
        if (!res.ok) throw new Error(`Could not download ${n.filename} (${res.status})`)
        out.set(n.filename, await res.text())
      } else out.set(n.filename, n.body?.content ?? '')
    }))
  }
  return out
}

/** Every theme write in the app goes through here, so this is where the Lister DB records it: the
 *  version being replaced is read first, and after a successful write a change_event plus both
 *  versions (before and after) are stored — saveSnapshot skips a body equal to the key's newest row.
 *  `actor` = the signed-in person's name (or 'Nightly job'); `runId` = the nightly child run.
 *  Skipped entirely when the DB is off. */
export async function writeThemeFile(
  client: ShopifyClient, themeId: string, filename: string, body: string,
  opts: { actor?: string; runId?: string | null } = {},
): Promise<void> {
  let previous: string | null = null
  if (listerDbEnabled()) {
    try { previous = (await readThemeFiles(client, themeId, [filename])).get(filename) ?? null }
    catch (e) { console.error(`[lister-db] could not read ${filename} before writing:`, e instanceof Error ? e.message : e) }
  }
  await upsertThemeFile(client, themeId, filename, body)
  if (!listerDbEnabled()) return
  const key = `theme:${filename}`
  const changeId = await recordChange({
    area: 'theme', action: 'write', op: 'write',
    target: { kind: 'theme_file', id: filename },
    summary: `Wrote ${filename}`,
    before: previous === null ? null : { sha256: sha256(previous), bytes: Buffer.byteLength(previous, 'utf8') },
    after: { sha256: sha256(body), bytes: Buffer.byteLength(body, 'utf8') },
    actor: { label: opts.actor || 'lister' },
    runId: opts.runId ?? null,
    themeId,
  })
  const runId = opts.runId ?? null
  if (previous !== null) await saveSnapshot({ key, content: previous, themeId, runId, changeId })
  await saveSnapshot({ key, content: body, themeId, runId, changeId })
}

async function upsertThemeFile(client: ShopifyClient, themeId: string, filename: string, body: string): Promise<void> {
  const d = await client.graphql<{ themeFilesUpsert: { userErrors: { filename: string; message: string }[] } }>(
    `mutation($id: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) {
       themeFilesUpsert(themeId: $id, files: $files) {
         upsertedThemeFiles { filename }
         userErrors { filename message }
       }
     }`, { id: themeId, files: [{ filename, body: { type: 'TEXT', value: body } }] })
  const errs = d.themeFilesUpsert.userErrors
  if (!errs.length) return
  // Shopify Rollouts control themes are hidden from the GraphQL theme API ("Access denied" / "Theme does not exist")
  // but still take REST asset writes — the SMCP A/B control theme was never refreshed by the nightly because of this.
  if (errs.every(e => /access denied/i.test(e.message))) {
    const id = themeId.split('/').pop()
    const res = await client.restPut(`/themes/${id}/assets.json`, { asset: { key: filename, value: body } })
    if (res.ok) return
    throw new Error(`${filename}: REST fallback HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
  }
  throw new Error(errs.map(e => `${e.filename}: ${e.message}`).join('; '))
}
