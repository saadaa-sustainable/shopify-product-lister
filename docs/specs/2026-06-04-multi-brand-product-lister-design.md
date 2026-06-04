# Multi-Brand Product Lister — Design Spec

**Date:** 2026-06-04
**Status:** Approved (design), pending spec review
**Repo:** `github.com/devesh1702/Product-Lister-for-Shopify` (private)
**Local:** `~/Documents/Product-Lister-for-Shopify`

---

## 1. Overview

A Shopify bulk product uploader that serves **multiple brands** from one codebase, with an in-app
brand switcher. Forked and generalized from the existing single-brand SAADAA tool
(`~/Documents/shopify-product-lister`, repo `saadaa-sustainable/shopify-product-lister`), which
remains untouched and independent.

Brands at launch:
- **Saadaa** — parity with the current tool (warm-ecru/yellow theme, single `Size` option, auto SKU
  from SD/SM/SU tag prefix, all five feature tabs, email notifications on).
- **Weave** (We'ave By Shubhkari) — burgundy/sage theme, two variant options (`Size` + `Fabric`),
  manual single SKU per product, three feature tabs (Upload, Images, Admin), email notifications off.

### Goals
- One codebase, N brands, isolated per-brand config (theme, Shopify creds, SKU logic, variants,
  template, metafields, features, audit sheet).
- Admin switches the active brand in the header; the whole app (theme + Shopify target + nav) follows.
- Adding a future brand = adding one config file + env keys, no core rewrites.
- Zero impact on the existing saadaa repo/tool.

### Non-goals
- Migrating the standalone saadaa tool away from its own repo (it keeps running independently).
- Real-time multi-brand operations in a single request (one active brand per request, via cookie).
- Customer-facing storefront changes.

---

## 2. Repo, location, git

- New folder `~/Documents/Product-Lister-for-Shopify`, **own `.git`**, remote
  `github.com/devesh1702/Product-Lister-for-Shopify`.
- Seeded by copying the current saadaa `web/` app + python tooling (`create_template.py`,
  `fetch_metafields.py`), then refactoring brand-specific parts behind a brand registry.
- The saadaa folder and repo are never modified by this project.

### Push workflow (memory rule)
- **"push to devesh"** → commit + push this repo. Additionally, if the standalone saadaa tool
  (`~/Documents/shopify-product-lister`) has uncommitted/unpushed changes from the work, push those to
  the saadaa repo at the same time; if the saadaa tool has no changes, do not push to saadaa.
- **"push to saadaa"** → saadaa brand tool / saadaa repo only.
- **Never** push weave (or any non-saadaa brand) files to the saadaa repo.

---

## 3. Brand registry — core abstraction

```
web/lib/brands/
  types.ts      # BrandConfig interface + supporting types
  saadaa.ts     # Saadaa config (parity with current tool)
  weave.ts      # Weave config
  index.ts      # BRANDS registry, getActiveBrand(req/cookie), listBrands(), DEFAULT_BRAND
```

### BrandConfig (schema)

```ts
interface BrandConfig {
  id: 'saadaa' | 'weave'          // stable key, used in cookie + env prefix
  label: string                   // display name in switcher, e.g. "We'ave By Shubhkari"
  currency: string                // display only, e.g. 'INR'

  shopify: {
    storeEnvKey: string           // e.g. 'WEAVE_SHOPIFY_STORE'
    tokenEnvKey: string           // e.g. 'WEAVE_SHOPIFY_ACCESS_TOKEN'
    apiVersion?: string           // default '2024-10'
  }

  theme: BrandTheme               // CSS custom-property values, light + dark (see §6)

  variants: 'single' | 'size+fabric'   // option structure for the Excel/payload (see §7)

  sku: 'auto' | 'manual'          // auto = SD/SM/SU+color+size; manual = sku column (see §7)

  descriptionFooter?: string      // HTML appended to every product body (weave only) (see §7)

  metafieldNamespace: string      // 'custom' (both brands today)

  features: {                     // per-brand feature flags / enabled tabs
    upload: boolean
    duplicate: boolean
    customerTagger: boolean
    graphic: boolean              // image uploader tab
    admin: boolean
    aiTags: boolean               // Anthropic tag enrichment
    sheetsLog: boolean            // Google Sheets audit log
    emailNotifications: boolean   // upload-complete email
  }

  sheets?: {                      // audit log target (entirely separate spreadsheet per brand)
    sheetIdEnvKey: string         // e.g. 'WEAVE_GOOGLE_SHEET_ID'
    credentialsPathEnvKey?: string// optional per-brand service account; falls back to shared
    worksheetEnvKey?: string
  }
}
```

### Active brand resolution
- Cookie `brand` (set by the admin switcher). If absent/invalid → `DEFAULT_BRAND = 'saadaa'`.
- **Server:** every API route reads the `brand` cookie and resolves the active `BrandConfig`.
  `clientForBrand(brand)` builds a `ShopifyClient` from `brand.shopify` env keys.
- **Client:** the active brand id is exposed to the document (`data-brand` attr on `<html>`); theme
  CSS variables are scoped per brand (see §6).

---

## 4. Per-brand Shopify credentials (env)

```
# Saadaa
SAADAA_SHOPIFY_STORE=saadaa-design.myshopify.com
SAADAA_SHOPIFY_ACCESS_TOKEN=shpat_...
# Weave  (user adds the token)
WEAVE_SHOPIFY_STORE=weavebyshubhkari.myshopify.com
WEAVE_SHOPIFY_ACCESS_TOKEN=shpat_...

SHOPIFY_API_VERSION=2024-10            # shared default

# Auth (shared)
AUTH_SECRET=...
USERS=[{"email":"...","name":"...","role":"admin","password":"...","brands":["saadaa","weave"]}]

# AI enrichment (shared)
ANTHROPIC_API_KEY=...

# Audit sheets — separate spreadsheet per brand
GOOGLE_SHEETS_CREDENTIALS_PATH=service_account.json   # shared default
SAADAA_GOOGLE_SHEET_ID=...
WEAVE_GOOGLE_SHEET_ID=...                              # different spreadsheet entirely
```

- `clientForBrand(brandId)` replaces the old `clientFromEnv()`. A thin `clientFromEnv()` may remain,
  mapped to the default brand, for any non-brand-scoped call.
- Required Shopify scopes per store (unchanged): `read_products`, `write_products`,
  `read_metaobjects`, `read_publications`, `write_publications`.

### Security
- Tokens live only in server env (never shipped to client). Brand switch sends only the brand id; the
  server maps id → that brand's token. An admin switching brands can write to that brand's live store —
  the existing "confirm before any Shopify write" rule applies per brand.

---

## 5. Brand switcher + per-brand navigation

- Header gets a `[Brand ▾]` dropdown, **visible to admins only**. Selecting a brand:
  1. POSTs to `/api/brand` which sets the `brand` cookie (httpOnly, lax, session-scoped).
  2. Triggers a reload so server components + theme pick up the new brand.
- Non-admin users are pinned to the brand(s) allowed by their `USERS.brands` list (defaults to all if
  unset, preserving current behavior).
- `NavLinks` filters tabs by `activeBrand.features`:
  - **Saadaa:** Upload, Product Duplicator, Customer Tagger, Images, Admin.
  - **Weave:** Upload, Images, Admin.

---

## 6. Theming (per-brand)

- `globals.css` keeps the CSS-variable system. Brand themes are scoped:
  - `:root` / `[data-brand="saadaa"]` → saadaa tokens (current warm-ecru/yellow, unchanged).
  - `[data-brand="weave"]` → weave tokens. Dark mode under `html.dark[data-brand="weave"]`.
- `<html>` gets `data-brand={activeBrand.id}` (set server-side from the cookie) so there is no flash.
- **Weave palette (light):**
  | Token | Hex |
  |---|---|
  | `--accent` (brand burgundy) | `#8C2D4A` |
  | `--accent-strong` (near-black) | `#1A1A1A` |
  | `--accent-2` (sage) | `#BDB98F` |
  | `--accent-warm-tint` (sage cream) | `#E7E3C7` |
  | `--bg-base` / `--bg-page` | `#FFFFFF` / `#FAF9F5` |
  | `--bg-surface` | `#F5F2EA` |
  | `--text-primary` | `#1A1A1A` |
  | `--text-secondary` / `--text-tertiary` | `#5C5B53` / `#9A9890` |
  | `--border-primary` | `#E8E5DA` |
  - CTA buttons: burgundy `#8C2D4A` fill, white text (dark-mode brighten to ~`#C0476A`).
  - Dark mode: deep neutral bg (`#171513`-ish), brightened burgundy + sage, mirroring saadaa's
    dark-mode structure.

---

## 7. Variants, SKU, description (per brand)

### Variant structure
- The payload builder is generalized from single-option to **1–2 options** producing the cartesian
  variant matrix.
- **Saadaa** (`variants:'single'`): one option `Size`. Template keeps `option_name`/`option_values`.
- **Weave** (`variants:'size+fabric'`): two options `Size` + `Fabric`. Template uses
  `option1_name`/`option1_values` (Size) + `option2_name`/`option2_values` (Fabric). Variants =
  Size × Fabric. In practice fabric is one value per product (e.g. `Cotton Flex`), giving N size
  variants.

### SKU
- **Saadaa** (`sku:'auto'`): unchanged — `extractTagPrefix` (SD/SM/SU + category) + color abbr + size.
- **Weave** (`sku:'manual'`): a single `sku` column per product row; that one value is applied to
  **every** variant (every size) of the product, e.g. `WE-WB-007-WHITE` → all of XS…XXL.
- Validation: weave requires `sku` non-empty when `sku:'manual'`; auto brands keep current
  tag-prefix validation.

### Description
- **Weave** (`descriptionFooter` set): the uploader appends the standard footer HTML to every
  product body:
  > Question about the fit?
  > WhatsApp us or call us at +91-9660120003
  > Email : weavebyshubhkari@gmail.com
- **Saadaa**: no footer (current behavior). Existing plaintext→HTML conversion preserved; footer is
  appended after conversion.

---

## 8. Excel templates (per brand)

- `create_template.py` becomes brand-parameterized (`python create_template.py --brand weave`),
  emitting `products_template_<brand>.xlsx`.
- **Saadaa template:** unchanged column set.
- **Weave template columns:**
  `product_name, description, tags, product_type, vendor, option1_name, option1_values,
  option2_name, option2_values, variant_weights, base_price, compare_at_price, meta_description, sku`
  **+ metafield columns auto-discovered from the live weave store.**
- **Metafield discovery:** `fetch_metafields.py --brand weave` reads the weave store's real
  PRODUCT metafield definitions (after the weave token is added) and writes
  `metafield_definitions_weave.json`; the template generator builds `metafield_<ns>.<key>` columns
  from it. Guarantees the columns match the live store. Template finalized post-token.

---

## 9. Feature flags summary

| Feature | Saadaa | Weave |
|---|---|---|
| Upload (Excel → Shopify) | ✅ | ✅ |
| Product Duplicator | ✅ | ❌ |
| Customer Tagger | ✅ | ❌ |
| Images tab | ✅ | ✅ |
| Admin tab + login | ✅ | ✅ |
| AI tag enrichment | ✅ | ✅ |
| Google Sheets audit log | ✅ (saadaa sheet) | ✅ (separate weave sheet) |
| Email notifications | ✅ | ❌ |
| Changelog on every write | ✅ | ✅ |

(Existing rules carry over per brand: PAUSE tag on duplicates — saadaa only since weave has no
duplicator; changelog `logChange()` on every Shopify write.)

---

## 10. Implementation phases (high level)

0. **Scaffold:** copy saadaa `web/` + python tooling into the new folder; `git init`; add remote
   (no push yet); base README; `.gitignore`.
1. **Brand registry:** `types.ts`, `index.ts`, `saadaa.ts` (parity), wire `getActiveBrand`.
2. **Per-brand Shopify client:** `clientForBrand`; migrate all API routes off `clientFromEnv`.
3. **Theming:** brand-scoped CSS tokens; `data-brand` on `<html>`; weave palette (light + dark).
4. **Brand switcher:** `/api/brand` route + header dropdown (admin-only) + cookie; per-brand nav.
5. **Variants + SKU + description:** generalize `product-payload.ts` to 1–2 options; manual SKU;
   footer append; update validation.
6. **Weave config:** `weave.ts` (theme, variants, sku, footer, features, sheets).
7. **Templates + metafields:** brand-param `create_template.py` + `fetch_metafields.py`; weave
   metafield discovery after token.
8. **Verify + push:** build, lint, manual smoke test per brand, README, push to devesh.

---

## 11. Testing

- Reuse existing jest setup. Unit tests: brand registry resolution, `clientForBrand` env mapping,
  2-option variant matrix, manual-SKU application across variants, footer append.
- Keep/adapt existing `sku-generator.test.ts` for the saadaa auto path.
- Manual smoke: switch brand → theme/nav/Shopify target change; weave Excel upload (draft) into the
  weave store after token is added (with explicit write confirmation).

---

## 12. Resolved decisions

- Location: sibling folder → devesh repo. Brands at launch: Saadaa + Weave. Approach: fork & generalize.
- Env naming: `SAADAA_*` / `WEAVE_*`. Default brand: Saadaa. Switcher: admin-only, per-session cookie.
- Sheets: separate spreadsheet per brand. Weave email notifications: off. Weave description: auto-footer.
- Weave metafields: auto-discovered from live store. Weave SKU: manual, one per product.
