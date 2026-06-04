# Multi-Brand Product Lister Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve multiple Shopify brands (Saadaa + Weave) from one forked-and-generalized codebase, with an admin-only in-app brand switcher that swaps theme, Shopify credentials, navigation, and per-brand behavior.

**Architecture:** Fork the current saadaa `web/` Next.js app into a new repo. Introduce a per-brand config registry (`lib/brands/`). The active brand id lives in a cookie; the server resolves it to a `BrandConfig` that drives Shopify credentials (`clientForBrand`), theme tokens (`data-brand` on `<html>` + scoped CSS vars), enabled tabs, variant/SKU/description logic, audit sheet, and feature flags (email off for weave). Saadaa keeps full parity; Weave adds 2-option variants (Size+Fabric), manual single SKU, a description footer, and three tabs.

**Tech Stack:** Next.js (App Router, this repo's vendored version — read `node_modules/next/dist/docs/` before writing Next-specific code), TypeScript, React 19, framer-motion, jose (JWT), xlsx, googleapis, Jest. Python (openpyxl) for template/metafield tooling.

---

## File Structure

**New files (`web/`):**
- `lib/brands/types.ts` — `BrandId`, `BrandConfig`, `BrandTheme`, `BrandFeatures` interfaces.
- `lib/brands/saadaa.ts` — Saadaa config (parity with current tool).
- `lib/brands/weave.ts` — Weave config.
- `lib/brands/index.ts` — `BRANDS` registry, `DEFAULT_BRAND_ID`, `getBrand(id)`, `resolveBrandId(raw)`, `listBrands()`, `publicBrand(brand)`.
- `lib/brands/server.ts` — server-only: `getActiveBrand()` (reads `brand` cookie), `getActiveBrandId()`.
- `context/brand.tsx` — client `BrandProvider` + `useBrand()`, seeded by server with public brand info (id, label, storeDomain, features).
- `app/api/brand/route.ts` — POST sets the `brand` cookie (admin only); GET returns current.
- `components/BrandSwitcher.tsx` — header dropdown (admin only).
- `lib/__tests__/brands.test.ts`, `lib/__tests__/product-payload.test.ts` — new unit tests.

**Modified files (`web/`):**
- `lib/shopify-client.ts` — add `clientForBrand(brand)`; keep `clientFromEnv()` mapped to default brand.
- `lib/shopify-theme-client.ts` — brand-aware creds.
- `lib/product-payload.ts` — generalize to 1–2 options + cartesian variants + manual-SKU + footer; `buildProductPayload(row, brand, …)`.
- `lib/change-log.ts` — accept `sheetId` param.
- `app/layout.tsx` — set `data-brand` on `<html>`.
- `app/globals.css` — scope saadaa tokens to `[data-brand="saadaa"]`; add weave token blocks.
- `components/AppHeader.tsx` — brand-driven logo/label/accent; render `BrandSwitcher`.
- `components/NavLinks.tsx` — filter tabs by `brand.features`.
- All Shopify API routes under `app/api/shopify/*` + `app/api/sheets`, `app/api/notify/upload-complete` — resolve client/store via active brand.
- `app/api/shopify/validate/route.ts`, `app/api/shopify/upload-row/route.ts` — brand-aware payload/SKU/validation.
- `components/steps/StepResults.tsx` — admin links use active brand store from `useBrand()`.
- Dashboard/graphic/admin pages (`app/*/page.tsx`) — pass active brand to `AppHeader`/providers.

**Modified files (repo root, python):**
- `create_template.py` — `--brand` arg, per-brand columns + output filename.
- `fetch_metafields.py` — `--brand` arg, per-brand env, per-brand output json.

---

## Phase 0 — Scaffold the fork

### Task 0.1: Copy the saadaa app + tooling into the new repo

**Files:**
- Create: `~/Documents/Product-Lister-for-Shopify/web/**` (copied), `create_template.py`, `fetch_metafields.py`, `metafield_definitions.json`, `requirements.txt`.

- [ ] **Step 1: Copy code, excluding secrets/build/git artifacts**

Run (from `~/Documents/Product-Lister-for-Shopify`):
```bash
SRC=~/Documents/shopify-product-lister
rsync -a --exclude='.git' --exclude='node_modules' --exclude='.next' \
  --exclude='.vercel' --exclude='.env' --exclude='.env.local' \
  --exclude='service_account.json' --exclude='tsconfig.tsbuildinfo' \
  "$SRC/web/" web/
rsync -a "$SRC/create_template.py" "$SRC/fetch_metafields.py" \
  "$SRC/metafield_definitions.json" "$SRC/requirements.txt" .
```
Expected: `web/` and the three python files now exist in the new repo. No `.env`, `service_account.json`, `node_modules`, or `.git` copied.

- [ ] **Step 2: Verify the saadaa `.git` was NOT copied and the new repo's `.git` is intact**

Run: `git -C ~/Documents/Product-Lister-for-Shopify remote -v; ls web/.git 2>/dev/null && echo "STRAY GIT" || echo "clean"`
Expected: no remote yet (or none), and `clean` (no stray `web/.git`).

- [ ] **Step 3: Commit the baseline fork**

```bash
git add -A
git commit -m "chore: fork saadaa product-lister as multi-brand baseline"
```

### Task 0.2: Install deps and confirm the fork builds (saadaa-only baseline)

**Files:** none (verification).

- [ ] **Step 1: Create a minimal `web/.env.local` so the build/runtime has saadaa creds**

Create `web/.env.local` (NOT committed — covered by `.gitignore`) with the saadaa values copied from `~/Documents/shopify-product-lister/web/.env.local`, plus a placeholder weave block:
```
SAADAA_SHOPIFY_STORE=saadaa-design.myshopify.com
SAADAA_SHOPIFY_ACCESS_TOKEN=<saadaa token>
SHOPIFY_API_VERSION=2024-10
AUTH_SECRET=<copy from saadaa>
USERS=<copy from saadaa>
ANTHROPIC_API_KEY=<copy from saadaa>
GOOGLE_SHEETS_CREDENTIALS_PATH=service_account.json
SAADAA_GOOGLE_SHEET_ID=<copy from saadaa GOOGLE_SHEET_ID>
WEAVE_SHOPIFY_STORE=weavebyshubhkari.myshopify.com
WEAVE_SHOPIFY_ACCESS_TOKEN=
WEAVE_GOOGLE_SHEET_ID=
```
(At this point the code still reads `SHOPIFY_STORE`/`GOOGLE_SHEET_ID`; also add temporary `SHOPIFY_STORE`, `SHOPIFY_ACCESS_TOKEN`, `GOOGLE_SHEET_ID`, `NEXT_PUBLIC_SHOPIFY_STORE` equal to the saadaa values so the un-refactored baseline runs. These legacy keys are removed in Phase 2/6.)

- [ ] **Step 2: Install and build**

Run: `cd web && npm install && npm run build`
Expected: build succeeds (this is the proven saadaa app, unmodified).

- [ ] **Step 3: Commit lockfile if it changed**

```bash
git add web/package-lock.json
git commit -m "chore: install deps for forked app" || echo "no changes"
```

### Task 0.3: New `.env.local.example` + README stub

**Files:**
- Modify: `web/.env.local.example`
- Create: `README.md`

- [ ] **Step 1: Write the multi-brand env example**

Overwrite `web/.env.local.example`:
```
# ── Per-brand Shopify credentials ─────────────────────────────
SAADAA_SHOPIFY_STORE=saadaa-design.myshopify.com
SAADAA_SHOPIFY_ACCESS_TOKEN=shpat_...
WEAVE_SHOPIFY_STORE=weavebyshubhkari.myshopify.com
WEAVE_SHOPIFY_ACCESS_TOKEN=shpat_...
SHOPIFY_API_VERSION=2024-10

# ── Auth (shared) ─────────────────────────────────────────────
AUTH_SECRET=change-me
# USERS: optional per-user "brands" array restricts which brands a user may select
USERS=[{"email":"a@b.com","name":"Admin","role":"admin","password":"...","brands":["saadaa","weave"]}]

# ── AI enrichment (shared) ────────────────────────────────────
ANTHROPIC_API_KEY=

# ── Audit sheets — a SEPARATE spreadsheet per brand ───────────
GOOGLE_SHEETS_CREDENTIALS_PATH=service_account.json
SAADAA_GOOGLE_SHEET_ID=
WEAVE_GOOGLE_SHEET_ID=
```

- [ ] **Step 2: Write README stub**

Create `README.md`:
```markdown
# Product Lister for Shopify (multi-brand)

Bulk Shopify product uploader serving multiple brands (Saadaa, Weave) from one
codebase with an admin brand switcher. See `docs/specs/` and `docs/plans/`.

Dev: `cd web && npm run dev` → http://localhost:3000
Template: `python create_template.py --brand weave`
Metafields: `python fetch_metafields.py --brand weave`
```

- [ ] **Step 3: Commit**

```bash
git add web/.env.local.example README.md
git commit -m "docs: multi-brand env example + readme"
```

---

## Phase 1 — Brand registry

### Task 1.1: Brand types

**Files:**
- Create: `web/lib/brands/types.ts`

- [ ] **Step 1: Write the interfaces**

```ts
export type BrandId = 'saadaa' | 'weave'

export interface BrandFeatures {
  upload: boolean
  duplicate: boolean
  customerTagger: boolean
  graphic: boolean
  admin: boolean
  aiTags: boolean
  sheetsLog: boolean
  emailNotifications: boolean
}

/** CSS custom-property name → value, applied under [data-brand="<id>"]. */
export type ThemeTokens = Record<string, string>

export interface BrandTheme {
  light: ThemeTokens
  dark: ThemeTokens
  /** Single letter shown in the header logo badge. */
  logoLetter: string
}

export interface BrandConfig {
  id: BrandId
  label: string
  subtitle: string
  currency: string
  shopify: { storeEnvKey: string; tokenEnvKey: string; apiVersion?: string }
  theme: BrandTheme
  variants: 'single' | 'size+fabric'
  sku: 'auto' | 'manual'
  descriptionFooter?: string
  metafieldNamespace: string
  features: BrandFeatures
  sheets: { sheetIdEnvKey: string }
}

/** Public subset safe to send to the browser (no env key names needed there). */
export interface PublicBrand {
  id: BrandId
  label: string
  subtitle: string
  storeDomain: string
  logoLetter: string
  features: BrandFeatures
}
```

- [ ] **Step 2: Commit**

```bash
git add web/lib/brands/types.ts
git commit -m "feat(brands): brand config types"
```

### Task 1.2: Saadaa config (parity)

**Files:**
- Create: `web/lib/brands/saadaa.ts`

- [ ] **Step 1: Write the config.** Theme tokens mirror the CURRENT saadaa values in `globals.css` (these are moved here so the brand owns them; the CSS file will reference `[data-brand="saadaa"]`). Only the most-used tokens are listed; the full set is migrated in Task 3.1, so here include the accent set the header/badges use.

```ts
import type { BrandConfig } from './types'

export const saadaa: BrandConfig = {
  id: 'saadaa',
  label: 'Saadaa',
  subtitle: 'Bulk product uploader',
  currency: 'INR',
  shopify: { storeEnvKey: 'SAADAA_SHOPIFY_STORE', tokenEnvKey: 'SAADAA_SHOPIFY_ACCESS_TOKEN' },
  theme: { light: {}, dark: {}, logoLetter: 'S' }, // tokens live in globals.css [data-brand="saadaa"]; see Task 3.1
  variants: 'single',
  sku: 'auto',
  metafieldNamespace: 'custom',
  features: {
    upload: true, duplicate: true, customerTagger: true, graphic: true, admin: true,
    aiTags: true, sheetsLog: true, emailNotifications: true,
  },
  sheets: { sheetIdEnvKey: 'SAADAA_GOOGLE_SHEET_ID' },
}
```

- [ ] **Step 2: Commit**

```bash
git add web/lib/brands/saadaa.ts
git commit -m "feat(brands): saadaa config"
```

### Task 1.3: Weave config

**Files:**
- Create: `web/lib/brands/weave.ts`

- [ ] **Step 1: Write the config.** Theme tokens here are the weave overrides emitted into `globals.css` under `[data-brand="weave"]` in Task 3.1; keep `light`/`dark` empty here (CSS owns them) and set `logoLetter`.

```ts
import type { BrandConfig } from './types'

export const weave: BrandConfig = {
  id: 'weave',
  label: "We'ave By Shubhkari",
  subtitle: 'Bulk product uploader',
  currency: 'INR',
  shopify: { storeEnvKey: 'WEAVE_SHOPIFY_STORE', tokenEnvKey: 'WEAVE_SHOPIFY_ACCESS_TOKEN' },
  theme: { light: {}, dark: {}, logoLetter: 'W' },
  variants: 'size+fabric',
  sku: 'manual',
  descriptionFooter:
    '<p>Question about the fit?</p>' +
    '<p>WhatsApp us or call us at +91-9660120003</p>' +
    '<p>Email : weavebyshubhkari@gmail.com</p>',
  metafieldNamespace: 'custom',
  features: {
    upload: true, duplicate: false, customerTagger: false, graphic: true, admin: true,
    aiTags: true, sheetsLog: true, emailNotifications: false,
  },
  sheets: { sheetIdEnvKey: 'WEAVE_GOOGLE_SHEET_ID' },
}
```

- [ ] **Step 2: Commit**

```bash
git add web/lib/brands/weave.ts
git commit -m "feat(brands): weave config"
```

### Task 1.4: Registry + resolution (TDD)

**Files:**
- Create: `web/lib/brands/index.ts`
- Test: `web/lib/__tests__/brands.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { BRANDS, DEFAULT_BRAND_ID, getBrand, resolveBrandId, listBrands, publicBrand } from '@/lib/brands'

describe('brand registry', () => {
  beforeAll(() => { process.env.WEAVE_SHOPIFY_STORE = 'weavebyshubhkari.myshopify.com' })

  it('has saadaa as default', () => {
    expect(DEFAULT_BRAND_ID).toBe('saadaa')
    expect(getBrand(DEFAULT_BRAND_ID).id).toBe('saadaa')
  })

  it('resolves valid id, falls back to default for junk', () => {
    expect(resolveBrandId('weave')).toBe('weave')
    expect(resolveBrandId('nonsense')).toBe('saadaa')
    expect(resolveBrandId(undefined)).toBe('saadaa')
  })

  it('lists all brands', () => {
    expect(listBrands().map(b => b.id).sort()).toEqual(['saadaa', 'weave'])
  })

  it('publicBrand exposes store domain from env, no token', () => {
    const pb = publicBrand(getBrand('weave'))
    expect(pb.storeDomain).toBe('weavebyshubhkari.myshopify.com')
    expect((pb as Record<string, unknown>).shopify).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx jest lib/__tests__/brands.test.ts`
Expected: FAIL — `Cannot find module '@/lib/brands'`.

- [ ] **Step 3: Implement the registry**

```ts
import type { BrandConfig, BrandId, PublicBrand } from './types'
import { saadaa } from './saadaa'
import { weave } from './weave'

export const BRANDS: Record<BrandId, BrandConfig> = { saadaa, weave }
export const DEFAULT_BRAND_ID: BrandId = 'saadaa'

export function getBrand(id: BrandId): BrandConfig {
  return BRANDS[id] ?? BRANDS[DEFAULT_BRAND_ID]
}

export function resolveBrandId(raw: string | undefined | null): BrandId {
  return raw && raw in BRANDS ? (raw as BrandId) : DEFAULT_BRAND_ID
}

export function listBrands(): BrandConfig[] {
  return Object.values(BRANDS)
}

export function publicBrand(brand: BrandConfig): PublicBrand {
  return {
    id: brand.id,
    label: brand.label,
    subtitle: brand.subtitle,
    storeDomain: process.env[brand.shopify.storeEnvKey] ?? '',
    logoLetter: brand.theme.logoLetter,
    features: brand.features,
  }
}

export type { BrandConfig, BrandId, PublicBrand } from './types'
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx jest lib/__tests__/brands.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add web/lib/brands/index.ts web/lib/__tests__/brands.test.ts
git commit -m "feat(brands): registry + resolution with tests"
```

### Task 1.5: Server active-brand helper

**Files:**
- Create: `web/lib/brands/server.ts`

- [ ] **Step 1: Implement** (uses Next's async `cookies()` — confirm signature in `node_modules/next/dist/docs/` first)

```ts
import 'server-only'
import { cookies } from 'next/headers'
import { getBrand, resolveBrandId } from './index'
import type { BrandConfig, BrandId } from './types'

export const BRAND_COOKIE = 'brand'

export async function getActiveBrandId(): Promise<BrandId> {
  const jar = await cookies()
  return resolveBrandId(jar.get(BRAND_COOKIE)?.value)
}

export async function getActiveBrand(): Promise<BrandConfig> {
  return getBrand(await getActiveBrandId())
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `cd web && npx tsc --noEmit`
Expected: no errors (the `server-only` package ships with Next; if missing, `npm i server-only`).

- [ ] **Step 3: Commit**

```bash
git add web/lib/brands/server.ts
git commit -m "feat(brands): server active-brand resolver"
```

---

## Phase 2 — Per-brand Shopify client

### Task 2.1: `clientForBrand` (TDD)

**Files:**
- Modify: `web/lib/shopify-client.ts:290-296`
- Test: `web/lib/__tests__/brands.test.ts` (add a case)

- [ ] **Step 1: Add failing test** (append to `brands.test.ts`)

```ts
import { clientForBrand } from '@/lib/shopify-client'
import { getBrand } from '@/lib/brands'

describe('clientForBrand', () => {
  it('builds a client from the brand env keys', () => {
    process.env.WEAVE_SHOPIFY_STORE = 'weavebyshubhkari.myshopify.com'
    process.env.WEAVE_SHOPIFY_ACCESS_TOKEN = 'shpat_test'
    const c = clientForBrand(getBrand('weave'))
    expect(c).toBeTruthy()
  })

  it('throws a clear error when creds missing', () => {
    delete process.env.SAADAA_SHOPIFY_STORE
    delete process.env.SAADAA_SHOPIFY_ACCESS_TOKEN
    expect(() => clientForBrand(getBrand('saadaa'))).toThrow(/saadaa/)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd web && npx jest lib/__tests__/brands.test.ts -t clientForBrand`
Expected: FAIL — `clientForBrand` not exported.

- [ ] **Step 3: Implement** — replace the bottom of `lib/shopify-client.ts` (current `clientFromEnv`, lines 290-296):

```ts
import type { BrandConfig } from './brands/types'

export function clientForBrand(brand: BrandConfig): ShopifyClient {
  const store   = process.env[brand.shopify.storeEnvKey] ?? ''
  const token   = process.env[brand.shopify.tokenEnvKey] ?? ''
  const version = brand.shopify.apiVersion ?? process.env.SHOPIFY_API_VERSION ?? '2024-10'
  if (!store || !token) {
    throw new Error(`Missing Shopify credentials for brand "${brand.id}" (need ${brand.shopify.storeEnvKey} and ${brand.shopify.tokenEnvKey})`)
  }
  return new ShopifyClient(store, token, version)
}

// Back-compat: default brand client (used only where a brand isn't resolvable).
export function clientFromEnv(): ShopifyClient {
  const { getBrand, DEFAULT_BRAND_ID } = require('./brands') as typeof import('./brands')
  return clientForBrand(getBrand(DEFAULT_BRAND_ID))
}
```
(If `require` is disallowed by lint, instead `import { getBrand, DEFAULT_BRAND_ID } from './brands'` at the top — there is no circular-import issue because `brands/index` imports only types from this file path, not the runtime. Verify with `tsc`.)

- [ ] **Step 4: Run to verify pass**

Run: `cd web && npx jest lib/__tests__/brands.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/shopify-client.ts web/lib/__tests__/brands.test.ts
git commit -m "feat(shopify): clientForBrand + default-brand clientFromEnv"
```

### Task 2.2: Request-scoped brand client helper

**Files:**
- Modify: `web/lib/shopify-client.ts` (add helper; keep server-only out of this file — put the cookie read in `brands/server.ts` to avoid importing `next/headers` into a lib used by tests). Add to `brands/server.ts` instead.

- [ ] **Step 1: Add `shopifyForRequest()` to `web/lib/brands/server.ts`**

Append:
```ts
import { clientForBrand, ShopifyClient } from '@/lib/shopify-client'

const clientCache = new Map<BrandId, ShopifyClient>()

export async function shopifyForRequest(): Promise<ShopifyClient> {
  const id = await getActiveBrandId()
  let c = clientCache.get(id)
  if (!c) { c = clientForBrand(getBrand(id)); clientCache.set(id, c) }
  return c
}
```
Note: the cache is per server process and keyed by brand id, so per-brand Shopify-metadata caches (metafield defs, publications) stay isolated per brand.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add web/lib/brands/server.ts
git commit -m "feat(brands): request-scoped per-brand shopify client"
```

### Task 2.3: Migrate `clientFromEnv()` call sites to the active brand

**Files (replace `const client = clientFromEnv()` with `const client = await shopifyForRequest()` and fix imports):**
- `app/api/shopify/validate/route.ts:60`
- `app/api/shopify/upload-row/route.ts:21` (singleton — see Step 2)
- `app/api/shopify/metafield-defs/route.ts:6`
- `app/api/shopify/check-duplicates/route.ts:13`
- `app/api/shopify/search-products/route.ts:71`
- `app/api/shopify/apply-customer-tags/route.ts:18` (saadaa-only; safe to migrate)
- `app/api/shopify/compute-customer-tags/route.ts:35` (saadaa-only)
- `app/api/shopify/search-customers/route.ts:77,136` (saadaa-only)
- `app/api/shopify/new-color-launch/route.ts:55` (saadaa-only)
- `app/api/shopify/duplicate-products/route.ts:115` (saadaa-only)

- [ ] **Step 1: Apply the canonical edit to each non-singleton site.** Replace import and call:
```ts
// import { clientFromEnv } from '@/lib/shopify-client'   ← remove
import { shopifyForRequest } from '@/lib/brands/server'
// ...
const client = await shopifyForRequest()   // was: clientFromEnv()
```
For `search-customers/route.ts`, both occurrences (lines 77 and 136) become `await shopifyForRequest()`.

- [ ] **Step 2: Migrate the `upload-row` singleton (lines 16-23).** Replace the module-singleton with a per-brand resolution that still caches per process:
```ts
import { shopifyForRequest } from '@/lib/brands/server'
// remove: import { clientFromEnv } from '@/lib/shopify-client'  (keep ShopifyClient import)
// remove the `let _client` block and getClient()
// in POST(), where it currently does `const client = getClient()`:
const client = await shopifyForRequest()
```
The per-brand cache now lives in `shopifyForRequest`, preserving the cross-row caching benefit.

- [ ] **Step 3: Type-check + build**

Run: `cd web && npx tsc --noEmit && npm run build`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add web/app/api/shopify
git commit -m "refactor(shopify): route Shopify calls through active brand"
```

### Task 2.4: Migrate inline-env routes (image tab + theme client) to active brand

**Files:**
- `app/api/shopify/products/route.ts:6-8`
- `app/api/shopify/delete-image/route.ts:9-11`
- `app/api/shopify/reorder-images/route.ts:6-8`
- `app/api/shopify/upload-image/route.ts:9-11`
- `lib/shopify-theme-client.ts:59-61`

- [ ] **Step 1: For each of the four image routes**, replace the inline `process.env.SHOPIFY_*` trio with the active brand's resolved client. These routes build a `fetch` to the Admin API directly; give them the store+token from the brand. Pattern:
```ts
import { getActiveBrand } from '@/lib/brands/server'
// inside the handler, before the fetch:
const brand   = await getActiveBrand()
const store   = process.env[brand.shopify.storeEnvKey] ?? ''
const token   = process.env[brand.shopify.tokenEnvKey] ?? ''
const version = brand.shopify.apiVersion ?? process.env.SHOPIFY_API_VERSION ?? '2024-10'
```
Remove the old `?? '2025-10'` defaults (standardize on `2024-10`).

- [ ] **Step 2: For `lib/shopify-theme-client.ts`**, this is a server lib; change its env-reading factory (lines ~59-61) to accept a `BrandConfig` arg `clientForBrandTheme(brand)` mirroring `clientForBrand`, and update its single caller (find via `grep -rn "shopify-theme-client" web/app web/lib`). If the only caller is a saadaa-only route, it can pass `getBrand('saadaa')`; otherwise pass `await getActiveBrand()`.

- [ ] **Step 3: Type-check + build**

Run: `cd web && npx tsc --noEmit && npm run build`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add web/app/api/shopify web/lib/shopify-theme-client.ts
git commit -m "refactor(shopify): brand-aware image + theme clients"
```

---

## Phase 3 — Theming

### Task 3.1: Brand-scoped CSS tokens

**Files:**
- Modify: `web/app/globals.css`

- [ ] **Step 1: Scope the existing saadaa tokens.** Change the top selectors so saadaa tokens apply by default AND under the saadaa brand:
  - `:root {` → `:root, [data-brand="saadaa"] {`
  - `html.dark {` → `html.dark, html.dark[data-brand="saadaa"] {`
  (Leave all the token VALUES unchanged.)

- [ ] **Step 2: Append the weave light tokens** at the end of the `:root`-level block region:
```css
[data-brand="weave"] {
  --bg-base: #FFFFFF;  --bg-surface: #F5F2EA;  --bg-ecru: #EFEAD9;
  --bg-page-alt: #FAF9F5;  --bg-muted: #F1EEE4;  --bg-white: #FFFFFF;

  --text-primary: #1A1A1A;  --text-primary-hover: #000000;  --text-charcoal: #2A2A28;
  --text-mid: #44433D;  --text-secondary: #5C5B53;  --text-tertiary: #9A9890;  --text-link: #8C2D4A;

  --border-primary: #E8E5DA;  --border-soft: #EFEBE0;  --border-warm: #E8E5DA;
  --border-mid: #DAD6C8;  --border-strong: #BDB98F;

  --accent-yellow: #8C2D4A;   /* brand accent reused under the legacy var name */
  --accent-sand: #BDB98F;  --accent-amber: #C9A45B;  --accent-warm-tint: #F4E9EC;

  --success-text:#4F7C4D; --success-mid:#3D9E6B; --success-bg:#ECF1E9; --success-alt:#4CAF7D;
  --warning-text:#B57514; --warning-mid:#D9922A; --warning-bg:#FAF1DC; --warning-border:#E8C87A;
  --error-text:#C0392B; --error-mid:#C94343; --error-dark:#A03A2C; --error-bg:#FDECEA;
  --info-text:#355C7A; --info-mid:#2C5AB8; --info-link:#3B6FD4; --info-bg:#D6E1F5;

  --accent: var(--accent-yellow);  --accent-soft: rgba(140,45,74,0.10);
}
```

- [ ] **Step 3: Append the weave dark tokens**:
```css
html.dark[data-brand="weave"] {
  --bg-base:#171513; --bg-surface:#221F1D; --bg-ecru:#2A2724; --bg-page-alt:#1C1A18; --bg-muted:#272421; --bg-white:#2C2926;
  --text-primary:#FAF8F5; --text-primary-hover:#FFFFFF; --text-charcoal:#E8E4E0; --text-mid:#C4BEB6; --text-secondary:#B8B0A4; --text-tertiary:#8A8478; --text-link:#D98AA3;
  --border-primary:#3A3632; --border-soft:#2E2A28; --border-warm:#3A3632; --border-mid:#4A4640; --border-strong:#5A5650;
  --accent-yellow:#C0476A; --accent-sand:#CFCBA0; --accent-amber:#D8B86E; --accent-warm-tint: rgba(192,71,106,0.16);
  --accent: var(--accent-yellow); --accent-soft: rgba(192,71,106,0.18);
}
```
(Status colors inherit from `html.dark`; only brand-specific ones are overridden.)

- [ ] **Step 4: Verify CSS compiles in build** (done in Task 3.2). Commit:
```bash
git add web/app/globals.css
git commit -m "feat(theme): brand-scoped css tokens (saadaa + weave)"
```

### Task 3.2: Set `data-brand` on `<html>` (server)

**Files:**
- Modify: `web/app/layout.tsx:11`

- [ ] **Step 1: Make the root layout async and read the active brand.** Replace the component:
```tsx
import { getActiveBrandId } from '@/lib/brands/server'
// ...
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const brandId = await getActiveBrandId()
  return (
    <html lang="en" className="h-full antialiased" data-brand={brandId}>
      {/* head + body unchanged */}
```
(Keep the existing dark-mode inline `<script>` and `<body>` exactly as-is.)

- [ ] **Step 2: Build + run, confirm no flash and tokens apply**

Run: `cd web && npm run build && npm run dev`
Manual: load `/dashboard` (default brand saadaa) → `<html data-brand="saadaa">`, yellow accent. (Weave verified after the switcher exists.)

- [ ] **Step 3: Commit**

```bash
git add web/app/layout.tsx
git commit -m "feat(theme): apply data-brand from active brand"
```

### Task 3.3: Brand-driven header logo/label

**Files:**
- Modify: `web/components/AppHeader.tsx`

- [ ] **Step 1: Replace the hardcoded `S` logo + title with brand values.** `AppHeader` is a client component; it will read brand from `useBrand()` (added in Phase 4 Task 4.2). For now accept an optional `brand` prop and use it:
```tsx
import { useBrand } from '@/context/brand'
// inside component:
const brand = useBrand()
// logo badge text: {brand.logoLetter}   (was hardcoded "S")
// title:           {brand.label}        (replace the `title` prop usage)
// subtitle:        {brand.subtitle}
```
Keep the `RoleBadge` and layout. The accent (`var(--accent-yellow)`) now resolves per brand automatically via CSS, so no color change needed.

- [ ] **Step 2: This compiles only after `context/brand.tsx` exists (Task 4.2).** Defer build verification to Task 4.3. Commit:
```bash
git add web/components/AppHeader.tsx
git commit -m "feat(header): brand-driven logo + title"
```

---

## Phase 4 — Brand switcher + per-brand nav

### Task 4.1: `/api/brand` route (set cookie, admin-only)

**Files:**
- Create: `web/app/api/brand/route.ts`

- [ ] **Step 1: Implement**

```ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { resolveBrandId } from '@/lib/brands'
import { BRAND_COOKIE } from '@/lib/brands/server'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const { brandId } = await req.json() as { brandId?: string }
  const resolved = resolveBrandId(brandId)
  const res = NextResponse.json({ ok: true, brandId: resolved })
  res.cookies.set(BRAND_COOKIE, resolved, {
    httpOnly: true, sameSite: 'lax', path: '/',
    secure: process.env.NODE_ENV === 'production',
  })
  return res
}
```

- [ ] **Step 2: Build**

Run: `cd web && npm run build`
Expected: route compiles.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/brand/route.ts
git commit -m "feat(brands): admin-only brand switch endpoint"
```

### Task 4.2: Client `BrandProvider` + `BrandSwitcher`

**Files:**
- Create: `web/context/brand.tsx`
- Create: `web/components/BrandSwitcher.tsx`

- [ ] **Step 1: Write the client context** (seeded by server with a `PublicBrand`)

```tsx
'use client'
import { createContext, useContext, ReactNode } from 'react'
import type { PublicBrand } from '@/lib/brands/types'

const Ctx = createContext<PublicBrand | null>(null)

export function BrandProvider({ value, children }: { value: PublicBrand; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useBrand(): PublicBrand {
  const b = useContext(Ctx)
  if (!b) throw new Error('useBrand must be inside BrandProvider')
  return b
}
```

- [ ] **Step 2: Write the switcher** (admin-only; `allowed` brands passed from server)

```tsx
'use client'
import { useState } from 'react'
import { useBrand } from '@/context/brand'
import type { PublicBrand } from '@/lib/brands/types'

export default function BrandSwitcher({ allowed }: { allowed: { id: string; label: string }[] }) {
  const current = useBrand()
  const [busy, setBusy] = useState(false)
  if (allowed.length <= 1) return null

  async function switchTo(id: string) {
    if (id === current.id || busy) return
    setBusy(true)
    await fetch('/api/brand', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brandId: id }),
    })
    window.location.reload()
  }

  return (
    <select
      aria-label="Active brand"
      value={current.id}
      disabled={busy}
      onChange={e => switchTo(e.target.value)}
      className="text-xs font-semibold rounded-lg px-2 py-1.5 border cursor-pointer"
      style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)', borderColor: 'var(--border-primary)' }}
    >
      {allowed.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
    </select>
  )
}
```

- [ ] **Step 3: Commit**

```bash
git add web/context/brand.tsx web/components/BrandSwitcher.tsx
git commit -m "feat(brands): client brand context + switcher"
```

### Task 4.3: Wire provider + switcher + brand-aware nav

**Files:**
- Modify: `web/components/NavLinks.tsx`
- Modify: `web/components/AppHeader.tsx`
- Modify: each page that renders `AppHeader`: `app/dashboard/page.tsx`, `app/graphic/page.tsx`, `app/admin/page.tsx`, `app/duplicate/page.tsx`, `app/customer-tagger/page.tsx` (and their `layout.tsx` if they wrap providers).

- [ ] **Step 1: NavLinks — filter by brand features.** Add `featureFlags` to props and gate each link. Replace the `links` array + `visible`:
```tsx
import { useBrand } from '@/context/brand'
// inside component:
const brand = useBrand()
const links = [
  { href: '/dashboard',       label: 'Upload',             id: 'dashboard',       roles: ['admin','uploader'], feat: brand.features.upload },
  { href: '/duplicate',       label: 'Product Duplicator', id: 'duplicate',       roles: ['admin','uploader'], feat: brand.features.duplicate },
  { href: '/customer-tagger', label: 'Customer Tagger',    id: 'customer-tagger', roles: ['admin'],            feat: brand.features.customerTagger },
  { href: '/graphic',         label: 'Images',             id: 'graphic',         roles: ['admin','graphic'],  feat: brand.features.graphic },
  { href: '/admin',           label: 'Admin',              id: 'admin',            roles: ['admin'],            feat: brand.features.admin },
] as const
const visible = links.filter(l => l.feat && l.roles.includes(role))
```
(Keep the rest of NavLinks — mobile menu etc. — unchanged.)

- [ ] **Step 2: AppHeader — render the switcher.** Add a prop `allowedBrands: { id: string; label: string }[]` and render `<BrandSwitcher allowed={allowedBrands} />` next to `ThemeToggle` (only meaningful for admins; the component self-hides when `allowed.length <= 1`). Import `BrandSwitcher`.

- [ ] **Step 3: Seed the provider + pass allowed brands from each page (server).** In each page that renders `AppHeader`, compute server-side and wrap. Example for `app/dashboard/page.tsx` (apply the same wrapping pattern to the other four pages):
```tsx
import { getActiveBrand, getActiveBrandId } from '@/lib/brands/server'
import { publicBrand, listBrands } from '@/lib/brands'
import { BrandProvider } from '@/context/brand'
import { getSessionUser } from '@/lib/auth'
// ...
const brand = await getActiveBrand()
const user  = await getSessionUser()
const allowed = user?.role === 'admin'
  ? listBrands()
      .filter(b => !user.brands || user.brands.includes(b.id))   // see Task 4.4
      .map(b => ({ id: b.id, label: b.label }))
  : []
// wrap the rendered tree:
<BrandProvider value={publicBrand(brand)}>
  <AppHeader title={brand.label} subtitle={brand.subtitle} user={...} current="dashboard" allowedBrands={allowed} />
  {/* existing page body */}
</BrandProvider>
```
Pages that gate a disabled feature for the active brand (e.g. `/duplicate` under weave) should redirect to `/dashboard` when `!brand.features.<feature>`:
```tsx
import { redirect } from 'next/navigation'
if (!brand.features.duplicate) redirect('/dashboard')
```
Add the analogous guard to `/customer-tagger` (`customerTagger`).

- [ ] **Step 4: Type-check + build + manual smoke**

Run: `cd web && npx tsc --noEmit && npm run build && npm run dev`
Manual: as admin, switch to Weave → burgundy theme, nav shows only Upload/Images/Admin, `<html data-brand="weave">`. Switch back to Saadaa → yellow, all five tabs. Visiting `/duplicate` under Weave redirects to `/dashboard`.

- [ ] **Step 5: Commit**

```bash
git add web/components/NavLinks.tsx web/components/AppHeader.tsx web/app
git commit -m "feat(brands): brand provider, switcher in header, per-brand nav + guards"
```

### Task 4.4: Per-user allowed brands (optional `brands` field)

**Files:**
- Modify: `web/lib/auth.ts:6-14`

- [ ] **Step 1: Extend the auth types** so `AuthUser`/`UserRecord` carry an optional brand allowlist:
```ts
export interface AuthUser {
  email: string
  name: string
  role: UserRole
  brands?: BrandId[]   // import type { BrandId } from '@/lib/brands/types'
}
```
`getUsers()` already JSON-parses `USERS`; no change needed. `signToken` spreads the payload, so `brands` flows into the JWT automatically.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: no errors (the page code from Task 4.3 references `user.brands`).

- [ ] **Step 3: Commit**

```bash
git add web/lib/auth.ts
git commit -m "feat(auth): optional per-user brand allowlist"
```

---

## Phase 5 — Variants, SKU, description (per brand)

### Task 5.1: Generalize the payload builder (TDD)

**Files:**
- Modify: `web/lib/product-payload.ts`
- Test: `web/lib/__tests__/product-payload.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { buildProductPayload } from '@/lib/product-payload'
import { getBrand } from '@/lib/brands'
import type { ProductRow } from '@/context/wizard'

const saadaa = getBrand('saadaa')
const weave  = getBrand('weave')

describe('buildProductPayload — saadaa single option (parity)', () => {
  it('builds one variant per size with the generated sku map', () => {
    const row: ProductRow = {
      product_name: 'Tee', option_name: 'Size', option_values: 'S,M',
      base_price: '999',
    }
    const p = buildProductPayload(row, 'Tops', ['tag'], saadaa, { S: 'SD_S', M: 'SD_M' })
    expect(p.options).toEqual([{ name: 'Size', values: ['S', 'M'] }])
    expect(p.variants.map(v => v.sku)).toEqual(['SD_S', 'SD_M'])
    expect(p.variants[0].option1).toBe('S')
    expect(p.variants[0].option2).toBeUndefined()
  })
})

describe('buildProductPayload — weave size+fabric, manual single sku', () => {
  const row: ProductRow = {
    product_name: 'Kaftan',
    option1_name: 'Size', option1_values: 'XS,S,M',
    option2_name: 'Fabric', option2_values: 'Cotton Flex',
    base_price: '1399', sku: 'WE-WB-007-WHITE',
    description: 'Simply cotton.',
  }
  const p = buildProductPayload(row, 'Dresses', ['kaftan'], weave, {})

  it('creates the Size × Fabric matrix', () => {
    expect(p.options).toEqual([
      { name: 'Size', values: ['XS', 'S', 'M'] },
      { name: 'Fabric', values: ['Cotton Flex'] },
    ])
    expect(p.variants).toHaveLength(3)
    expect(p.variants.map(v => [v.option1, v.option2])).toEqual([
      ['XS', 'Cotton Flex'], ['S', 'Cotton Flex'], ['M', 'Cotton Flex'],
    ])
  })

  it('applies the SAME manual sku to every variant (no size suffix)', () => {
    expect(p.variants.every(v => v.sku === 'WE-WB-007-WHITE')).toBe(true)
  })

  it('appends the weave description footer', () => {
    expect(p.body_html).toContain('Simply cotton.')
    expect(p.body_html).toContain('+91-9660120003')
    expect(p.body_html).toContain('weavebyshubhkari@gmail.com')
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd web && npx jest lib/__tests__/product-payload.test.ts`
Expected: FAIL — `buildProductPayload` signature mismatch / no option2.

- [ ] **Step 3: Implement.** Update `lib/product-payload.ts`:
  1. Extend `Variant` with `option2?: string`.
  2. Change the signature to `buildProductPayload(row, suggestedCategory, enrichedTags, brand: BrandConfig, generatedSkuMap?: Record<string,string>)`.
  3. Read options brand-aware:
```ts
import type { BrandConfig } from './brands/types'

function readOptions(row: ProductRow, brand: BrandConfig) {
  if (brand.variants === 'size+fabric') {
    const o1 = { name: safeStr(row.option1_name, 'Size'),   values: splitVals(row.option1_values) }
    const o2 = { name: safeStr(row.option2_name, 'Fabric'), values: splitVals(row.option2_values) }
    return [o1, o2].filter(o => o.values.length > 0)
  }
  const o1 = { name: safeStr(row.option_name, 'Size'), values: splitVals(row.option_values) }
  return o1.values.length ? [o1] : []
}
function splitVals(s?: string) { return safeStr(s) ? safeStr(s).split(',').map(v => v.trim()).filter(Boolean) : [] }
```
  4. Build the cartesian matrix. `option1` drives weight/price maps (keyed by size). SKU: manual brands apply `row.sku` verbatim to every variant; auto brands use `generatedSkuMap`/`parseSkuMap`:
```ts
const opts = readOptions(row, brand)
const sizeVals = opts[0]?.values ?? []
const fabricVals = opts[1]?.values ?? ['']
const weightMap = parseWeightMap(weightsRaw)
const priceMap  = parsePriceMap(priceRaw, sizeVals)
const capMap    = capRaw ? parsePriceMap(capRaw, sizeVals) : {}
const skuMap: Record<string,string> = brand.sku === 'manual'
  ? {}                                            // manual: same sku for all (handled below)
  : (skuRaw ? parseSkuMap(skuRaw, sizeVals) : generatedSkuMap ?? {})

const variants: Variant[] = []
if (sizeVals.length) {
  for (const size of sizeVals) {
    for (const fabric of fabricVals) {
      const v: Variant = {
        option1: size,
        sku: brand.sku === 'manual' ? skuRaw : (skuMap[size] ?? ''),
        weight: toGrams(weightMap[size] ?? 0), weight_unit: 'g',
        inventory_management: 'shopify', inventory_policy: 'deny',
      }
      if (opts.length > 1 && fabric) v.option2 = fabric
      if (priceMap[size]) v.price = priceMap[size]
      if (capMap[size]) v.compare_at_price = capMap[size]
      variants.push(v)
    }
  }
} else {
  // single default variant (unchanged behavior)
}
```
  5. `payload.options = opts.map(o => ({ name: o.name, values: o.values }))` when `opts.length`.
  6. Description footer:
```ts
let body = plaintextToHtml(description)
if (brand.descriptionFooter) body += brand.descriptionFooter
// payload.body_html = body
```

- [ ] **Step 4: Run to verify pass**

Run: `cd web && npx jest lib/__tests__/product-payload.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Run the full jest suite** (ensure saadaa sku-generator tests still pass)

Run: `cd web && npx jest`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/lib/product-payload.ts web/lib/__tests__/product-payload.test.ts
git commit -m "feat(payload): 1-2 option matrix, manual sku, brand footer"
```

### Task 5.2: Pass brand into upload-row

**Files:**
- Modify: `web/app/api/shopify/upload-row/route.ts:43`

- [ ] **Step 1: Resolve brand and pass it to the builder.** Near the top of `POST` (after `shopifyForRequest`), add `const brand = await getActiveBrand()`. Change the build call:
```ts
import { getActiveBrand } from '@/lib/brands/server'
// ...
payload = buildProductPayload(row, suggestedCategory, enrichedTags, brand, generatedSkuMap ?? {})
```

- [ ] **Step 2: Build**

Run: `cd web && npm run build`
Expected: success.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/shopify/upload-row/route.ts
git commit -m "feat(upload): brand-aware payload build"
```

### Task 5.3: Brand-aware validation

**Files:**
- Modify: `web/app/api/shopify/validate/route.ts`

- [ ] **Step 1: Make `validateRow` + the SKU-precompute brand-aware.** Resolve brand once in `POST` (`const brand = await getActiveBrand()`), pass to `validateRow(row, i, client, brand)`. In `validateRow`:
  - For `brand.variants === 'size+fabric'`, read `option1_values` (sizes) for the weight/size checks instead of `option_values`; require `option1_values` non-empty when the product has variants.
  - For `brand.sku === 'manual'`: require `row.sku?.trim()` to be non-empty → else push issue `'sku is required (manual SKU brand)'`. Do NOT call `generateSkus`.
  - For `brand.sku === 'auto'`: keep the existing `generateSkus` validation.
```ts
const sizeVals = (brand.variants === 'size+fabric' ? row.option1_values : row.option_values)?.trim()
// weight check uses sizeVals
if (brand.sku === 'manual') {
  if (!row.sku?.trim()) issues.push('sku is required (manual SKU brand)')
} else if (sizeVals && !row.sku?.trim()) {
  const values = sizeVals.split(',').map(v => v.trim()).filter(Boolean)
  const result = generateSkus({ tags: row.tags ?? '', optionValues: values, colorName: resolveColorName(row) })
  if (result.error) issues.push(`SKU auto-generation failed: ${result.error}`)
}
```
  - In the `generatedSkus` precompute block (lines 71-82), skip entirely when `brand.sku === 'manual'` (no auto SKUs to generate).

- [ ] **Step 2: Build**

Run: `cd web && npm run build`
Expected: success.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/shopify/validate/route.ts
git commit -m "feat(validate): brand-aware SKU + variant rules"
```

### Task 5.4: Results admin links use active brand store

**Files:**
- Modify: `web/components/steps/StepResults.tsx:27-32`

- [ ] **Step 1: Replace the build-time `NEXT_PUBLIC_SHOPIFY_STORE`** with the runtime brand store from context:
```tsx
import { useBrand } from '@/context/brand'
// inside StepResults():
const brand = useBrand()
function adminLink(shopifyId?: string) {
  if (!shopifyId || !brand.storeDomain) return null
  return `https://${brand.storeDomain}/admin/products/${shopifyId}`
}
```
Remove the module-level `SHOPIFY_STORE` const and the standalone `adminLink` function (move it inside the component as above).

- [ ] **Step 2: Build**

Run: `cd web && npm run build`
Expected: success. (Confirms StepResults is within `BrandProvider` — it is, via the dashboard page wrap from Task 4.3.)

- [ ] **Step 3: Commit**

```bash
git add web/components/steps/StepResults.tsx
git commit -m "feat(results): brand-aware Shopify admin links"
```

---

## Phase 6 — Audit sheet + email gating

### Task 6.1: Per-brand audit sheet id

**Files:**
- Modify: `web/lib/change-log.ts:21-29`
- Modify: `web/app/api/sheets/route.ts:35`
- Callers of `logChange` (find: `grep -rn "logChange(" web/app`)

- [ ] **Step 1: `logChange` takes an explicit `sheetId`.** Change the signature + the sheet-id source:
```ts
export async function logChange(userName: string, role: string, action: string, details: string, sheetId?: string): Promise<void> {
  const creds = await loadCredentials()
  const id = sheetId ?? process.env.GOOGLE_SHEET_ID
  if (!creds || !id) return
  // ...use `id` everywhere `sheetId` was previously `process.env.GOOGLE_SHEET_ID`
}
```

- [ ] **Step 2: Update every `logChange(...)` caller to pass the active brand's sheet id.** In each route that calls it (server context), add:
```ts
import { getActiveBrand } from '@/lib/brands/server'
const brand = await getActiveBrand()
const sheetId = process.env[brand.sheets.sheetIdEnvKey]
logChange(caller.name, caller.role, '...', '...', sheetId)
```
Apply to `app/api/notify/upload-complete/route.ts:48` and the saadaa-only duplicate routes that log (`duplicate-products`, `new-color-launch`, `duplicate-batches`, `duplicate-batch-content` — grep to confirm exact lines).

- [ ] **Step 3: `sheets/route.ts` uses the brand sheet id + brand store.** Replace line 35 and line 54:
```ts
import { getActiveBrand } from '@/lib/brands/server'
const brand = await getActiveBrand()
const sheetId     = process.env[brand.sheets.sheetIdEnvKey]
const storeDomain = process.env[brand.shopify.storeEnvKey] ?? ''
```
(Gate logging entirely when `!brand.features.sheetsLog`: early-return `{ skipped: true, reason: 'sheets disabled for brand' }`.)

- [ ] **Step 4: Build**

Run: `cd web && npm run build`
Expected: success.

- [ ] **Step 5: Commit**

```bash
git add web/lib/change-log.ts web/app/api/sheets/route.ts web/app/api/notify web/app/api/shopify
git commit -m "feat(audit): per-brand sheet id + sheets feature gate"
```

### Task 6.2: Gate email notifications by brand

**Files:**
- Modify: `web/app/api/notify/upload-complete/route.ts`
- Modify: `web/components/steps/StepResults.tsx:46-68` (skip the call when disabled)

- [ ] **Step 1: Server guard.** In `notify/upload-complete/route.ts`, after resolving the brand, skip email when disabled (still log to the sheet):
```ts
const brand = await getActiveBrand()
const sheetId = process.env[brand.sheets.sheetIdEnvKey]
logChange(caller.name, caller.role, 'Product Upload', `${success}/${total} products uploaded (${partial} partial, ${error} failed)`, sheetId)
if (!brand.features.emailNotifications) {
  return NextResponse.json({ ok: true, emailSkipped: true })
}
const store = process.env[brand.shopify.storeEnvKey] ?? ''   // was process.env.SHOPIFY_STORE
// ...existing sendEmail block...
```

- [ ] **Step 2: Client guard.** In `StepResults.tsx`, only POST to notify when the brand allows email — but the sheet log + changelog still need the call. Keep the POST (server decides email), so no client change is strictly required. (Leave the client call as-is; the server now no-ops the email for weave.) Confirm by reading the effect: it always posts; server handles gating. No edit needed — note this in the commit.

- [ ] **Step 3: Build**

Run: `cd web && npm run build`
Expected: success.

- [ ] **Step 4: Commit**

```bash
git add web/app/api/notify/upload-complete/route.ts
git commit -m "feat(notify): gate email by brand, brand-aware store + sheet"
```

---

## Phase 7 — Python template + metafield tooling

### Task 7.1: Brand-parameterized template generator

**Files:**
- Modify: `create_template.py`

- [ ] **Step 1: Add a `--brand` arg and per-brand column sets.** Wrap the existing saadaa COLUMNS as `COLUMNS_SAADAA` (unchanged) and add `COLUMNS_WEAVE`:
```python
import argparse

COLUMNS_WEAVE = [
    ("product_name",    28, "Required. Product title."),
    ("description",     40, "Body text/HTML. Footer auto-appended at upload."),
    ("tags",            30, "Comma-separated, e.g. summer sorbet, kaftan"),
    ("product_type",    20, "e.g. Summer Sorbet"),
    ("vendor",          20, "We'ave By Shubhkari"),
    ("option1_name",    14, "First option label. Use: Size"),
    ("option1_values",  28, "e.g. XS,S,M,L,XL,XXL  or  Free-Size"),
    ("option2_name",    14, "Second option label. Use: Fabric"),
    ("option2_values",  24, "e.g. 100% Cotton  or  Cotton Flex"),
    ("variant_weights", 42, "Grams per size, e.g. XS:200,S:210 (decimals auto-convert from kg)."),
    ("base_price",      16, "Selling price. Single 1399 or per-size XS:1399,M:1499."),
    ("compare_at_price",20, "Optional MSRP."),
    ("meta_description",50, "SEO description (~160 chars)."),
    ("sku",             22, "One SKU per product, applied to every size, e.g. WE-WB-007-WHITE."),
    # metafield columns appended from metafield_definitions_weave.json (Task 7.3)
]

BRANDS = {
    "saadaa": {"columns": COLUMNS_SAADAA, "out": "products_template_saadaa.xlsx"},
    "weave":  {"columns": COLUMNS_WEAVE,  "out": "products_template_weave.xlsx"},
}
```
Refactor `create_template()` to accept `columns` + `output_file`; parse `--brand` (default `saadaa`) in `__main__`.

- [ ] **Step 2: Run for both brands**

Run: `python create_template.py --brand saadaa && python create_template.py --brand weave`
Expected: `products_template_saadaa.xlsx` and `products_template_weave.xlsx` created; opening weave shows the Size/Fabric/sku columns.

- [ ] **Step 3: Commit**

```bash
git add create_template.py products_template_weave.xlsx products_template_saadaa.xlsx
git commit -m "feat(template): brand-parameterized excel templates"
```

### Task 7.2: Brand-parameterized metafield fetcher

**Files:**
- Modify: `fetch_metafields.py`

- [ ] **Step 1: Add `--brand` and per-brand env + output.** Read the brand's store/token env (`WEAVE_SHOPIFY_STORE`/`WEAVE_SHOPIFY_ACCESS_TOKEN` for weave, `SAADAA_*` for saadaa) and write `metafield_definitions_<brand>.json`. Keep the existing fetch logic; only the credentials source + output path become brand-driven via `argparse`.

- [ ] **Step 2: Verify saadaa still works** (weave needs the token first)

Run: `python fetch_metafields.py --brand saadaa`
Expected: `metafield_definitions_saadaa.json` written (uses `SAADAA_*`).

- [ ] **Step 3: Commit**

```bash
git add fetch_metafields.py metafield_definitions_saadaa.json
git commit -m "feat(metafields): brand-parameterized fetcher"
```

### Task 7.3: (Post-token) Discover weave metafields → finalize weave template + config

**Files:**
- Create: `metafield_definitions_weave.json`
- Modify: `create_template.py` (`COLUMNS_WEAVE` metafield columns)

- [ ] **Step 1: After the user adds `WEAVE_SHOPIFY_ACCESS_TOKEN`**, fetch:
Run: `python fetch_metafields.py --brand weave`
Expected: `metafield_definitions_weave.json` lists the weave store's PRODUCT metafield definitions.

- [ ] **Step 2: Append `metafield_<ns>.<key>` columns to `COLUMNS_WEAVE`** for each PRODUCT-owner definition in the json (e.g. Washing Care, Size chart, Color swatch, Return & Exchange, Shipping Information, Related products as observed in the store). Regenerate: `python create_template.py --brand weave`.

- [ ] **Step 3: Commit**

```bash
git add metafield_definitions_weave.json create_template.py products_template_weave.xlsx
git commit -m "feat(weave): finalize metafield columns from live store"
```

---

## Phase 8 — Verify + push

### Task 8.1: Full verification

- [ ] **Step 1: Tests + build**

Run: `cd web && npx jest && npm run build`
Expected: all tests pass; production build succeeds.

- [ ] **Step 2: Manual smoke per brand (dev)**

Run: `cd web && npm run dev`. As admin:
- Saadaa: upload a 1-row Excel (draft) — variants single-Size, auto SKU, no footer, email sent, logged to saadaa sheet.
- Switch to Weave: theme burgundy, 3 tabs; upload a 1-row weave Excel — Size×Fabric variants, identical manual SKU on all, footer appended, NO email, logged to weave sheet.
- (Any real Shopify write requires explicit user confirmation per project rule.)

### Task 8.2: README + docs polish

- [ ] **Step 1: Expand `README.md`** with brand switcher usage, env keys, per-brand template/fetch commands. Commit:
```bash
git add README.md
git commit -m "docs: multi-brand usage"
```

### Task 8.3: Push (only on explicit user instruction)

- [ ] **Step 1: When the user says "push to devesh"**, add the remote (once) and push:
```bash
git -C ~/Documents/Product-Lister-for-Shopify remote add origin https://github.com/devesh1702/Product-Lister-for-Shopify.git 2>/dev/null || true
git -C ~/Documents/Product-Lister-for-Shopify push -u origin main
```
- [ ] **Step 2: Companion rule** — check the standalone saadaa tool for changes; push to the saadaa repo ONLY if it changed. The saadaa folder is not modified by this plan, so normally there is nothing to push. NEVER push weave files to the saadaa repo.

---

## Self-Review

**Spec coverage:** §1 brands→Tasks 1.2/1.3; §2 repo/git→Phase 0 + 8.3; §3 registry→Phase 1; §4 creds/env→Phase 2 + 0.3; §5 switcher/nav→Phase 4; §6 theming→Phase 3; §7 variants/SKU/desc→Phase 5; §8 templates/metafields→Phase 7; §9 feature flags (email off, sheets per brand)→Tasks 6.1/6.2 + configs; security (tokens server-only)→Task 4.1/2.x. All spec sections mapped.

**Placeholder scan:** No "TBD/handle edge cases" left; the only intentionally deferred work is Task 7.3 (weave metafield columns), which is blocked on the user's token and explicitly flagged.

**Type consistency:** `BrandConfig`/`BrandId`/`PublicBrand` used consistently; `buildProductPayload(row, suggestedCategory, enrichedTags, brand, generatedSkuMap?)` signature matches its caller in Task 5.2; `logChange(..., sheetId?)` matches callers in 6.1/6.2; `shopifyForRequest()`/`getActiveBrand()`/`getActiveBrandId()` names consistent across phases; `useBrand()` returns `PublicBrand` consumed by AppHeader/NavLinks/StepResults.
