import type { ShopifyClient } from '@/lib/shopify-client'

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

export async function writeThemeFile(client: ShopifyClient, themeId: string, filename: string, body: string): Promise<void> {
  const d = await client.graphql<{ themeFilesUpsert: { userErrors: { filename: string; message: string }[] } }>(
    `mutation($id: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) {
       themeFilesUpsert(themeId: $id, files: $files) {
         upsertedThemeFiles { filename }
         userErrors { filename message }
       }
     }`, { id: themeId, files: [{ filename, body: { type: 'TEXT', value: body } }] })
  const errs = d.themeFilesUpsert.userErrors
  if (errs.length) throw new Error(errs.map(e => `${e.filename}: ${e.message}`).join('; '))
}
