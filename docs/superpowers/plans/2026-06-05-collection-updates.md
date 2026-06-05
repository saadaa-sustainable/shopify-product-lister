# Collection Updates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `Collections` tab to the Shopify Product Lister that creates collections (smart/manual, full-parity rules), finds collections by name/type, lists newest collections, and edits all collection metafield types — with client-side WebP conversion for image metafields.

**Architecture:** New `/collections` route with a client `CollectionManager` state machine (`list | create | detail`). Thin Next.js API routes under `app/api/shopify/collections/` delegate to new methods on the existing `ShopifyClient`. Pure, unit-tested libs handle metafield value serialization (`collection-metafields.ts`), smart-rule shaping (`collection-rules.ts`), and shared WebP conversion (`image-webp.ts`, extracted from the Images tab). Image metafields use the Shopify **Files API** (staged upload → MediaImage GID), distinct from product images.

**Tech Stack:** Next.js (App Router, custom build — see `web/AGENTS.md`), React (client components), TypeScript, Shopify Admin GraphQL + REST, Jest + ts-jest, Google Sheets changelog.

**Verified API facts (live, store `saadaa-design`, version `2025-10`):**
- Collection metafield types in use: `single_line_text_field`, `multi_line_text_field`, `file_reference`, `list.file_reference`, `page_reference`, `metaobject_reference`, `list.product_reference`.
- `Collection` has **no `createdAt`** and no `CREATED_AT` sort key → "recent" = newest by ID (`sortKey:ID, reverse:true`).
- GraphQL search filters `title:*q*` and `collection_type:smart|custom` **do** constrain; `created_at:` does **not** (silently ignored).
- `productsCount { count }` works; REST `products_count` is null in this version.
- `pages` root query and `metaobjects(type:...)` work. Metaobject type resolved from def's `metaobject_definition_id` validation.

**New scopes required on the custom-app token (re-grant before those features work):**
- `write_files` — staged upload + `fileCreate` (image metafields + collection image).
- `read_content` — list pages for the `page_reference` picker.
- (`write_products` already granted covers `collectionCreate` + collection `metafieldsSet`.)

---

## File Structure

**Create:**
- `web/lib/image-webp.ts` — shared WebP conversion (`convertToWebP`, `fileToBase64`).
- `web/lib/collection-metafields.ts` — metafield types, editor registry, value (de)serialization.
- `web/lib/collection-rules.ts` — smart-rule columns/relations, `buildRuleSet`, validation.
- `web/lib/__tests__/collection-metafields.test.ts`, `web/lib/__tests__/collection-rules.test.ts`.
- `web/app/collections/layout.tsx`, `web/app/collections/page.tsx`.
- `web/app/api/shopify/collections/route.ts` (list), `create/route.ts`, `[id]/route.ts`, `metafields/route.ts`, `upload-file/route.ts`, `pages/route.ts`, `metaobjects/route.ts`.
- `web/components/collections/CollectionManager.tsx` (state machine + shared API helpers).
- `web/components/collections/CollectionList.tsx`, `CreateCollectionForm.tsx`, `SmartRuleBuilder.tsx`, `ProductPicker.tsx`, `CollectionDetail.tsx`, `MetafieldEditor.tsx`, `ImageMetafield.tsx`, `RefPicker.tsx`.

**Modify:**
- `web/package.json` — add `"test": "jest"` script.
- `web/components/graphic/GraphicUploader.tsx` — import WebP helpers from `lib/image-webp.ts`; delete local copies.
- `web/lib/shopify-client.ts` — add collection methods + types.
- `web/components/NavLinks.tsx` — add Collections link + extend `current` union.
- `web/components/AppHeader.tsx` — extend `current` prop union with `'collections'`.

---

## Task 1: Test script + shared WebP module

**Files:**
- Modify: `web/package.json`
- Create: `web/lib/image-webp.ts`
- Modify: `web/components/graphic/GraphicUploader.tsx`

- [ ] **Step 1: Add the test script**

In `web/package.json`, add a `test` entry to `scripts` (keep existing entries):

```json
"scripts": {
  "dev": "next dev",
  "build": "next build",
  "start": "next start",
  "test": "jest"
}
```

- [ ] **Step 2: Create the shared WebP module**

Create `web/lib/image-webp.ts` with the exact logic currently in `GraphicUploader.tsx` (verbatim move — do not change behavior):

```ts
// Client-side image helpers. Browser-only (uses canvas / createImageBitmap).

export async function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export async function convertToWebP(
  file: File,
  maxBytes = 100 * 1024,
): Promise<{ blob: Blob; filename: string }> {
  const webpName = file.name.replace(/\.[^.]+$/, '.webp')
  const toBlob = (canvas: HTMLCanvasElement, q: number) =>
    new Promise<Blob>(res => canvas.toBlob(b => res(b!), 'image/webp', q))

  function drawToCanvas(bitmap: ImageBitmap, maxDim: number): HTMLCanvasElement {
    let { width, height } = bitmap
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height)
      width = Math.round(width * ratio)
      height = Math.round(height * ratio)
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
    return canvas
  }

  const bitmap = await createImageBitmap(file)
  const canvases: [HTMLCanvasElement, number][] = [
    [drawToCanvas(bitmap, 2000), 0.5],
    [drawToCanvas(bitmap, 1200), 0.4],
    [drawToCanvas(bitmap, 800), 0.3],
  ]
  bitmap.close()

  for (const [canvas, minQ] of canvases) {
    for (let q = 0.85; q >= minQ; q = Math.round((q - 0.05) * 100) / 100) {
      const blob = await toBlob(canvas, q)
      if (blob.size <= maxBytes) return { blob, filename: webpName }
    }
  }

  const blob = await toBlob(canvases[2][0], 0.3)
  return { blob, filename: webpName }
}
```

- [ ] **Step 3: Refactor GraphicUploader to use the shared module**

In `web/components/graphic/GraphicUploader.tsx`:
1. Add at the top with the other imports:
   ```ts
   import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
   ```
2. Delete the local `async function fileToBase64(...)` (currently ~lines 971–978) and `async function convertToWebP(...)` (currently ~lines 980–1018) definitions at the bottom of the file. The in-component call sites (`convertToWebP(file)`, `fileToBase64(blob)`) stay unchanged.

- [ ] **Step 4: Typecheck/build**

Run: `cd web && npx tsc --noEmit`
Expected: no errors (the functions now resolve to the imported module).

- [ ] **Step 5: Commit**

```bash
git add web/package.json web/lib/image-webp.ts web/components/graphic/GraphicUploader.tsx
git commit -m "refactor: extract WebP conversion into shared lib/image-webp"
```

---

## Task 2: Pure lib — collection metafields (TDD)

**Files:**
- Create: `web/lib/collection-metafields.ts`
- Test: `web/lib/__tests__/collection-metafields.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/lib/__tests__/collection-metafields.test.ts`:

```ts
import {
  editorForType,
  isImageEditor,
  serializeMetafieldValue,
  parseMetafieldValue,
} from '../collection-metafields'

describe('editorForType', () => {
  it('maps text types', () => {
    expect(editorForType('single_line_text_field')).toBe('text')
    expect(editorForType('multi_line_text_field')).toBe('textarea')
  })
  it('maps image types', () => {
    expect(editorForType('file_reference')).toBe('image')
    expect(editorForType('list.file_reference')).toBe('multi_image')
  })
  it('maps reference types', () => {
    expect(editorForType('page_reference')).toBe('page_ref')
    expect(editorForType('metaobject_reference')).toBe('metaobject_ref')
    expect(editorForType('list.metaobject_reference')).toBe('metaobject_ref_list')
    expect(editorForType('product_reference')).toBe('product_ref')
    expect(editorForType('list.product_reference')).toBe('product_ref_list')
  })
  it('falls back to raw for unknown', () => {
    expect(editorForType('color')).toBe('raw')
  })
})

describe('isImageEditor', () => {
  it('true only for image editors', () => {
    expect(isImageEditor('image')).toBe(true)
    expect(isImageEditor('multi_image')).toBe(true)
    expect(isImageEditor('text')).toBe(false)
  })
})

describe('serializeMetafieldValue', () => {
  it('passes through scalar text and single refs', () => {
    expect(serializeMetafieldValue('single_line_text_field', 'hi')).toBe('hi')
    expect(serializeMetafieldValue('file_reference', 'gid://shopify/MediaImage/1')).toBe('gid://shopify/MediaImage/1')
    expect(serializeMetafieldValue('metaobject_reference', 'gid://shopify/Metaobject/9')).toBe('gid://shopify/Metaobject/9')
  })
  it('JSON-encodes list types from string arrays', () => {
    expect(serializeMetafieldValue('list.file_reference', ['gid://a', 'gid://b'])).toBe('["gid://a","gid://b"]')
    expect(serializeMetafieldValue('list.product_reference', ['gid://p'])).toBe('["gid://p"]')
  })
  it('handles already-stringified lists', () => {
    expect(serializeMetafieldValue('list.file_reference', '["gid://a"]')).toBe('["gid://a"]')
  })
})

describe('parseMetafieldValue', () => {
  it('returns string for scalar types', () => {
    expect(parseMetafieldValue('single_line_text_field', 'hello')).toBe('hello')
    expect(parseMetafieldValue('file_reference', 'gid://x')).toBe('gid://x')
  })
  it('returns array for list types', () => {
    expect(parseMetafieldValue('list.file_reference', '["gid://a","gid://b"]')).toEqual(['gid://a', 'gid://b'])
  })
  it('returns empty array for null list value', () => {
    expect(parseMetafieldValue('list.product_reference', null)).toEqual([])
  })
  it('returns empty string for null scalar value', () => {
    expect(parseMetafieldValue('single_line_text_field', null)).toBe('')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx jest collection-metafields -t editorForType`
