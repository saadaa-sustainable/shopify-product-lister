# Collection Updates — Design Spec

**Date:** 2026-06-05
**Status:** Draft for review
**Store:** saadaa-design.myshopify.com (single-store)
**Scope:** New `Collections` tab in the Shopify Product Lister web app for creating, finding, and editing Shopify collections — including full collection metafield editing with client-side WebP conversion for image metafields.

---

## 1. Goals

1. Create a collection from the tool (smart **or** manual), mirroring Shopify's create flow (core fields + metafields).
2. View **recently created** collections (created within the last 10 days).
3. Find collections by **name** and **type** (smart / manual).
4. From inside a collection, **edit its metafields** (all types in use on this store).
5. Image metafields (`file_reference` / `list.file_reference`) convert uploads to **WebP** before storing, same as the Images tab.

## 2. Non-Goals (YAGNI)

- Publishing-channel / SEO listing / theme-template controls on create (deferred; not in "core + metafields" scope).
- Rich-text metafield editor (no `rich_text_field` definitions exist on COLLECTION for this store).
- Collection deletion / bulk operations.
- Creating new metaobjects/pages from this tool (reference pickers select **existing** entities only).
- Editing arbitrary metafield types not present on the store (a raw-JSON fallback editor covers any future/unknown type).

## 3. Access & Placement

- **Route:** `/collections`. Page: `web/app/collections/page.tsx` (+ `layout.tsx` mirroring `web/app/graphic/layout.tsx`).
- **Nav:** add to `web/components/NavLinks.tsx` `links[]`:
  `{ href: '/collections', label: 'Collections', id: 'collections', roles: ['admin', 'uploader'] }`
  and extend the `current` union type with `'collections'`.
- **Roles:** `admin` + `uploader`.

## 4. Live metafield inventory (COLLECTION owner) — drives the editor registry

Fetched live from the store (no hardcoding — runtime fetch is canonical; this table documents what exists today):

| Key | Label | Type | Editor |
|---|---|---|---|
| `custom.return_exchange_policy` | Return & Exchange Policy | `multi_line_text_field` | textarea |
| `custom.offers` | Offers | `multi_line_text_field` | textarea |
| `size_info.size_xs_text` … `size_5xl_text` (×9) | XS–5XL blurbs | `single_line_text_field` | input |
| `custom.offer_image` | offer_image | `file_reference` | image + WebP |
| `custom.desktop_feature_image` | Desktop feature image | `file_reference` | image + WebP |
| `custom.collection_banner` | collection banner desktop | `file_reference` | image + WebP |
| `custom.collection_banner_mobile` | collection banner mobile | `file_reference` | image + WebP |
| `custom.specification_image` | why you will love this (product) | `list.file_reference` | multi-image + WebP |
| `custom.offer` | Offer | `page_reference` | page picker |
| `custom.faq2` | FAQ2 | `metaobject_reference` → def `378306806` | metaobject picker |
| `custom.more_like_this` | More Like This | `metaobject_reference` → def `14569636086` | metaobject picker |
| `custom.pair_it_with` | Pair It With | `metaobject_reference` → def `14572847350` | metaobject picker |
| `custom.build_your_own_bundle_collection` | Build Your Own Bundle Collection | `list.product_reference` | product picker (multi) |

Concrete editor set = **7 editors** + raw fallback. The detail view fetches definitions at runtime and maps `type.name` → editor via a registry, so new definitions appear automatically (unknown types → raw editor).

## 5. UI architecture

Single page, client state machine (`useReducer` or `useState` mode): `list` | `create` | `detail`.

```
CollectionManager (mode state)
├── list:   CollectionSearch (name + type filters)
│           RecentCollections (≤10 days)
│           CollectionResults (cards → open detail)
│           "Create collection" button → create
├── create: CreateCollectionForm
│             ├── title, description (plain textarea), image (WebP upload)
│             └── SmartManualToggle
│                   ├── manual → ProductPicker (search + add)
│                   └── smart  → SmartRuleBuilder (full parity)
│           on success → go to detail(newId)
└── detail: CollectionHeader (title, image, type badge, back)
            MetafieldEditor
              └── FieldEditor per definition (registry-dispatched)
                    TextField | TextArea | ImageField | MultiImageField
                    | PageRefField | MetaobjectRefField | ProductRefField | RawField
            Save button → metafieldsSet
```

Styling: reuse existing CSS variables / card patterns from `GraphicUploader.tsx` and `web/app/globals.css`. Mobile-responsive consistent with current tabs.

## 6. Pickers (reference editors)

