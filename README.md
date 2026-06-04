# Product Lister for Shopify (multi-brand)

Multi-brand Shopify bulk product uploader with an admin brand switcher. Supports
**Saadaa** and **We'ave By Shubhkari (Weave)** from a single Next.js codebase.
Each brand targets its own Shopify store, uses its own colour theme, variant
model, SKU strategy, and audit spreadsheet.

> This repo is a generalised multi-brand fork. The original single-brand
> Saadaa tool lives in a **separate** repository and is untouched.

---

## Brands

| Feature | Saadaa | Weave |
|---|---|---|
| Theme | Yellow / ecru | Burgundy / sage |
| Variant options | Size (single option) | Size + Fabric |
| SKU generation | Auto from tag prefix (SD/SM/SU + category + colour + size) | Manual — one SKU applied to all sizes |
| Nav tabs | Upload · Duplicator · Customer Tagger · Images · Admin | Upload · Images · Admin |
| Email notifications | On | Off |
| AI tags | On | On |
| Google Sheets audit | On (own spreadsheet) | On (own spreadsheet) |
| Description footer | — | WhatsApp / email contact block |

---

## Brand switching

An admin-only dropdown in the header lets any `admin`-role user switch brands.
The selection is stored in a `brand` cookie. Every server request reads that
cookie and resolves the active brand, which determines:

- Which Shopify store and access token to use
- Which CSS theme (`[data-brand="saadaa"]` or `[data-brand="weave"]`) to apply
- Which nav items to show

Per-user access can be restricted by adding a `brands` array to the user entry
in `USERS` (see Env section below).

---

## Dev

```sh
cd web
npm install
npm run dev
# → http://localhost:3000
```

---

## Environment

Copy `web/.env.local.example` to `web/.env.local` and fill in the values:

```
# Per-brand Shopify credentials
SAADAA_SHOPIFY_STORE=saadaa-design.myshopify.com
SAADAA_SHOPIFY_ACCESS_TOKEN=shpat_...
WEAVE_SHOPIFY_STORE=weavebyshubhkari.myshopify.com
WEAVE_SHOPIFY_ACCESS_TOKEN=shpat_...
SHOPIFY_API_VERSION=2024-10

# Auth
AUTH_SECRET=<random 32-char string>
# USERS: optional per-user "brands" restricts which brands a user may switch to
USERS=[{"email":"a@b.com","name":"Admin","role":"admin","password":"...","brands":["saadaa","weave"]}]

# AI tag enrichment
ANTHROPIC_API_KEY=

# Audit — a SEPARATE spreadsheet per brand
GOOGLE_SHEETS_CREDENTIALS_PATH=service_account.json
SAADAA_GOOGLE_SHEET_ID=
WEAVE_GOOGLE_SHEET_ID=
```

---

## Python tooling

**Generate upload template:**

```sh
python create_template.py --brand saadaa   # → products_template_saadaa.xlsx
python create_template.py --brand weave    # → products_template_weave.xlsx
```

**Refresh metafield definitions from a store:**

```sh
python fetch_metafields.py --brand saadaa  # → metafield_definitions_saadaa.json
python fetch_metafields.py --brand weave   # → metafield_definitions_weave.json
```

> Weave requires `WEAVE_SHOPIFY_ACCESS_TOKEN` in your environment (or a `.env`
> file at repo root). After running for Weave, append the discovered
> `metafield_<ns>.<key>` column names to `COLUMNS_WEAVE` in
> `create_template.py` so the template stays in sync.

Dependencies: `pip install -r requirements.txt`

---

## Deploy (Vercel)

The project deploys to Vercel. Set all env vars listed above in the Vercel
project settings (Environment Variables).

**Required Shopify API scopes per store:**
`read_products`, `write_products`, `read_metaobjects`, `read_publications`,
`write_publications`

---

## Docs

- `docs/specs/` — design specs
- `docs/plans/` — implementation plans