Expected: FAIL — "Cannot find module '../collection-metafields'".

- [ ] **Step 3: Write the implementation**

Create `web/lib/collection-metafields.ts`:

```ts
export type EditorKind =
  | 'text'
  | 'textarea'
  | 'image'
  | 'multi_image'
  | 'page_ref'
  | 'metaobject_ref'
  | 'metaobject_ref_list'
  | 'product_ref'
  | 'product_ref_list'
  | 'raw'

export interface CollectionMetafieldDef {
  id: string
  name: string
  namespace: string
  key: string
  type: string // GraphQL type.name, e.g. "single_line_text_field"
  description?: string
  metaobjectDefinitionId?: string | null
}

const EDITOR_MAP: Record<string, EditorKind> = {
  single_line_text_field: 'text',
  multi_line_text_field: 'textarea',
  file_reference: 'image',
  'list.file_reference': 'multi_image',
  page_reference: 'page_ref',
  metaobject_reference: 'metaobject_ref',
  'list.metaobject_reference': 'metaobject_ref_list',
  product_reference: 'product_ref',
  'list.product_reference': 'product_ref_list',
}

const LIST_EDITORS: EditorKind[] = [
  'multi_image',
  'metaobject_ref_list',
  'product_ref_list',
]

export function editorForType(type: string): EditorKind {
  return EDITOR_MAP[type] ?? 'raw'
}

export function isImageEditor(kind: EditorKind): boolean {
  return kind === 'image' || kind === 'multi_image'
}

export function isListEditor(kind: EditorKind): boolean {
  return LIST_EDITORS.includes(kind)
}

function isListType(type: string): boolean {
  return type.startsWith('list.')
}

// value -> string for metafieldsSet
export function serializeMetafieldValue(type: string, value: unknown): string {
  if (isListType(type)) {
    if (typeof value === 'string') return value // already JSON
    return JSON.stringify(Array.isArray(value) ? value : [])
  }
  return value == null ? '' : String(value)
}

// stored raw string -> editor-friendly value
export function parseMetafieldValue(type: string, raw: string | null): unknown {
  if (isListType(type)) {
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return raw ?? ''
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd web && npx jest collection-metafields`
Expected: PASS (all describe blocks green).

- [ ] **Step 5: Commit**

```bash
git add web/lib/collection-metafields.ts web/lib/__tests__/collection-metafields.test.ts
git commit -m "feat: collection metafield editor registry + value serialization"
```

---

## Task 3: Pure lib — smart collection rules (TDD)

**Files:**
- Create: `web/lib/collection-rules.ts`
- Test: `web/lib/__tests__/collection-rules.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/lib/__tests__/collection-rules.test.ts`:

```ts
import {
  RULE_COLUMNS,
  RELATIONS_FOR_COLUMN,
  relationNeedsValue,
  buildRuleSet,
  validateRules,
  type RuleInput,
} from '../collection-rules'

describe('rule metadata', () => {
  it('every column has at least one relation', () => {
    for (const col of RULE_COLUMNS) {
      expect(RELATIONS_FOR_COLUMN[col.value].length).toBeGreaterThan(0)
    }
  })
  it('text columns offer CONTAINS, numeric columns offer GREATER_THAN', () => {
    expect(RELATIONS_FOR_COLUMN.TAG).toContain('CONTAINS')
    expect(RELATIONS_FOR_COLUMN.VARIANT_PRICE).toContain('GREATER_THAN')
  })
})

describe('relationNeedsValue', () => {
  it('false for IS_SET / IS_NOT_SET, true otherwise', () => {
    expect(relationNeedsValue('IS_SET')).toBe(false)
    expect(relationNeedsValue('IS_NOT_SET')).toBe(false)
    expect(relationNeedsValue('EQUALS')).toBe(true)
  })
})

describe('buildRuleSet', () => {
  it('maps matchAny to appliedDisjunctively and keeps rules', () => {
    const rules: RuleInput[] = [{ column: 'TAG', relation: 'EQUALS', condition: 'SDCS' }]
    expect(buildRuleSet(true, rules)).toEqual({ appliedDisjunctively: true, rules })
    expect(buildRuleSet(false, rules).appliedDisjunctively).toBe(false)
  })
})

describe('validateRules', () => {
  it('rejects empty rule list', () => {
    expect(validateRules([])).toMatch(/at least one/i)
  })
  it('rejects a value-requiring rule with empty condition', () => {
    expect(validateRules([{ column: 'TAG', relation: 'EQUALS', condition: '' }])).toMatch(/value/i)
  })
  it('accepts IS_SET with empty condition', () => {
    expect(validateRules([{ column: 'TAG', relation: 'IS_SET', condition: '' }])).toBeNull()
  })
  it('accepts a valid rule', () => {
    expect(validateRules([{ column: 'TAG', relation: 'EQUALS', condition: 'SDCS' }])).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx jest collection-rules`
Expected: FAIL — "Cannot find module '../collection-rules'".

- [ ] **Step 3: Write the implementation**

Create `web/lib/collection-rules.ts`:

```ts
export type RuleColumn =
  | 'TAG' | 'TITLE' | 'TYPE' | 'VENDOR'
  | 'VARIANT_TITLE' | 'VARIANT_PRICE' | 'VARIANT_COMPARE_AT_PRICE'
  | 'VARIANT_WEIGHT' | 'VARIANT_INVENTORY'
  | 'IS_PRICE_REDUCED' | 'PRODUCT_TAXONOMY_NODE_ID'
  | 'PRODUCT_METAFIELD_DEFINITION' | 'VARIANT_METAFIELD_DEFINITION'

export type RuleRelation =
  | 'EQUALS' | 'NOT_EQUALS' | 'GREATER_THAN' | 'LESS_THAN'
  | 'STARTS_WITH' | 'ENDS_WITH' | 'CONTAINS' | 'NOT_CONTAINS'
  | 'IS_SET' | 'IS_NOT_SET'

export interface RuleInput {
  column: RuleColumn
  relation: RuleRelation
  condition: string
}

export const RULE_COLUMNS: { value: RuleColumn; label: string }[] = [
  { value: 'TAG', label: 'Product tag' },
  { value: 'TITLE', label: 'Product title' },
  { value: 'TYPE', label: 'Product type' },
  { value: 'VENDOR', label: 'Product vendor' },
  { value: 'VARIANT_TITLE', label: 'Variant title' },
  { value: 'VARIANT_PRICE', label: 'Variant price' },
  { value: 'VARIANT_COMPARE_AT_PRICE', label: 'Compare-at price' },
  { value: 'VARIANT_WEIGHT', label: 'Variant weight' },
  { value: 'VARIANT_INVENTORY', label: 'Variant inventory' },
  { value: 'IS_PRICE_REDUCED', label: 'Product price reduced' },
  { value: 'PRODUCT_TAXONOMY_NODE_ID', label: 'Product category' },
  { value: 'PRODUCT_METAFIELD_DEFINITION', label: 'Product metafield' },
  { value: 'VARIANT_METAFIELD_DEFINITION', label: 'Variant metafield' },
]

export const RELATION_LABELS: Record<RuleRelation, string> = {
  EQUALS: 'is equal to',
  NOT_EQUALS: 'is not equal to',
  GREATER_THAN: 'is greater than',
  LESS_THAN: 'is less than',
  STARTS_WITH: 'starts with',
  ENDS_WITH: 'ends with',
  CONTAINS: 'contains',
  NOT_CONTAINS: 'does not contain',
  IS_SET: 'is set',
  IS_NOT_SET: 'is not set',
}

const TEXT_RELATIONS: RuleRelation[] = [
  'EQUALS', 'NOT_EQUALS', 'STARTS_WITH', 'ENDS_WITH', 'CONTAINS', 'NOT_CONTAINS',
]
const NUM_RELATIONS: RuleRelation[] = ['EQUALS', 'NOT_EQUALS', 'GREATER_THAN', 'LESS_THAN']
const SET_RELATIONS: RuleRelation[] = ['EQUALS', 'NOT_EQUALS', 'IS_SET', 'IS_NOT_SET']

export const RELATIONS_FOR_COLUMN: Record<RuleColumn, RuleRelation[]> = {
  TAG: TEXT_RELATIONS,
  TITLE: TEXT_RELATIONS,
  TYPE: TEXT_RELATIONS,
  VENDOR: TEXT_RELATIONS,
  VARIANT_TITLE: TEXT_RELATIONS,
  VARIANT_PRICE: NUM_RELATIONS,
  VARIANT_COMPARE_AT_PRICE: NUM_RELATIONS,
  VARIANT_WEIGHT: NUM_RELATIONS,
  VARIANT_INVENTORY: NUM_RELATIONS,
  IS_PRICE_REDUCED: ['EQUALS', 'NOT_EQUALS'],
  PRODUCT_TAXONOMY_NODE_ID: ['EQUALS', 'NOT_EQUALS'],
  PRODUCT_METAFIELD_DEFINITION: SET_RELATIONS,
  VARIANT_METAFIELD_DEFINITION: SET_RELATIONS,
}

export function relationNeedsValue(rel: RuleRelation): boolean {
  return rel !== 'IS_SET' && rel !== 'IS_NOT_SET'
}

export function buildRuleSet(matchAny: boolean, rules: RuleInput[]) {
  return { appliedDisjunctively: matchAny, rules }
}

export function validateRules(rules: RuleInput[]): string | null {
  if (!rules.length) return 'Add at least one condition.'
  for (const r of rules) {
    if (relationNeedsValue(r.relation) && !r.condition.trim()) {
      return 'Every condition needs a value.'
    }
  }
  return null
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd web && npx jest collection-rules`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/collection-rules.ts web/lib/__tests__/collection-rules.test.ts
git commit -m "feat: smart collection rule columns/relations + validation"
```

---

## Task 4: ShopifyClient collection methods

**Files:**
- Modify: `web/lib/shopify-client.ts`

- [ ] **Step 1: Add imports + types at the top of `shopify-client.ts`**

After the existing `import` lines / before `export interface MetafieldDef` (top of file), add:

```ts
import type { CollectionMetafieldDef } from '@/lib/collection-metafields'
import type { RuleInput } from '@/lib/collection-rules'