- **ProductPicker** — reuse `POST /api/shopify/search-products`; returns product GIDs. Used by `list.product_reference` and manual collection product add.
- **PagePicker** — `GET /api/shopify/collections/pages` → online-store pages (id, title). Used by `page_reference`.
- **MetaobjectPicker** — `GET /api/shopify/collections/metaobjects?definitionId=<gid>`:
  1. Resolve metaobject **type** from the field's `metaobject_definition_id` validation (helper already exists: `ShopifyClient.extractMetaobjectDefinitionId` + `getMetaobjectTypeForDef`).
  2. List existing metaobjects of that type (id + display name) for selection.

## 7. API routes (`web/app/api/shopify/collections/`)

All routes: `runtime = 'nodejs'`, read store/token/version from env, use `ShopifyClient` (extend it with collection helpers for cohesion).

| Route | Method | Purpose |
|---|---|---|
| `route.ts` | GET | List: `?q=<name>&type=<smart\|custom>&recent=1`. Recent = createdAt ≥ now−10d. |
| `create/route.ts` | POST | `collectionCreate` (smart `ruleSet` or manual `products`). **Write** → `logChange`. |
| `[id]/route.ts` | GET | Detail: collection core fields + current metafields + COLLECTION metafield definitions. |
| `metafields/route.ts` | POST | `metafieldsSet` for the collection. **Write** → `logChange`. |
| `upload-file/route.ts` | POST | Staged file upload (WebP bytes) → `fileCreate` → poll READY → return `{ gid, url }`. **Write** → `logChange`. |
| `pages/route.ts` | GET | List online-store pages (PagePicker). |
| `metaobjects/route.ts` | GET | List metaobjects by definition/type (MetaobjectPicker). |

Reused existing: `search-products` (ProductPicker).

### `metafieldsSet` value formats

| Type | `value` sent to metafieldsSet |
|---|---|
| `single_line_text_field` / `multi_line_text_field` | raw string |
| `file_reference` | single MediaImage GID string |
| `list.file_reference` | JSON array string of GIDs |
| `page_reference` | Page GID string |
| `metaobject_reference` | Metaobject GID string |
| `list.product_reference` | JSON array string of Product GIDs |

## 8. Image metafield → WebP → Shopify Files (key architecture)

Product images (Images tab) use REST `products/{id}/images.json`. **Metafield images are different** — `file_reference` stores a **MediaImage GID** from Shopify Files, not a product image. Flow for `upload-file`:

1. **Client**: convert to WebP (shared `convertToWebP`, ≤100KB target), read bytes/base64, send `{ filename, mimeType:'image/webp', data }`.
2. **Server**:
   a. `stagedUploadsCreate` (resource: `FILE`, httpMethod, filename, mimeType) → staged target (url + params).
   b. Upload bytes to the staged target (multipart POST with returned params + file).
   c. `fileCreate` with `originalSource = stagedTarget.resourceUrl`, `contentType: IMAGE`.
   d. Poll the file (`node(id){ ... on MediaImage { id image { url } fileStatus } }`) until `fileStatus = READY` (bounded retries with backoff; return GID immediately + preview url when ready).
3. Returned GID is stored into the metafield value (single) or appended to the JSON array (list).

**Collection's own image** (the right-panel image in Shopify, distinct from metafields) is set on create as a core field: convert to WebP → `POST upload-file` → take the returned CDN `url` → `collectionCreate(input:{ image:{ src: url } })`. Same WebP pipeline as metafield images; differs only in where the result lands (collection image vs. metafield GID).

## 9. Smart rule builder — full Shopify parity

`collectionCreate(input:{ ruleSet:{ appliedDisjunctively:<OR?>, rules:[{ column, relation, condition }] } })`.

- **Match:** `appliedDisjunctively` — `false` = match ALL (AND), `true` = match ANY (OR).
- **Columns** (`CollectionRuleColumn`): `TAG`, `TITLE`, `TYPE`, `VENDOR`, `VARIANT_TITLE`, `VARIANT_PRICE`, `VARIANT_COMPARE_AT_PRICE`, `VARIANT_WEIGHT`, `VARIANT_INVENTORY`, `IS_PRICE_REDUCED`, `PRODUCT_TAXONOMY_NODE_ID`, `PRODUCT_METAFIELD_DEFINITION`, `VARIANT_METAFIELD_DEFINITION`.
- **Relations** (`CollectionRuleRelation`): `EQUALS`, `NOT_EQUALS`, `GREATER_THAN`, `LESS_THAN`, `STARTS_WITH`, `ENDS_WITH`, `CONTAINS`, `NOT_CONTAINS`, `IS_SET`, `IS_NOT_SET`.
- UI offers per-column the relation subset Shopify allows (e.g. price columns → comparison relations; tag/title → text relations; `IS_PRICE_REDUCED` → boolean). The builder mirrors Shopify's "Conditions" panel: rows of column/relation/value, AND/OR selector, add/remove rows.
- Metafield-definition columns (`PRODUCT_METAFIELD_DEFINITION`) take a definition + value; supported but lower priority — basic columns ship first if needed.

