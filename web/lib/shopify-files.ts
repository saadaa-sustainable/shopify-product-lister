import { governedStaging } from '@/lib/shopify-change-boundary'
import type { ShopifyClient } from '@/lib/shopify-client'

/**
 * Uploads an image to Shopify Files and returns its CDN url.
 *
 * Files (not product images) is the right home for nav avatars: they belong to no product, and the
 * hardcoded drawer entries already point at cdn.shopify.com/s/files/... urls.
 *
 * Three steps, because Shopify will not take bytes over GraphQL: ask for a staged target, POST the
 * file to it, then register the uploaded object. fileCreate returns before processing finishes, so
 * the url has to be polled for.
 */

interface StagedTarget {
  url: string
  resourceUrl: string
  parameters: { name: string; value: string }[]
}

export interface UploadedFile {
  /** CDN url, for previewing in the Lister. */
  url: string
  /** Filename Shopify stored it under — what a `shopify://shop_images/<name>` reference needs. */
  storedName: string
}

export async function uploadImageToFiles(
  client: ShopifyClient,
  opts: { filename: string; mimeType: string; bytes: Buffer; alt?: string },
): Promise<UploadedFile> {
  const staged = await client.graphql<{ stagedUploadsCreate: { stagedTargets: StagedTarget[]; userErrors: { message: string }[] } }>(
    `mutation($input: [StagedUploadInput!]!) {
       stagedUploadsCreate(input: $input) {
         stagedTargets { url resourceUrl parameters { name value } }
         userErrors { message }
       }
     }`,
    {
      input: [{
        filename: opts.filename,
        mimeType: opts.mimeType,
        resource: 'FILE',
        httpMethod: 'POST',
        fileSize: String(opts.bytes.length),
      }],
    })
  if (staged.stagedUploadsCreate.userErrors.length) {
    throw new Error(staged.stagedUploadsCreate.userErrors.map(u => u.message).join('; '))
  }
  const target = staged.stagedUploadsCreate.stagedTargets[0]
  if (!target) throw new Error('Shopify returned no upload target')

  const form = new FormData()
  for (const p of target.parameters) form.append(p.name, p.value)
  form.append('file', new Blob([new Uint8Array(opts.bytes)], { type: opts.mimeType }), opts.filename)
  if (governedStaging()) throw new Error('Governed staged uploads require a dedicated approved adapter')
  const put = await fetch(target.url, { method: 'POST', body: form })
  if (!put.ok) throw new Error(`Staged upload failed (${put.status})`)

  const created = await client.graphql<{ fileCreate: { files: { id: string }[]; userErrors: { message: string }[] } }>(
    `mutation($files: [FileCreateInput!]!) {
       fileCreate(files: $files) { files { id } userErrors { message } }
     }`,
    { files: [{ originalSource: target.resourceUrl, contentType: 'IMAGE', alt: opts.alt ?? '' }] })
  if (created.fileCreate.userErrors.length) {
    throw new Error(created.fileCreate.userErrors.map(u => u.message).join('; '))
  }
  const id = created.fileCreate.files[0]?.id
  if (!id) throw new Error('Shopify returned no file')

  // Processing is async; the url is null until it finishes. ~10s of polling is plenty for an avatar.
  for (let attempt = 0; attempt < 20; attempt++) {
    const got = await client.graphql<{ node: { fileStatus?: string; image?: { url: string } } | null }>(
      `query($id: ID!) { node(id: $id) { ... on MediaImage { fileStatus image { url } } } }`, { id })
    const url = got.node?.image?.url
    if (url) {
      // Shopify may rename on collision (x.webp -> x_1.webp); the stored name is in the url path.
      const storedName = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? opts.filename)
      return { url, storedName }
    }
    if (got.node?.fileStatus === 'FAILED') throw new Error('Shopify could not process that image')
    await new Promise(r => setTimeout(r, 500))
  }
  throw new Error('Image uploaded but Shopify is still processing it — reload in a moment')
}