export interface CollectionSummary {
  id: string
  title: string
  handle: string
  image: string | null
  productsCount: number
  updatedAt: string
  isSmart: boolean
}

export interface CollectionRuleSet {
  appliedDisjunctively: boolean
  rules: { column: string; relation: string; condition: string }[]
}

export interface CollectionMetafieldValue {
  namespace: string
  key: string
  type: string
  value: string
}

export interface CollectionDetail extends CollectionSummary {
  descriptionHtml: string
  ruleSet: CollectionRuleSet | null
  metafields: CollectionMetafieldValue[]
}
```

- [ ] **Step 2: Add the collection methods inside the `ShopifyClient` class**

Insert before the final closing brace of the `ShopifyClient` class (after `findProductsByTitle`):

```ts
  // ── Collections ─────────────────────────────────────────────────────────

  async listCollections(opts: { q?: string; type?: 'smart' | 'custom'; first?: number }): Promise<CollectionSummary[]> {
    const parts: string[] = []
    if (opts.q?.trim()) parts.push(`title:*${opts.q.trim()}*`)
    if (opts.type) parts.push(`collection_type:${opts.type}`)
    const query = parts.join(' AND ') || null

    type Node = { id: string; title: string; handle: string; updatedAt: string; image: { url: string } | null; productsCount: { count: number } | null; ruleSet: { appliedDisjunctively: boolean } | null }
    const data = await this.graphql<{ collections: { edges: { node: Node }[] } }>(
      `query Cols($q: String, $first: Int!) {
        collections(first: $first, sortKey: ID, reverse: true, query: $q) {
          edges { node { id title handle updatedAt image { url } productsCount { count } ruleSet { appliedDisjunctively } } }
        }
      }`,
      { q: query, first: opts.first ?? 25 },
    )
    return data.collections.edges.map(({ node }) => ({
      id: node.id,
      title: node.title,
      handle: node.handle,
      image: node.image?.url ?? null,
      productsCount: node.productsCount?.count ?? 0,
      updatedAt: node.updatedAt,
      isSmart: node.ruleSet != null,
    }))
  }

  async getCollection(id: string): Promise<CollectionDetail | null> {
    type Raw = {
      id: string; title: string; handle: string; descriptionHtml: string | null; updatedAt: string
      image: { url: string } | null; productsCount: { count: number } | null
      ruleSet: CollectionRuleSet | null
      metafields: { edges: { node: CollectionMetafieldValue }[] }
    }
    const data = await this.graphql<{ collection: Raw | null }>(
      `query Col($id: ID!) {
        collection(id: $id) {
          id title handle descriptionHtml updatedAt
          image { url }
          productsCount { count }
          ruleSet { appliedDisjunctively rules { column relation condition } }
          metafields(first: 100) { edges { node { namespace key type value } } }
        }
      }`,
      { id },
    )
    const c = data.collection
    if (!c) return null
    return {
      id: c.id,
      title: c.title,
      handle: c.handle,
      descriptionHtml: c.descriptionHtml ?? '',
      updatedAt: c.updatedAt,
      image: c.image?.url ?? null,
      productsCount: c.productsCount?.count ?? 0,
      isSmart: c.ruleSet != null,
      ruleSet: c.ruleSet,
      metafields: c.metafields.edges.map(e => e.node),
    }
  }

  async loadCollectionMetafieldDefinitions(): Promise<CollectionMetafieldDef[]> {
    const out: CollectionMetafieldDef[] = []
    let cursor: string | null = null
    const query = `
      query Defs($cursor: String) {
        metafieldDefinitions(first: 100, ownerType: COLLECTION, after: $cursor) {
          edges { node { id name namespace key type { name } description validations { name value } } }
          pageInfo { hasNextPage endCursor }
        }
      }`
    while (true) {
      type RawDef = { id: string; name: string; namespace: string; key: string; type: { name: string }; description: string | null; validations: { name: string; value: string }[] }
      type Page = { metafieldDefinitions: { edges: { node: RawDef }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } }
      const data: Page = await this.graphql<Page>(query, { cursor })
      for (const { node } of data.metafieldDefinitions.edges) {
        const moDef = (node.validations ?? []).find(v => v.name === 'metaobject_definition_id')?.value ?? null
        out.push({
          id: node.id, name: node.name, namespace: node.namespace, key: node.key,
          type: node.type.name, description: node.description ?? undefined, metaobjectDefinitionId: moDef,
        })
      }
      if (!data.metafieldDefinitions.pageInfo.hasNextPage) break
      cursor = data.metafieldDefinitions.pageInfo.endCursor
    }
    return out
  }

  async createCollection(input: {
    title: string
    descriptionHtml?: string
    imageSrc?: string | null
    ruleSet?: { appliedDisjunctively: boolean; rules: RuleInput[] } | null
  }): Promise<{ id: string; handle: string; userErrors: string[] }> {
    const collectionInput: Record<string, unknown> = { title: input.title }
    if (input.descriptionHtml) collectionInput.descriptionHtml = input.descriptionHtml
    if (input.imageSrc) collectionInput.image = { src: input.imageSrc }
    if (input.ruleSet) collectionInput.ruleSet = input.ruleSet

    const data = await this.graphql<{ collectionCreate: { collection: { id: string; handle: string } | null; userErrors: { field: string; message: string }[] } }>(
      `mutation Create($input: CollectionInput!) {
        collectionCreate(input: $input) { collection { id handle } userErrors { field message } }
      }`,
      { input: collectionInput },
    )
    const r = data.collectionCreate
    return { id: r.collection?.id ?? '', handle: r.collection?.handle ?? '', userErrors: r.userErrors.map(u => `${u.field}: ${u.message}`) }
  }

  async addProductsToCollection(collectionId: string, productIds: string[]): Promise<string[]> {
    if (!productIds.length) return []
    const data = await this.graphql<{ collectionAddProducts: { userErrors: { field: string; message: string }[] } }>(
      `mutation Add($id: ID!, $productIds: [ID!]!) {
        collectionAddProducts(id: $id, productIds: $productIds) { userErrors { field message } }
      }`,
      { id: collectionId, productIds },
    )
    return data.collectionAddProducts.userErrors.map(u => u.message)
  }

  async setCollectionMetafields(ownerId: string, metafields: CollectionMetafieldValue[]): Promise<string[]> {
    if (!metafields.length) return []
    const data = await this.graphql<{ metafieldsSet: { userErrors: { field: string; message: string }[] } }>(
      `mutation Set($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) { userErrors { field message } }
      }`,
      { metafields: metafields.map(m => ({ ownerId, namespace: m.namespace, key: m.key, type: m.type, value: m.value })) },
    )
    return data.metafieldsSet.userErrors.map(u => `${u.field}: ${u.message}`)
  }

  async uploadFileWebp(opts: { filename: string; mimeType: string; bytes: Buffer }): Promise<{ gid: string; url: string }> {
    const staged = await this.graphql<{ stagedUploadsCreate: { stagedTargets: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }[]; userErrors: { message: string }[] } }>(
      `mutation Staged($input: [StagedUploadInput!]!) {
        stagedUploadsCreate(input: $input) {
          stagedTargets { url resourceUrl parameters { name value } }
          userErrors { message }
        }
      }`,
      { input: [{ resource: 'FILE', filename: opts.filename, mimeType: opts.mimeType, httpMethod: 'POST' }] },
    )
    const target = staged.stagedUploadsCreate.stagedTargets[0]
    if (!target) throw new Error('Staged upload target missing: ' + JSON.stringify(staged.stagedUploadsCreate.userErrors))

    const form = new FormData()
    for (const p of target.parameters) form.append(p.name, p.value)
    form.append('file', new Blob([opts.bytes], { type: opts.mimeType }), opts.filename)
    const up = await fetch(target.url, { method: 'POST', body: form })
    if (!up.ok && up.status !== 201) throw new Error(`Staged upload failed: HTTP ${up.status}: ${await up.text()}`)

    const created = await this.graphql<{ fileCreate: { files: { id: string }[]; userErrors: { message: string }[] } }>(
      `mutation FileCreate($files: [FileCreateInput!]!) {
        fileCreate(files: $files) { files { id } userErrors { message } }
      }`,
      { files: [{ originalSource: target.resourceUrl, contentType: 'IMAGE' }] },
    )
    const fileId = created.fileCreate.files[0]?.id
    if (!fileId) throw new Error('fileCreate failed: ' + JSON.stringify(created.fileCreate.userErrors))

    for (let i = 0; i < 15; i++) {
      const node = await this.graphql<{ node: { fileStatus: string; image: { url: string } | null } | null }>(
        `query Node($id: ID!) { node(id: $id) { ... on MediaImage { fileStatus image { url } } } }`,
        { id: fileId },
      )
      const status = node.node?.fileStatus
      if (status === 'READY') return { gid: fileId, url: node.node?.image?.url ?? '' }
      if (status === 'FAILED') throw new Error('File processing failed on Shopify')
      await new Promise(r => setTimeout(r, 1000))
    }
    return { gid: fileId, url: '' } // metafield only needs the GID
  }

  async listPages(q?: string): Promise<{ id: string; title: string }[]> {
    const query = q?.trim() ? `title:*${q.trim()}*` : null
    const data = await this.graphql<{ pages: { edges: { node: { id: string; title: string } }[] } }>(
      `query Pages($q: String) { pages(first: 50, query: $q) { edges { node { id title } } } }`,
      { q: query },
    )
    return data.pages.edges.map(e => e.node)
  }

  async listMetaobjectsByDefinition(definitionGid: string, q?: string): Promise<{ id: string; displayName: string }[]> {
    const type = await this.getMetaobjectTypeForDef(definitionGid)
    if (!type) return []
    const data = await this.graphql<{ metaobjects: { edges: { node: { id: string; displayName: string } }[] } }>(
      `query MOs($type: String!) { metaobjects(type: $type, first: 100) { edges { node { id displayName } } } }`,
      { type },
    )
    let list = data.metaobjects.edges.map(e => e.node)
    if (q?.trim()) {
      const s = q.trim().toLowerCase()
      list = list.filter(m => m.displayName.toLowerCase().includes(s))
    }
    return list
  }