## 10. List / search / recent

⚠️ **Shopify exposes no collection creation date** (verified live, API 2025-10): `Collection` has no `createdAt` field, no `CREATED_AT` sort key; REST `created_at` is `null` and `created_at_min` is silently ignored. A literal "created within 10 days" filter is therefore impossible for admin-created collections.

- **Recent → "Newest by ID" (decided):** `collections(first:25, sortKey:ID, reverse:true)`. Shopify IDs increase monotonically with creation, so ID-descending ≈ creation order. Show top ~25. No hard 10-day cutoff, no exact created date (unavailable). Label the section "Newest collections".
- **Name search:** GraphQL `query:"title:*<q>*"` — verified to constrain (nonsense title → 0 rows).
- **Type filter:** GraphQL `query:"collection_type:smart"` / `"collection_type:custom"` — verified to constrain (custom → 45, not capped 50). Combine with name via ` AND ` when both present.
- **Smart vs manual detection:** `node.ruleSet != null` ⇒ smart; `null` ⇒ manual.
- **Product count:** `productsCount { count }` (REST `products_count` is `null` in this version — use GraphQL).
- Each result card: `image.url`, title, type badge, product count, `updatedAt` → opens detail.

## 11. ShopifyClient extensions (`web/lib/shopify-client.ts`)

Add cohesive methods (keep route handlers thin):
- `createCollection(input)` → returns `{ id, handle, userErrors }`.
- `getCollection(id)` → core fields + metafields.
- `listCollections({ q, type, recentDays })`.
- `loadCollectionMetafieldDefinitions()` (mirror of existing product-def loader, `ownerType: COLLECTION`).
- `setCollectionMetafields(id, metafields[])` → `metafieldsSet`.
- `uploadFileWebp({ filename, mimeType, bytes })` → staged upload + fileCreate + poll → GID + url.
- `listPages({ q })`, `listMetaobjectsByType(type, { q })`.

## 12. Shared code

- Extract `convertToWebP` and `fileToBase64` from `web/components/graphic/GraphicUploader.tsx` into `web/lib/image-webp.ts`; refactor `GraphicUploader` to import. New collection image editors import the same module — single source of truth for WebP conversion.

## 13. Logging & confirmation

- **Every Shopify write** (`create`, `metafields`, `upload-file`) calls `logChange(name, role, action, detail)` per the project changelog rule. Action labels: `"Collection Created"`, `"Collection Metafields Updated"`, `"Collection File Uploaded"`.
- In-app writes are user-initiated via explicit Save/Create buttons (satisfies the human-confirmation requirement for Shopify writes). No silent background writes.
- Email notification: **off by default** for collection actions (reduce noise vs. the Images tab); changelog is the audit trail.

## 14. Required API scopes (⚠️ token re-grant)

Currently granted: `read_products`, `write_products`, `read_metaobjects`, `read_publications`, `write_publications`.

**New scopes needed:**
- `write_files` — required for `stagedUploadsCreate` + `fileCreate` (image metafield uploads).
- `read_content` — required to list online-store **pages** for the `page_reference` (Offer) picker.

`write_products` covers `collectionCreate` and collection `metafieldsSet`. The custom-app access token must be re-granted with the two new scopes before image-metafield upload and the page picker work; text/reference/product-picker editing works without them.

## 15. Error handling

- All routes return `{ error }` + appropriate status; surface `userErrors` from mutations to the UI.
- `upload-file` poll has a bounded timeout; on non-READY returns a clear "file still processing" error so the user can retry, no partial metafield write.
- Metafield save is all-or-nothing per `metafieldsSet` call; show per-field `userErrors`.
- Smart-rule create validates at least one rule before submit.

## 16. Testing

- Unit: editor registry type→component mapping; metafield value serialization per type (esp. list JSON arrays); recent-collections 10-day filter; smart-rule input → `ruleSet` shape.
- Mirror existing jest setup (`web/lib/__tests__`, `@/` alias already configured).
- Manual: create smart + manual collection; edit each metafield type; upload single + multi image metafields and confirm `.webp` GIDs land; verify changelog rows.

## 17. Open items resolved

- Metafield types: confirmed live (7 concrete editors + fallback).
- Reference targets: metaobject definition IDs + page/product refs captured.
- `.env` has CRLF line endings (cosmetic; Next.js dotenv tolerates it). Not in scope to fix here.
