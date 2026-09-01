import { NextRequest } from 'next/server'
import { clientFromEnv, ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { buildMetafieldValue, MetafieldValueError, UnsupportedMetafieldType } from '@/lib/metafield-builder'
import { buildProductPayload, metafieldColumns, DEFAULT_TEMPLATE_SUFFIX } from '@/lib/product-payload'
import { familyCodeFromTags, syncFamilyVariants } from '@/lib/family-variants'
import type { ProductRow } from '@/context/wizard'
import type { UploadOutcome, MetafieldOutcome } from '@/context/wizard'

interface UploadRowBody {
  row: ProductRow
  rowIndex: number
  suggestedCategory: string
  enrichedTags: string[]
  generatedSkuMap: Record<string, string>
  /** '' = Shopify's default product template. Omitted means pre-launch. */
  templateSuffix?: string
}

// Module-level singleton: caches (metafield defs, publications, taxonomy) survive
// across sequential row uploads in the same server process — avoids re-fetching
// Shopify metadata on every single row.
let _client: ShopifyClient | null = null
function getClient(): ShopifyClient {
  if (!_client) _client = clientFromEnv()
  return _client
}

export async function POST(req: NextRequest) {
  const { row, rowIndex, suggestedCategory, enrichedTags, generatedSkuMap, templateSuffix } = (await req.json()) as UploadRowBody
  const productName = row.product_name?.trim() || `Row ${rowIndex}`
  // Resolve the caller up front — request cookies aren't available inside the stream.
  const caller = await getSessionUser().catch(() => null)

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      function send(event: string, data: unknown) {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      }

      try {
        const client = getClient()
        await client.loadMetafieldDefinitions()

        // Build payload
        let payload: ReturnType<typeof buildProductPayload>
        try {
          payload = buildProductPayload(
            row, suggestedCategory, enrichedTags, generatedSkuMap ?? {},
            templateSuffix ?? DEFAULT_TEMPLATE_SUFFIX,
          )
        } catch (e) {
          const outcome: UploadOutcome = { rowIndex, productName, status: 'error', productError: String(e), metafields: [], channelsPublished: 0, channelsErrors: [], categoryErrors: [] }
          send('outcome', outcome)
          controller.close()
          return
        }

        const suggested = payload._suggested_category ?? ''
        const { _suggested_category: _, ...restPayload } = payload

        // Phase 1 — REST create
        send('progress', { phase: 1, message: 'Creating product…' })
        const restRes = await client.restPost('/products.json', { product: restPayload })

        if (restRes.status !== 201) {
          let detail = ''
          try { const b = await restRes.json(); detail = JSON.stringify(b.errors ?? b) } catch { detail = await restRes.text() }
          const outcome: UploadOutcome = { rowIndex, productName, status: 'error', productError: `HTTP ${restRes.status}: ${detail}`, metafields: [], channelsPublished: 0, channelsErrors: [], categoryErrors: [] }
          send('outcome', outcome)
          controller.close()
          return
        }

        const created = (await restRes.json()).product
        const shopifyId = String(created.id)
        const handle = created.handle ?? ''
        const ownerGid = `gid://shopify/Product/${shopifyId}`

        // Phases 2–4 each depend only on the product GID from Phase 1, NOT on
        // each other, so run them concurrently: time becomes max(2,3,4) instead
        // of 2+3+4. Create (Phase 1) stays strictly first. Throttling is handled
        // by ShopifyClient's 429/THROTTLED backoff.
        send('progress', { phase: 2, message: 'Setting metafields, category & channels…' })

        const mfOutcomes: MetafieldOutcome[] = []
        let categorySet: string | undefined
        const categoryErrors: string[] = []
        let channelsPublished = 0
        let channelsErrors: string[] = []

        // Phase 2 — metafields
        const runMetafields = async () => {
          const typedInputs: { namespace: string; key: string; type: string; value: string; ownerId: string }[] = []
          const inputToOutcomeIdx: number[] = []
          for (const { ns, key, raw } of metafieldColumns(row)) {
            const def = client.getMetafieldDef(ns, key)
            if (!def) { mfOutcomes.push({ namespace: ns, key, status: 'error', detail: 'definition not found' }); continue }
            try {
              const result = await buildMetafieldValue(def, raw, client)
              if (!result) { mfOutcomes.push({ namespace: ns, key, status: 'skipped', detail: 'empty' }); continue }
              inputToOutcomeIdx.push(mfOutcomes.length)
              mfOutcomes.push({ namespace: ns, key, status: 'pending', detail: '' })
              typedInputs.push({ namespace: ns, key, type: result.typeName, value: result.value, ownerId: ownerGid })
            } catch (e) {
              const msg = e instanceof MetafieldValueError || e instanceof UnsupportedMetafieldType ? e.message : String(e)
              mfOutcomes.push({ namespace: ns, key, status: 'error', detail: msg })
            }
          }
          if (typedInputs.length === 0) return
          try {
            const gqlRes = await client.graphql<{ metafieldsSet: { metafields: { namespace: string; key: string }[]; userErrors: { field: string; message: string }[] } }>(
              `mutation Set($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { namespace key } userErrors { field message } } }`,
              { metafields: typedInputs },
            )
            const successSet = new Set(gqlRes.metafieldsSet.metafields.map(m => `${m.namespace}.${m.key}`))
            const userErrors = gqlRes.metafieldsSet.userErrors ?? []
            for (let i = 0; i < typedInputs.length; i++) {
              const inp = typedInputs[i]
              const pos = inputToOutcomeIdx[i]
              const fk = `${inp.namespace}.${inp.key}`
              if (successSet.has(fk)) {
                mfOutcomes[pos] = { ...mfOutcomes[pos], status: 'ok', detail: '' }
              } else {
                const matched = userErrors.find(ue => ue.field?.includes(inp.key))
                mfOutcomes[pos] = { ...mfOutcomes[pos], status: 'error', detail: matched ? `${matched.field}: ${matched.message}` : 'rejected by Shopify' }
              }
            }
          } catch (e) {
            for (const pos of inputToOutcomeIdx) {
              mfOutcomes[pos] = { ...mfOutcomes[pos], status: 'error', detail: `GraphQL call failed: ${e}` }
            }
          }
        }

        // Phase 3 — taxonomy category
        const runCategory = async () => {
          if (!suggested) return
          try {
            const catGid = await client.findTaxonomyCategoryId(suggested)
            if (catGid) {
              const errs = await client.setProductCategory(ownerGid, catGid)
              if (errs.length) categoryErrors.push(...errs)
              else categorySet = suggested
            } else {
              categoryErrors.push(`No taxonomy match for '${suggested}'`)
            }
          } catch (e) { categoryErrors.push(`Category set failed: ${e}`) }
        }

        // Phase 4 — publish channels
        const runPublish = async () => {
          const { published, errors } = await client.publishToAllChannels(ownerGid)
          channelsPublished = published
          channelsErrors = errors
        }

        await Promise.all([runMetafields(), runCategory(), runPublish()])

        // Phase 5 — colour family. Every sibling carrying the style-code tag
        // gets the same ordered product_variants list, new colour included, so
        // the storefront colour picker agrees on every product right away.
        // Idempotent: siblings already carrying the list are left untouched.
        let familySync: UploadOutcome['familySync']
        const familyCode = familyCodeFromTags(enrichedTags ?? [])
        if (familyCode) {
          send('progress', { phase: 5, message: `Linking colour family ${familyCode}…` })
          try {
            const r = await syncFamilyVariants(client, familyCode, { includeIds: [ownerGid] })
            familySync = { code: familyCode, members: r.members, updated: r.updated, error: r.errors.length ? r.errors.join('; ') : undefined }
          } catch (e) {
            familySync = { code: familyCode, members: 0, updated: 0, error: e instanceof Error ? e.message : String(e) }
          }
        }

        const anyMfError   = mfOutcomes.some(m => m.status === 'error')
        const anyChanError = channelsErrors.length > 0
        const status = anyMfError || anyChanError || familySync?.error ? 'partial' : 'success'

        const outcome: UploadOutcome = {
          rowIndex, productName, status, shopifyId, handle,
          metafields: mfOutcomes, channelsPublished, channelsErrors, categorySet, categoryErrors, familySync,
        }
        send('outcome', outcome)

        // Per-product change-log entry (fire-and-forget, labeled 'New Addition').
        // The product was created on Shopify even when metafields/channels are partial.
        const mfOk = mfOutcomes.filter(m => m.status === 'ok').length
        void logChange(
          caller?.name ?? 'Unknown',
          caller?.role ?? '',
          'Product Created',
          `"${productName}" (${handle}) — id ${shopifyId}, metafields ${mfOk}/${mfOutcomes.length}, channels ${channelsPublished}${familySync ? `, family ${familySync.code} ${familySync.error ? 'FAILED' : `${familySync.members} linked`}` : ''}${status === 'partial' ? ' [partial]' : ''}`,
        )
      } catch (e) {
        const outcome: UploadOutcome = { rowIndex, productName, status: 'error', productError: String(e), metafields: [], channelsPublished: 0, channelsErrors: [], categoryErrors: [] }
        send('outcome', outcome)
      }
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