```

- [ ] **Step 3: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: no errors. (`FormData`, `Blob`, `fetch`, `Buffer` are Node 18+ globals; the route runtime is `nodejs`.)

- [ ] **Step 4: Commit**

```bash
git add web/lib/shopify-client.ts
git commit -m "feat: ShopifyClient collection methods (list/get/create/metafields/file upload/pickers)"
```

---

## Task 5: API route — list collections

**Files:**
- Create: `web/app/api/shopify/collections/route.ts`

- [ ] **Step 1: Write the route**

Create `web/app/api/shopify/collections/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams
    const q = sp.get('q') ?? undefined
    const typeParam = sp.get('type')
    const type = typeParam === 'smart' || typeParam === 'custom' ? typeParam : undefined

    const client = clientFromEnv()
    const collections = await client.listCollections({ q, type, first: 25 })
    return NextResponse.json({ collections })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'List failed' }, { status: 500 })
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/shopify/collections/route.ts
git commit -m "feat: collections list/search API route"
```

---

## Task 6: API route — create collection

**Files:**
- Create: `web/app/api/shopify/collections/create/route.ts`

- [ ] **Step 1: Write the route** (mirrors the logChange + getSessionUser pattern from `upload-image/route.ts`)

Create `web/app/api/shopify/collections/create/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { buildRuleSet, validateRules, type RuleInput } from '@/lib/collection-rules'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  title: string
  descriptionHtml?: string
  imageSrc?: string | null
  mode: 'smart' | 'manual'
  matchAny?: boolean
  rules?: RuleInput[]
  productIds?: string[]
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    if (!body.title?.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 })
    }

    let ruleSet: { appliedDisjunctively: boolean; rules: RuleInput[] } | null = null
    if (body.mode === 'smart') {
      const err = validateRules(body.rules ?? [])
      if (err) return NextResponse.json({ error: err }, { status: 400 })
      ruleSet = buildRuleSet(body.matchAny ?? false, body.rules ?? [])
    }

    const client = clientFromEnv()
    const created = await client.createCollection({
      title: body.title.trim(),
      descriptionHtml: body.descriptionHtml,
      imageSrc: body.imageSrc,
      ruleSet,
    })
    if (created.userErrors.length || !created.id) {
      return NextResponse.json({ error: created.userErrors.join('; ') || 'Create failed' }, { status: 400 })
    }

    let productErrors: string[] = []
    if (body.mode === 'manual' && body.productIds?.length) {
      productErrors = await client.addProductsToCollection(created.id, body.productIds)
    }

    const caller = await getSessionUser()
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection Created',
      `"${body.title.trim()}" (${body.mode}) — ${created.handle}`,
    )

    return NextResponse.json({ id: created.id, handle: created.handle, productErrors })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Create failed' }, { status: 500 })
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/shopify/collections/create/route.ts
git commit -m "feat: create collection API route (smart/manual) with changelog"
```

---

## Task 7: API route — collection detail

**Files:**
- Create: `web/app/api/shopify/collections/[id]/route.ts`

- [ ] **Step 1: Write the route**

The route accepts a numeric id or full GID in the path and normalizes to a GID. Create `web/app/api/shopify/collections/[id]/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

function toGid(idParam: string): string {
  const id = decodeURIComponent(idParam)
  return id.startsWith('gid://') ? id : `gid://shopify/Collection/${id}`
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const gid = toGid(id)
    const client = clientFromEnv()
    const [collection, definitions] = await Promise.all([
      client.getCollection(gid),
      client.loadCollectionMetafieldDefinitions(),
    ])
    if (!collection) {
      return NextResponse.json({ error: 'Collection not found' }, { status: 404 })
    }
    return NextResponse.json({ collection, definitions })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}
```

> Note: App Router in this codebase awaits `params` (async). If `npx tsc --noEmit` reports `params` is not a Promise, change the signature to `{ params }: { params: { id: string } }` and drop the `await`. Verify against an existing dynamic route if one exists, else trust the build output.

- [ ] **Step 2: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: no errors (adjust `params` per the note if needed).

- [ ] **Step 3: Commit**

```bash
git add "web/app/api/shopify/collections/[id]/route.ts"
git commit -m "feat: collection detail API route (fields + metafields + definitions)"
```

---

## Task 8: API route — set metafields

**Files:**
- Create: `web/app/api/shopify/collections/metafields/route.ts`

- [ ] **Step 1: Write the route**

Create `web/app/api/shopify/collections/metafields/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type CollectionMetafieldValue } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  collectionId: string
  collectionTitle?: string
  metafields: CollectionMetafieldValue[]
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId || !Array.isArray(body.metafields)) {
      return NextResponse.json({ error: 'collectionId and metafields are required' }, { status: 400 })
    }

    const client = clientFromEnv()
    const errors = await client.setCollectionMetafields(body.collectionId, body.metafields)
    if (errors.length) {
      return NextResponse.json({ error: errors.join('; ') }, { status: 400 })
    }

    const caller = await getSessionUser()
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection Metafields Updated',
      `"${body.collectionTitle ?? body.collectionId}" — ${body.metafields.length} field(s): ${body.metafields.map(m => `${m.namespace}.${m.key}`).join(', ')}`,
    )

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Save failed' }, { status: 500 })
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/shopify/collections/metafields/route.ts
git commit -m "feat: set collection metafields API route with changelog"
```

---

## Task 9: API route — upload file (WebP → Shopify Files)

**Files:**
- Create: `web/app/api/shopify/collections/upload-file/route.ts`

- [ ] **Step 1: Write the route**

Create `web/app/api/shopify/collections/upload-file/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

interface Body {
  filename: string
  mimeType?: string
  data: string // base64 (no data: prefix)
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    if (!body.data || !body.filename) {
      return NextResponse.json({ error: 'filename and data are required' }, { status: 400 })
    }
    const bytes = Buffer.from(body.data, 'base64')

    const client = clientFromEnv()
    const { gid, url } = await client.uploadFileWebp({
      filename: body.filename,
      mimeType: body.mimeType ?? 'image/webp',
      bytes,
    })

    const caller = await getSessionUser()
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Collection File Uploaded',
      `"${body.filename}" → ${gid}`,
    )

    return NextResponse.json({ gid, url })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Upload failed' }, { status: 500 })
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/shopify/collections/upload-file/route.ts
git commit -m "feat: collection file upload API route (staged WebP → MediaImage GID)"
```

---

## Task 10: API route — pages picker source

**Files:**
- Create: `web/app/api/shopify/collections/pages/route.ts`

- [ ] **Step 1: Write the route**

Create `web/app/api/shopify/collections/pages/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get('q') ?? undefined
    const client = clientFromEnv()
    const pages = await client.listPages(q)
    return NextResponse.json({ pages })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Pages load failed' }, { status: 500 })
  }
}
```

- [ ] **Step 2: Typecheck + commit**

Run: `cd web && npx tsc --noEmit` (expect no errors)

```bash
git add web/app/api/shopify/collections/pages/route.ts
git commit -m "feat: pages list API route for page_reference picker"
```

---

## Task 11: API route — metaobjects picker source

**Files:**
- Create: `web/app/api/shopify/collections/metaobjects/route.ts`

- [ ] **Step 1: Write the route**

Create `web/app/api/shopify/collections/metaobjects/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams
    const definitionId = sp.get('definitionId')
    const q = sp.get('q') ?? undefined
    if (!definitionId) {
      return NextResponse.json({ error: 'definitionId is required' }, { status: 400 })
    }
    const client = clientFromEnv()
    const metaobjects = await client.listMetaobjectsByDefinition(definitionId, q)
    return NextResponse.json({ metaobjects })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Metaobjects load failed' }, { status: 500 })
  }
}
```

- [ ] **Step 2: Typecheck + commit**

Run: `cd web && npx tsc --noEmit` (expect no errors)

```bash
git add web/app/api/shopify/collections/metaobjects/route.ts
git commit -m "feat: metaobjects list API route for metaobject_reference picker"
```

---

## Task 12: Nav + route scaffold + CollectionManager shell

**Files:**
- Modify: `web/components/NavLinks.tsx`
- Modify: `web/components/AppHeader.tsx`
- Create: `web/app/collections/layout.tsx`
- Create: `web/app/collections/page.tsx`
- Create: `web/components/collections/CollectionManager.tsx`

- [ ] **Step 1: Extend the nav `current` unions**

In `web/components/NavLinks.tsx`:
1. Change the `current` field of `interface Props` to:
   ```ts
   current: 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger' | 'collections'
   ```
2. Add to the `links` array (after the `duplicate` entry):
   ```ts
   { href: '/collections', label: 'Collections', id: 'collections', roles: ['admin', 'uploader'] },
   ```

In `web/components/AppHeader.tsx`, change the `current` field of `interface Props` to include `| 'collections'`:
```ts
current: 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger' | 'collections'
```

- [ ] **Step 2: Create the layout** (mirror `web/app/duplicate/layout.tsx`)

Create `web/app/collections/layout.tsx`:

```tsx
import AppHeader from '@/components/AppHeader'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function CollectionsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
      <AppHeader
        title="Collections"
        subtitle="Create · Find · Update metafields"
        user={user}
        current="collections"
      />
      <AnimatedMain>{children}</AnimatedMain>
    </div>
  )
}
```

- [ ] **Step 3: Create the page**

Create `web/app/collections/page.tsx`:

```tsx
import CollectionManager from '@/components/collections/CollectionManager'

export default function CollectionsPage() {
  return <CollectionManager />
}
```

- [ ] **Step 4: Create the CollectionManager shell with shared API helpers**

Create `web/components/collections/CollectionManager.tsx`. This holds the `list | create | detail` mode state and the fetch helpers reused by children. Children are added in later tasks; for now render placeholders so the build passes.

```tsx
'use client'

import { useState, useCallback } from 'react'

export type Mode =
  | { name: 'list' }
  | { name: 'create' }
  | { name: 'detail'; id: string; title: string }

export default function CollectionManager() {
  const [mode, setMode] = useState<Mode>({ name: 'list' })

  const openDetail = useCallback((c: { id: string; title: string }) => {
    setMode({ name: 'detail', id: c.id, title: c.title })
  }, [])
  const openList = useCallback(() => setMode({ name: 'list' }), [])
  const openCreate = useCallback(() => setMode({ name: 'create' }), [])

  return (
    <div className="space-y-5">
      {mode.name === 'list' && (
        <Placeholder label="List view (Task 13)" onCreate={openCreate} />
      )}
      {mode.name === 'create' && (
        <Placeholder label="Create view (Task 14)" onBack={openList} />
      )}
      {mode.name === 'detail' && (
        <Placeholder label={`Detail view for ${mode.title} (Task 15)`} onBack={openList} />
      )}
      {/* openDetail wired in Task 13 */}
      <span className="hidden">{typeof openDetail}</span>
    </div>
  )
}

function Placeholder({ label, onBack, onCreate }: { label: string; onBack?: () => void; onCreate?: () => void }) {
  return (
    <div className="rounded-xl border p-6 text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text2)' }}>
      <p>{label}</p>
      {onCreate && <button onClick={onCreate} className="mt-3 px-3 py-1.5 rounded-lg text-white text-xs font-semibold" style={{ background: 'var(--accent)' }}>Create collection</button>}
      {onBack && <button onClick={onBack} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-semibold border" style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>← Back</button>}
    </div>
  )
}
```

- [ ] **Step 5: Build to verify the tab loads**

Run: `cd web && npx tsc --noEmit && npm run build`
Expected: build succeeds; `/collections` compiles.

- [ ] **Step 6: Commit**

```bash
git add web/components/NavLinks.tsx web/components/AppHeader.tsx web/app/collections web/components/collections/CollectionManager.tsx
git commit -m "feat: Collections tab scaffold (nav, layout, manager shell)"
```

---

## Task 13: List view — search, newest, results

**Files:**
- Create: `web/components/collections/CollectionList.tsx`
- Modify: `web/components/collections/CollectionManager.tsx`

- [ ] **Step 1: Create the list component**

Create `web/components/collections/CollectionList.tsx`:

```tsx
'use client'

import { useState, useEffect, useCallback } from 'react'
import type { CollectionSummary } from '@/lib/shopify-client'

interface Props {
  onOpen: (c: { id: string; title: string }) => void
  onCreate: () => void
}

export default function CollectionList({ onOpen, onCreate }: Props) {
  const [q, setQ] = useState('')
  const [type, setType] = useState<'' | 'smart' | 'custom'>('')
  const [items, setItems] = useState<CollectionSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [heading, setHeading] = useState('Newest collections')

  const load = useCallback(async (searchQ: string, searchType: string) => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (searchQ.trim()) params.set('q', searchQ.trim())
      if (searchType) params.set('type', searchType)
      const res = await fetch(`/api/shopify/collections?${params.toString()}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Load failed')
      setItems(data.collections ?? [])
      setHeading(searchQ.trim() || searchType ? 'Results' : 'Newest collections')
    } catch (e) {
      setItems([])
      setError(e instanceof Error ? e.message : 'Load failed')
    } finally {
      setLoading(false)
    }
  }, [])

  // Initial load: newest collections
  useEffect(() => { load('', '') }, [load])

  return (
    <div className="space-y-4">
      {/* Search bar */}
      <div className="rounded-xl sm:rounded-2xl border p-3 sm:p-5" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-sm sm:text-base" style={{ color: 'var(--text)' }}>Collections</h2>
          <button onClick={onCreate} className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold" style={{ background: 'var(--accent)' }}>
            + Create collection
          </button>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') load(q, type) }}
            placeholder="Search by name…"
            className="flex-1 px-3 py-2.5 rounded-lg border text-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />
          <select
            value={type}
            onChange={e => setType(e.target.value as '' | 'smart' | 'custom')}
            className="px-3 py-2.5 rounded-lg border text-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
            <option value="">All types</option>
            <option value="smart">Smart</option>
            <option value="custom">Manual</option>
          </select>
          <button
            onClick={() => load(q, type)}
            disabled={loading}
            className="px-4 py-2.5 rounded-lg text-white text-sm font-semibold"
            style={{ background: 'var(--accent)', opacity: loading ? 0.6 : 1 }}
          >
            {loading ? 'Searching…' : 'Search'}
          </button>
        </div>
        {(q || type) && (
          <button onClick={() => { setQ(''); setType(''); load('', '') }} className="mt-2 text-xs font-medium" style={{ color: 'var(--accent)' }}>
            ← Show newest
          </button>
        )}
        {error && (
          <div className="mt-3 px-3 py-2 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>{error}</div>
        )}
      </div>

      {/* Results */}
      <h3 className="text-xs font-semibold uppercase tracking-wide px-1" style={{ color: 'var(--text3)' }}>{heading}</h3>
      {!loading && items.length === 0 && (
        <div className="text-center py-10 text-sm" style={{ color: 'var(--text3)' }}>No collections found.</div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map(c => (
          <button
            key={c.id}
            onClick={() => onOpen({ id: c.id, title: c.title })}
            className="text-left rounded-xl border overflow-hidden flex items-center gap-3 p-3 transition hover:opacity-90"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
          >
            {c.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.image} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface2)' }}>🗂️</div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{c.title}</p>
              <p className="text-[11px]" style={{ color: 'var(--text3)' }}>
                <span className="px-1.5 py-0.5 rounded" style={{ background: 'var(--surface2)' }}>{c.isSmart ? 'Smart' : 'Manual'}</span>
                <span className="ml-2">{c.productsCount} products</span>
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Wire it into the manager**

In `web/components/collections/CollectionManager.tsx`, replace the `list` placeholder branch. Add the import at top:
```tsx
import CollectionList from './CollectionList'
```
Replace:
```tsx
      {mode.name === 'list' && (
        <Placeholder label="List view (Task 13)" onCreate={openCreate} />
      )}
```
with:
```tsx
      {mode.name === 'list' && (
        <CollectionList onOpen={openDetail} onCreate={openCreate} />
      )}
```
Then delete the `<span className="hidden">{typeof openDetail}</span>` line (no longer needed since `openDetail` is now used).

- [ ] **Step 3: Build**

Run: `cd web && npx tsc --noEmit && npm run build`
Expected: success.

- [ ] **Step 4: Commit**

```bash
git add web/components/collections/CollectionList.tsx web/components/collections/CollectionManager.tsx
git commit -m "feat: collection list view with name/type search + newest"
```

---

## Task 14: Create view — form, smart/manual toggle, rule builder, product picker

**Files:**
- Create: `web/components/collections/ProductPicker.tsx`
- Create: `web/components/collections/SmartRuleBuilder.tsx`
- Create: `web/components/collections/CreateCollectionForm.tsx`
- Modify: `web/components/collections/CollectionManager.tsx`

- [ ] **Step 1: Create the ProductPicker** (reuses `/api/shopify/search-products`)

Create `web/components/collections/ProductPicker.tsx`:

```tsx
'use client'

import { useState } from 'react'

export interface PickedProduct { id: string; title: string }

interface Props {
  selected: PickedProduct[]
  onChange: (next: PickedProduct[]) => void
}

export default function ProductPicker({ selected, onChange }: Props) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<PickedProduct[]>([])
  const [loading, setLoading] = useState(false)

  async function search() {
    if (!q.trim()) return
    setLoading(true)
    try {
      const res = await fetch('/api/shopify/search-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: [{ field: 'title', operator: 'contains_all', value: q.trim() }] }),
      })
      const data = await res.json()
      const prods = (data.products ?? []).map((p: { id: string; title: string }) => ({ id: p.id, title: p.title }))
      setResults(prods)
    } finally {
      setLoading(false)
    }
  }

  function add(p: PickedProduct) {
    if (selected.some(s => s.id === p.id)) return
    onChange([...selected, p])
  }
  function remove(id: string) {
    onChange(selected.filter(s => s.id !== id))
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
          placeholder="Search products by title…"
          className="flex-1 px-3 py-2 rounded-lg border text-sm"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
        />
        <button type="button" onClick={search} disabled={loading} className="px-3 py-2 rounded-lg text-white text-sm font-semibold" style={{ background: 'var(--accent)', opacity: loading ? 0.6 : 1 }}>
          {loading ? '…' : 'Search'}
        </button>
      </div>

      {results.length > 0 && (
        <div className="rounded-lg border max-h-48 overflow-auto" style={{ borderColor: 'var(--border)' }}>
          {results.map(p => (
            <button key={p.id} type="button" onClick={() => add(p)} className="block w-full text-left px-3 py-2 text-sm hover:opacity-80 border-b" style={{ color: 'var(--text)', borderColor: 'var(--border)' }}>
              + {p.title}
            </button>
          ))}
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map(p => (
            <span key={p.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs" style={{ background: 'var(--surface2)', color: 'var(--text2)' }}>
              {p.title}
              <button type="button" onClick={() => remove(p.id)} style={{ color: 'var(--error)' }}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
```

> Note: `/api/shopify/search-products` returns product `id` as a GraphQL GID. Confirm by inspecting `app/api/shopify/search-products/route.ts` output shape during implementation; `collectionAddProducts` requires product GIDs (`gid://shopify/Product/...`). If the route returns numeric ids, map them to GIDs before sending.

- [ ] **Step 2: Create the SmartRuleBuilder**

Create `web/components/collections/SmartRuleBuilder.tsx`:

```tsx
'use client'

import {
  RULE_COLUMNS,
  RELATIONS_FOR_COLUMN,
  RELATION_LABELS,
  relationNeedsValue,
  type RuleInput,
  type RuleColumn,
} from '@/lib/collection-rules'

interface Props {
  matchAny: boolean
  rules: RuleInput[]
  onMatchAnyChange: (v: boolean) => void
  onRulesChange: (rules: RuleInput[]) => void
}

export default function SmartRuleBuilder({ matchAny, rules, onMatchAnyChange, onRulesChange }: Props) {
  function update(i: number, patch: Partial<RuleInput>) {
    const next = rules.map((r, idx) => {
      if (idx !== i) return r
      const merged = { ...r, ...patch }
      // If column changed, snap relation to the first valid relation for that column.
      if (patch.column && !RELATIONS_FOR_COLUMN[patch.column].includes(merged.relation)) {
        merged.relation = RELATIONS_FOR_COLUMN[patch.column][0]
      }
      return merged
    })
    onRulesChange(next)
  }
  function add() {
    onRulesChange([...rules, { column: 'TAG', relation: 'EQUALS', condition: '' }])
  }
  function remove(i: number) {
    onRulesChange(rules.filter((_, idx) => idx !== i))
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-sm" style={{ color: 'var(--text2)' }}>
        <span>Products must match</span>
        <select
          value={matchAny ? 'any' : 'all'}
          onChange={e => onMatchAnyChange(e.target.value === 'any')}
          className="px-2 py-1.5 rounded-lg border text-sm"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
        >
          <option value="all">all conditions</option>
          <option value="any">any condition</option>
        </select>
      </div>

      {rules.map((r, i) => {
        const relations = RELATIONS_FOR_COLUMN[r.column as RuleColumn]
        return (
          <div key={i} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <select value={r.column} onChange={e => update(i, { column: e.target.value as RuleColumn })} className="px-2 py-2 rounded-lg border text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}>
              {RULE_COLUMNS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <select value={r.relation} onChange={e => update(i, { relation: e.target.value as RuleInput['relation'] })} className="px-2 py-2 rounded-lg border text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}>
              {relations.map(rel => <option key={rel} value={rel}>{RELATION_LABELS[rel]}</option>)}
            </select>
            <input
              value={r.condition}
              onChange={e => update(i, { condition: e.target.value })}
              disabled={!relationNeedsValue(r.relation)}
              placeholder={relationNeedsValue(r.relation) ? 'Value…' : '—'}
              className="flex-1 px-3 py-2 rounded-lg border text-sm"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)', opacity: relationNeedsValue(r.relation) ? 1 : 0.5 }}
            />
            <button type="button" onClick={() => remove(i)} className="px-2 py-2 rounded-lg" style={{ color: 'var(--error)' }} title="Remove">×</button>
          </div>
        )
      })}

      <button type="button" onClick={add} className="text-sm font-medium" style={{ color: 'var(--accent)' }}>+ Add condition</button>
    </div>
  )
}
```

- [ ] **Step 3: Create the CreateCollectionForm**

Create `web/components/collections/CreateCollectionForm.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { type RuleInput } from '@/lib/collection-rules'
import SmartRuleBuilder from './SmartRuleBuilder'
import ProductPicker, { type PickedProduct } from './ProductPicker'

interface Props {
  onBack: () => void
  onCreated: (c: { id: string; title: string }) => void
}

export default function CreateCollectionForm({ onBack, onCreated }: Props) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [imageSrc, setImageSrc] = useState<string | null>(null)
  const [imageUploading, setImageUploading] = useState(false)
  const [mode, setMode] = useState<'manual' | 'smart'>('manual')
  const [matchAny, setMatchAny] = useState(false)
  const [rules, setRules] = useState<RuleInput[]>([{ column: 'TAG', relation: 'EQUALS', condition: '' }])
  const [products, setProducts] = useState<PickedProduct[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImageUploading(true)
    setError(null)
    try {
      const { blob, filename } = await convertToWebP(file)
      const data = await fileToBase64(blob)
      const res = await fetch('/api/shopify/collections/upload-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, mimeType: 'image/webp', data }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Image upload failed')
      setImageSrc(json.url || null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed')
    } finally {
      setImageUploading(false)
    }
  }

  async function submit() {
    if (!title.trim()) { setError('Title is required'); return }
    setSaving(true)
    setError(null)
    try {
      const body = {
        title: title.trim(),
        descriptionHtml: description ? `<p>${description}</p>` : undefined,
        imageSrc,
        mode,
        matchAny,
        rules: mode === 'smart' ? rules : undefined,
        productIds: mode === 'manual' ? products.map(p => p.id) : undefined,
      }
      const res = await fetch('/api/shopify/collections/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Create failed')
      onCreated({ id: json.id, title: title.trim() })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed')
    } finally {
      setSaving(false)
    }
  }

  const field = { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }

  return (
    <div className="rounded-xl sm:rounded-2xl border p-4 sm:p-6 space-y-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-base" style={{ color: 'var(--text)' }}>New collection</h2>
        <button onClick={onBack} className="text-sm font-medium" style={{ color: 'var(--text3)' }}>← Back</button>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Title</label>
        <input value={title} onChange={e => setTitle(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border text-sm" style={field} />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Description</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className="w-full px-3 py-2.5 rounded-lg border text-sm" style={field} />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Collection image (auto-converted to WebP)</label>
        <div className="flex items-center gap-3">
          {imageSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageSrc} alt="" className="w-14 h-14 rounded-lg object-cover" />
          )}
          <label className="px-3 py-2 rounded-lg border text-sm cursor-pointer" style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>
            {imageUploading ? 'Uploading…' : imageSrc ? 'Replace image' : 'Upload image'}
            <input type="file" accept="image/*" className="hidden" onChange={handleImage} disabled={imageUploading} />
          </label>
        </div>
      </div>

      {/* Smart / manual toggle */}
      <div className="flex gap-2">
        {(['manual', 'smart'] as const).map(m => (
          <button key={m} type="button" onClick={() => setMode(m)} className="flex-1 py-2 rounded-lg text-sm font-semibold border transition"
            style={mode === m ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : { background: 'var(--surface2)', color: 'var(--text2)', borderColor: 'var(--border2)' }}>
            {m === 'manual' ? 'Manual' : 'Smart'}
          </button>
        ))}
      </div>

      {mode === 'smart' ? (
        <SmartRuleBuilder matchAny={matchAny} rules={rules} onMatchAnyChange={setMatchAny} onRulesChange={setRules} />
      ) : (
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Products</label>
          <ProductPicker selected={products} onChange={setProducts} />
        </div>
      )}

      {error && <div className="px-3 py-2 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>{error}</div>}

      <button onClick={submit} disabled={saving || imageUploading} className="w-full py-2.5 rounded-lg text-white text-sm font-semibold" style={{ background: 'var(--accent)', opacity: saving || imageUploading ? 0.6 : 1 }}>
        {saving ? 'Creating…' : 'Create collection'}
      </button>
    </div>
  )
}
```

- [ ] **Step 4: Wire into the manager**

In `web/components/collections/CollectionManager.tsx`:
1. Add import: `import CreateCollectionForm from './CreateCollectionForm'`
2. Replace the `create` placeholder branch:
```tsx
      {mode.name === 'create' && (
        <CreateCollectionForm onBack={openList} onCreated={openDetail} />
      )}
```

- [ ] **Step 5: Build**

Run: `cd web && npx tsc --noEmit && npm run build`
Expected: success.

- [ ] **Step 6: Commit**

```bash
git add web/components/collections/ProductPicker.tsx web/components/collections/SmartRuleBuilder.tsx web/components/collections/CreateCollectionForm.tsx web/components/collections/CollectionManager.tsx
git commit -m "feat: create collection view (form, smart rules, manual product picker, image webp)"
```

---

## Task 15: Detail view — metafield editor (text + image)

**Files:**
- Create: `web/components/collections/ImageMetafield.tsx`
- Create: `web/components/collections/MetafieldEditor.tsx`
- Create: `web/components/collections/CollectionDetail.tsx`
- Modify: `web/components/collections/CollectionManager.tsx`

- [ ] **Step 1: Create the ImageMetafield editor** (single + multi image, WebP upload)

Create `web/components/collections/ImageMetafield.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'

interface Props {
  multi: boolean
  // value: single GID string, or array of GID strings for multi
  value: string | string[]
  // previews: map of GID -> url (best-effort; may be empty for freshly stored)
  previews: Record<string, string>
  onChange: (value: string | string[], newPreviews: Record<string, string>) => void
}

export default function ImageMetafield({ multi, value, previews, onChange }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const gids: string[] = multi ? (Array.isArray(value) ? value : []) : value ? [value as string] : []

  async function uploadOne(file: File): Promise<{ gid: string; url: string }> {
    const { blob, filename } = await convertToWebP(file)
    const data = await fileToBase64(blob)
    const res = await fetch('/api/shopify/collections/upload-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, mimeType: 'image/webp', data }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error || 'Upload failed')
    return { gid: json.gid, url: json.url }
  }

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!files.length) return
    setUploading(true)
    setError(null)
    try {
      const uploaded: { gid: string; url: string }[] = []
      for (const f of multi ? files : files.slice(0, 1)) {
        uploaded.push(await uploadOne(f))
      }
      const newPreviews = { ...previews }
      uploaded.forEach(u => { if (u.url) newPreviews[u.gid] = u.url })
      if (multi) {
        onChange([...gids, ...uploaded.map(u => u.gid)], newPreviews)
      } else {
        onChange(uploaded[0].gid, newPreviews)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  function removeAt(gid: string) {
    if (multi) onChange(gids.filter(g => g !== gid), previews)
    else onChange('', previews)
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {gids.map(gid => (
          <div key={gid} className="relative">
            {previews[gid] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previews[gid]} alt="" className="w-16 h-16 rounded-lg object-cover" />
            ) : (
              <div className="w-16 h-16 rounded-lg flex items-center justify-center text-[9px] text-center px-1" style={{ background: 'var(--surface2)', color: 'var(--text3)' }}>uploaded ✓</div>
            )}
            <button type="button" onClick={() => removeAt(gid)} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full text-white text-xs" style={{ background: '#ef4444' }}>×</button>
          </div>
        ))}
        <label className="w-16 h-16 rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer text-lg" style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}>
          {uploading ? '⏳' : '＋'}
          <input type="file" accept="image/*" multiple={multi} className="hidden" onChange={handleFiles} disabled={uploading} />
        </label>
      </div>
      {error && <p className="text-xs" style={{ color: 'var(--error)' }}>{error}</p>}
    </div>
  )
}
```

- [ ] **Step 2: Create the MetafieldEditor** (dispatches per type; references rendered read-only in this task, made editable in Task 16)

Create `web/components/collections/MetafieldEditor.tsx`:

```tsx
'use client'

import { editorForType, type CollectionMetafieldDef } from '@/lib/collection-metafields'
import ImageMetafield from './ImageMetafield'
import RefPicker from './RefPicker'

export interface FieldState {
  def: CollectionMetafieldDef
  value: string | string[]
}

interface Props {
  fields: FieldState[]
  previews: Record<string, string>
  onFieldChange: (key: string, value: string | string[]) => void
  onPreviews: (p: Record<string, string>) => void
}

const fieldStyle = { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }

export default function MetafieldEditor({ fields, previews, onFieldChange, onPreviews }: Props) {
  return (
    <div className="space-y-4">
      {fields.map(f => {
        const kind = editorForType(f.def.type)
        const fullKey = `${f.def.namespace}.${f.def.key}`
        return (
          <div key={fullKey}>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>
              {f.def.name} <span style={{ color: 'var(--text3)' }}>· {f.def.type}</span>
            </label>

            {kind === 'text' && (
              <input value={f.value as string} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" style={fieldStyle} />
            )}

            {kind === 'textarea' && (
              <textarea value={f.value as string} rows={3} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" style={fieldStyle} />
            )}

            {(kind === 'image' || kind === 'multi_image') && (
              <ImageMetafield
                multi={kind === 'multi_image'}
                value={f.value}
                previews={previews}
                onChange={(v, p) => { onFieldChange(fullKey, v); onPreviews(p) }}
              />
            )}

            {(kind === 'page_ref' || kind === 'metaobject_ref' || kind === 'metaobject_ref_list' || kind === 'product_ref' || kind === 'product_ref_list') && (
              <RefPicker kind={kind} def={f.def} value={f.value} onChange={v => onFieldChange(fullKey, v)} />
            )}

            {kind === 'raw' && (
              <textarea value={typeof f.value === 'string' ? f.value : JSON.stringify(f.value)} rows={2} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm font-mono" style={fieldStyle} />
            )}
          </div>
        )
      })}
    </div>
  )
}
```

> `RefPicker` is created in Task 16. To keep this task's build green, create a minimal stub now and replace it in Task 16:

Create `web/components/collections/RefPicker.tsx` (stub for Task 15):

```tsx
'use client'

import type { EditorKind, CollectionMetafieldDef } from '@/lib/collection-metafields'

interface Props {
  kind: EditorKind
  def: CollectionMetafieldDef
  value: string | string[]
  onChange: (value: string | string[]) => void
}

export default function RefPicker({ value }: Props) {
  return (
    <div className="px-3 py-2 rounded-lg border text-xs" style={{ background: 'var(--surface2)', borderColor: 'var(--border)', color: 'var(--text3)' }}>
      Reference picker (Task 16). Current: {Array.isArray(value) ? value.join(', ') || '—' : value || '—'}
    </div>
  )
}
```

- [ ] **Step 3: Create the CollectionDetail** (loads detail, builds field state, saves)

Create `web/components/collections/CollectionDetail.tsx`:

```tsx
'use client'

import { useState, useEffect, useCallback } from 'react'
import type { CollectionDetail as CollectionDetailData, CollectionMetafieldValue } from '@/lib/shopify-client'
import type { CollectionMetafieldDef } from '@/lib/collection-metafields'
import { parseMetafieldValue, serializeMetafieldValue } from '@/lib/collection-metafields'
import MetafieldEditor, { type FieldState } from './MetafieldEditor'

interface Props {
  id: string
  title: string
  onBack: () => void
}

export default function CollectionDetail({ id, title, onBack }: Props) {
  const [collection, setCollection] = useState<CollectionDetailData | null>(null)
  const [fields, setFields] = useState<FieldState[]>([])
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/shopify/collections/${encodeURIComponent(id)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Load failed')
      const col: CollectionDetailData = data.collection
      const defs: CollectionMetafieldDef[] = data.definitions
      setCollection(col)

      const existing = new Map(col.metafields.map(m => [`${m.namespace}.${m.key}`, m]))
      const initial: FieldState[] = defs.map(def => {
        const cur = existing.get(`${def.namespace}.${def.key}`)
        return { def, value: parseMetafieldValue(def.type, cur?.value ?? null) as string | string[] }
      })
      setFields(initial)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  function onFieldChange(key: string, value: string | string[]) {
    setSaved(false)
    setFields(prev => prev.map(f => `${f.def.namespace}.${f.def.key}` === key ? { ...f, value } : f))
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const metafields: CollectionMetafieldValue[] = fields.map(f => ({
        namespace: f.def.namespace,
        key: f.def.key,
        type: f.def.type,
        value: serializeMetafieldValue(f.def.type, f.value),
      })).filter(m => m.value !== '' && m.value !== '[]') // skip empties

      const res = await fetch('/api/shopify/collections/metafields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionId: id, collectionTitle: collection?.title ?? title, metafields }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Save failed')
      setSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="text-sm font-medium flex-shrink-0" style={{ color: 'var(--text3)' }}>← Back</button>
          <h2 className="font-bold text-base truncate" style={{ color: 'var(--text)' }}>{collection?.title ?? title}</h2>
          {collection && (
            <span className="text-[11px] px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: 'var(--surface2)', color: 'var(--text3)' }}>{collection.isSmart ? 'Smart' : 'Manual'}</span>
          )}
        </div>
      </div>

      {loading && <p className="text-sm" style={{ color: 'var(--text3)' }}>Loading…</p>}
      {error && <div className="px-3 py-2 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>{error}</div>}

      {!loading && collection && (
        <div className="rounded-xl border p-4 sm:p-6 space-y-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
          <h3 className="font-semibold text-sm" style={{ color: 'var(--text2)' }}>Metafields</h3>
          <MetafieldEditor fields={fields} previews={previews} onFieldChange={onFieldChange} onPreviews={setPreviews} />

          <div className="flex items-center gap-3 pt-2">
            <button onClick={save} disabled={saving} className="px-4 py-2.5 rounded-lg text-white text-sm font-semibold" style={{ background: 'var(--accent)', opacity: saving ? 0.6 : 1 }}>
              {saving ? 'Saving…' : 'Save metafields'}
            </button>
            {saved && <span className="text-sm" style={{ color: '#059669' }}>✓ Saved</span>}
          </div>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Wire into the manager**

In `web/components/collections/CollectionManager.tsx`:
1. Add import: `import CollectionDetail from './CollectionDetail'`
2. Replace the `detail` placeholder branch:
```tsx
      {mode.name === 'detail' && (
        <CollectionDetail id={mode.id} title={mode.title} onBack={openList} />
      )}
```
3. Remove the now-unused `Placeholder` component definition if no branches reference it.

- [ ] **Step 5: Build**

Run: `cd web && npx tsc --noEmit && npm run build`
Expected: success.

- [ ] **Step 6: Commit**

```bash
git add web/components/collections/ImageMetafield.tsx web/components/collections/MetafieldEditor.tsx web/components/collections/RefPicker.tsx web/components/collections/CollectionDetail.tsx web/components/collections/CollectionManager.tsx
git commit -m "feat: collection detail + metafield editor (text + image/webp)"
```

---

## Task 16: Reference pickers (page, metaobject, product)

**Files:**
- Modify: `web/components/collections/RefPicker.tsx` (replace the Task 15 stub)

- [ ] **Step 1: Implement the full RefPicker**

Replace the entire contents of `web/components/collections/RefPicker.tsx`:

```tsx
'use client'

import { useState, useEffect, useCallback } from 'react'
import type { EditorKind, CollectionMetafieldDef } from '@/lib/collection-metafields'

interface Props {
  kind: EditorKind
  def: CollectionMetafieldDef
  value: string | string[]
  onChange: (value: string | string[]) => void
}

interface Option { id: string; label: string }

const isList = (k: EditorKind) => k === 'metaobject_ref_list' || k === 'product_ref_list'

export default function RefPicker({ kind, def, value, onChange }: Props) {
  const [q, setQ] = useState('')
  const [options, setOptions] = useState<Option[]>([])
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)

  const selected: string[] = isList(kind)
    ? (Array.isArray(value) ? value : [])
    : value ? [value as string] : []

  const fetchOptions = useCallback(async (search: string) => {
    setLoading(true)
    try {
      let url = ''
      if (kind === 'page_ref') {
        url = `/api/shopify/collections/pages?q=${encodeURIComponent(search)}`
      } else if (kind === 'metaobject_ref' || kind === 'metaobject_ref_list') {
        url = `/api/shopify/collections/metaobjects?definitionId=${encodeURIComponent(def.metaobjectDefinitionId ?? '')}&q=${encodeURIComponent(search)}`
      } else {
        // product_ref / product_ref_list use POST search-products
        const res = await fetch('/api/shopify/search-products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filters: [{ field: 'title', operator: 'contains_all', value: search || 'a' }] }),
        })
        const data = await res.json()
        const opts: Option[] = (data.products ?? []).map((p: { id: string; title: string }) => ({ id: p.id, label: p.title }))
        setOptions(opts)
        setLabels(prev => ({ ...prev, ...Object.fromEntries(opts.map(o => [o.id, o.label])) }))
        return
      }
      const res = await fetch(url)
      const data = await res.json()
      const raw: { id: string; title?: string; displayName?: string }[] = data.pages ?? data.metaobjects ?? []
      const opts: Option[] = raw.map(r => ({ id: r.id, label: r.title ?? r.displayName ?? r.id }))
      setOptions(opts)
      setLabels(prev => ({ ...prev, ...Object.fromEntries(opts.map(o => [o.id, o.label])) }))
    } finally {
      setLoading(false)
    }
  }, [kind, def.metaobjectDefinitionId])

  // Load options when the picker opens
  useEffect(() => {
    if (open && options.length === 0) fetchOptions('')
  }, [open, options.length, fetchOptions])

  function pick(id: string) {
    if (isList(kind)) {
      if (selected.includes(id)) return
      onChange([...selected, id])
    } else {
      onChange(id)
      setOpen(false)
    }
  }
  function unpick(id: string) {
    if (isList(kind)) onChange(selected.filter(s => s !== id))
    else onChange('')
  }

  return (
    <div className="space-y-2">
      {/* Selected chips */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map(id => (
            <span key={id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs" style={{ background: 'var(--surface2)', color: 'var(--text2)' }}>
              {labels[id] ?? id}
              <button type="button" onClick={() => unpick(id)} style={{ color: 'var(--error)' }}>×</button>
            </span>
          ))}
        </div>
      )}

      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="px-3 py-2 rounded-lg border text-sm" style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>
          {selected.length ? 'Edit selection' : 'Select…'}
        </button>
      ) : (
        <div className="rounded-lg border p-2 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
          <div className="flex gap-2">
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); fetchOptions(q) } }}
              placeholder="Search…"
              className="flex-1 px-2 py-1.5 rounded-lg border text-sm"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
            />
            <button type="button" onClick={() => fetchOptions(q)} className="px-2 py-1.5 rounded-lg text-white text-xs" style={{ background: 'var(--accent)' }}>Go</button>
            <button type="button" onClick={() => setOpen(false)} className="px-2 py-1.5 rounded-lg text-xs border" style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}>Close</button>
          </div>
          <div className="max-h-48 overflow-auto rounded-lg border" style={{ borderColor: 'var(--border)' }}>
            {loading && <p className="px-3 py-2 text-xs" style={{ color: 'var(--text3)' }}>Loading…</p>}
            {!loading && options.length === 0 && <p className="px-3 py-2 text-xs" style={{ color: 'var(--text3)' }}>No results.</p>}
            {options.map(o => (
              <button key={o.id} type="button" onClick={() => pick(o.id)} className="block w-full text-left px-3 py-2 text-sm border-b hover:opacity-80"
                style={{ color: 'var(--text)', borderColor: 'var(--border)', background: selected.includes(o.id) ? 'var(--surface2)' : 'transparent' }}>
                {selected.includes(o.id) ? '✓ ' : '+ '}{o.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
```

> Note: existing values loaded from Shopify are GIDs without human labels, so chips show the GID until the user opens the picker and the option list populates `labels`. This is acceptable; a future enhancement could batch-resolve labels for pre-existing GIDs on load.

- [ ] **Step 2: Build**

Run: `cd web && npx tsc --noEmit && npm run build`
Expected: success.

- [ ] **Step 3: Commit**

```bash
git add web/components/collections/RefPicker.tsx
git commit -m "feat: reference metafield pickers (page, metaobject, product)"
```

---

## Task 17: Full build, manual verification, scopes reminder

**Files:** none (verification task)

- [ ] **Step 1: Full typecheck + build + tests**

Run:
```bash
cd web && npx tsc --noEmit && npm run build && npx jest
```
Expected: typecheck clean, build succeeds, all jest suites pass (sku-generator, brands, collection-metafields, collection-rules).

- [ ] **Step 2: Confirm token scopes before live image/page features**

The custom-app access token must include `write_files` (image metafields + collection image) and `read_content` (page picker). If not yet granted, image upload and the page picker return scope errors. Re-grant via the Shopify custom-app config, then update `.env` / `web/.env.local` `SHOPIFY_ACCESS_TOKEN`. Text, product, and metaobject editing work without the new scopes.

- [ ] **Step 3: Manual smoke test (dev server)** — ⚠️ writes to live Shopify; confirm with the user before running create/save steps.

Run: `cd web && npm run dev`, log in as admin, open `/collections`, and verify:
1. **List:** newest collections load; search by name returns matches; type filter (Smart/Manual) narrows results; clicking a card opens detail.
2. **Create (manual):** title + description + image (confirm the file becomes `.webp` in Shopify Files) + a couple of products → Create → redirects to detail.
3. **Create (smart):** add 2 rules (e.g. `Product tag` `is equal to` `SDCS`), match all/any → Create → verify the smart collection's rules in Shopify admin.
4. **Detail metafields:** edit a text field (`size_info.size_m_text`), upload a banner image (`custom.collection_banner` → confirm `.webp`), add multiple images to `custom.specification_image`, pick a page for `custom.offer`, pick a metaobject for `custom.pair_it_with`, add products to `custom.build_your_own_bundle_collection` → Save → reload detail and confirm values persisted.
5. **Changelog:** confirm `change_log` sheet has rows for Collection Created / Metafields Updated / File Uploaded.

- [ ] **Step 4: Final commit (if any verification fixes were needed)**

```bash
git add -A
git commit -m "chore: Collection Updates feature verification fixes"
```

---

## Self-Review notes

- **Spec coverage:** create (smart full-parity rules + manual) → Tasks 3,4,6,14; recent/newest + name/type search → Tasks 5,13; edit all metafield types → Tasks 2,7,8,15,16; image metafields → WebP → Tasks 1,9,15; access (admin+uploader) → Task 12; changelog on writes → Tasks 6,8,9; scopes → Task 17.
- **Type consistency:** `CollectionSummary` / `CollectionDetail` / `CollectionMetafieldValue` defined in Task 4 and consumed unchanged in routes (Tasks 5–8) and UI (Tasks 13,15). `CollectionMetafieldDef` defined in Task 2, used in Task 4 + 15 + 16. `RuleInput` defined in Task 3, used in Task 4,6,14. `EditorKind` from Task 2 used in Tasks 15,16. `FieldState` defined in Task 15 (MetafieldEditor) and imported by CollectionDetail.
- **Known limitations documented:** no created-at (newest-by-ID); pre-existing reference GIDs show as GIDs until picker opens; `params` await form may need adjustment per build (Task 7 note); `search-products` id GID assumption (Task 14 note).
