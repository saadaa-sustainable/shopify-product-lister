# Shopify Product Lister — Project Documentation

> Last updated: April 2026

---

## Part 1 — Layman's Guide

### What is this tool?

The **Shopify Product Lister** is a private web app that lets the Saadaa team upload products to your Shopify store in bulk — without touching the Shopify admin UI. You fill an Excel sheet, drop it into the tool, review it, click upload, and the products appear in Shopify as drafts.

It also lets the graphic design team upload and manage product images directly, and gives admins a central place to manage who can access the tool.

---

### Who uses it and what can they do?

There are **three roles**. Each person logs in with their own password and sees only what they need.

| Role | What they see | What they can do |
|------|--------------|-----------------|
| **Admin** | Dashboard + Image Manager + Admin panel | Upload products, manage images, add/remove team members, change passwords |
| **Uploader** | Dashboard only | Upload products via Excel |
| **Graphic** | Image Manager only | Upload, reorder, and delete product images |

---

### How does uploading a product work? (Plain English)

1. **Fill the Excel template** — download it from the tool, fill in product name, price, description, metafields, etc. One row = one product.
2. **Drop the file** into the upload page — the tool reads the Excel in your browser instantly.
3. **Validation** — before anything is sent to Shopify, the tool checks every row for problems: missing required fields, invalid handles, unresolvable metafield references. Issues are shown row-by-row.
4. **Confirm and Upload** — a confirmation dialog shows how many products will be created. Click "Yes, upload" to proceed. Each product goes through four steps:
   - Creates the product (title, price, description, variants)
   - Attaches all metafields (custom data fields)
   - Sets the product category
   - Publishes to all sales channels
5. **Results** — every product shows a status (success / partial / error), a Shopify admin link, and any errors. Results can be downloaded as Excel.
6. **Audit log** — every upload is recorded in Google Sheets automatically.

All products are created as **drafts** — nothing goes live until you manually publish in Shopify.

---

### What does the Image Manager do?

The graphic team can look up any product by ID, then:
- See all current images in a gallery
- Upload new images (drag-and-drop or browse)
- Reorder images by dragging
- Delete images (with a confirmation dialog so nothing is deleted by accident)

---

### What does the Admin panel do?

- **Team Members** — add new users, assign roles, remove people
- **Login Credentials** — see all users, reveal passwords, change passwords
- **Quick Links** — jump to Shopify admin, the Google Sheet audit log, product upload, or image upload

---

### Where does data go?

| What | Where |
|------|-------|
| Products | Your Shopify store (saadaa-design.myshopify.com) — as drafts |
| Upload logs | Google Sheet ("Shopify product listed" tab) |
| Change log | Google Sheet ("change_log" tab) — every action by every user |
| User accounts | Google Sheet ("auth_users" tab) |
| Email alerts | website@saadaa.in via Gmail (Google Apps Script) |

---

### Notifications

Every significant action sends an email to website@saadaa.in:
- Product batch uploaded (success/fail counts)
- Image uploaded to a product
- Image deleted from a product

---

&nbsp;

---

## Part 2 — Technical Documentation

### Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Framework | Next.js 16 (App Router, TypeScript) | Vercel-native, co-located API routes, React Server Components |
| Styling | Tailwind CSS v4 | Mobile-first utility classes |
| Auth | JWT via `jose` + HttpOnly cookies | Stateless, no DB needed |
| Excel parsing | `xlsx` (SheetJS) | Client-side parse, no file upload to server |
| Shopify | REST + GraphQL Admin API | REST for product create, GraphQL for metafields/channels/taxonomy |
| Google Sheets | `googleapis` npm (service account) | Audit log, user store, change log |
| AI enrichment | `@anthropic-ai/sdk` — Claude Haiku 4.5 | Category + tag suggestions from product title |
| Email | Google Apps Script (GmailApp) | Free, no third-party SaaS |
| Confetti | `canvas-confetti` | Upload success celebration |
| Hosting | Vercel | Auto-deploy from git, serverless functions |

---

### Repository Layout

```
shopify-product-lister/
├── web/                          ← Next.js app (deployed to Vercel)
│   ├── app/
│   │   ├── page.tsx              ← Root redirect → /dashboard or /login
│   │   ├── login/page.tsx        ← Login page
│   │   ├── dashboard/            ← 4-step product upload wizard
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── graphic/              ← Image manager
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── admin/                ← Admin panel
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   └── api/
│   │       ├── auth/login        ← POST: password → JWT cookie
│   │       ├── auth/logout       ← POST: clears cookie
│   │       ├── admin/users       ← GET/POST/DELETE/PATCH: user CRUD
│   │       ├── admin/update-password ← PUT: change any user's password
│   │       ├── admin/fix-sheet   ← POST: creates missing Sheet tabs + headers
│   │       ├── enrich            ← POST: Claude Haiku category/tag enrichment
│   │       ├── sheets            ← POST: write upload results to Google Sheet
│   │       ├── notify/upload-complete ← POST: send email after batch upload
│   │       └── shopify/
│   │           ├── products      ← GET: search products by title
│   │           ├── metafield-defs← GET: fetch metafield definitions
│   │           ├── validate      ← POST: pre-flight row validation
│   │           ├── upload-row    ← POST: 4-phase product create (SSE stream)
│   │           ├── upload-image  ← POST: add image to product
│   │           ├── delete-image  ← DELETE: remove image from product
│   │           └── reorder-images← POST: reorder product images
│   ├── components/
│   │   ├── steps/                ← The 4 wizard steps as separate components
│   │   ├── AdminCredentials.tsx  ← Password table with reveal/edit
│   │   ├── AdminUserManager.tsx  ← Add/remove/role team members
│   │   ├── Card.tsx              ← Generic card wrapper
│   │   ├── GraphicUploader.tsx   ← Image gallery + upload + reorder + delete
│   │   ├── HelpTips.tsx          ← Collapsible tips section
│   │   ├── LogoutButton.tsx      ← Calls logout API + redirects
│   │   ├── NavLinks.tsx          ← Role-filtered nav with mobile hamburger
│   │   ├── Stepper.tsx           ← 4-step progress indicator
│   │   └── ThemeToggle.tsx       ← Dark/light mode
│   ├── lib/
│   │   ├── auth.ts               ← JWT sign/verify, session helpers, user list
│   │   ├── change-log.ts         ← Fire-and-forget action logger → Sheets
│   │   ├── email.ts              ← HTML email via Google Apps Script webhook
│   │   ├── enrichment.ts         ← Rule-based + Claude AI tag/category enrichment
│   │   ├── excel.ts              ← xlsx parser, header normalisation
│   │   ├── metafield-builder.ts  ← Per-type metafield value serialisation
│   │   ├── product-payload.ts    ← SKU/price/weight parsers, plaintext→HTML
│   │   ├── shopify-client.ts     ← GraphQL/REST wrapper with in-memory caches
│   │   └── user-store.ts         ← Google Sheets-backed user CRUD (3-min cache)
│   ├── proxy.ts                  ← Auth + role-based route guard (Next.js middleware)
│   ├── public/
│   │   └── products_template.xlsx← Excel template for product uploads
│   ├── package.json
│   ├── next.config.ts
│   └── tsconfig.json
├── scripts/
│   └── send-email.gs             ← Google Apps Script source (deploy separately)
└── docs/
    ├── PROJECT_DOCS.md           ← This file
    ├── architecture.md
    ├── SETUP.md
    └── SKILLS.md
```

---

### Authentication & Authorization

**Login flow:**
1. User POSTs `{ email, password }` to `/api/auth/login`
2. Server checks against `auth_users` Google Sheet (with 3-min in-memory cache)
3. On match: signs a JWT `{ email, name, role }` with `AUTH_SECRET`, sets it as an HttpOnly `SameSite=Lax` cookie named `auth`
4. Cookie expires in 7 days

**Route protection (`proxy.ts` — runs as Next.js middleware):**

```
Public paths: /login, /api/auth/login, /products_template.xlsx
Role map:
  /admin     → admin only
  /graphic   → admin, graphic
  /dashboard → admin, uploader
All other paths require a valid JWT cookie.
API routes → 401/403 JSON. Page routes → redirect to /login or role home.
```

**The proxy is never the only check.** Next.js has had several proxy bypasses, so every API route handler also checks for itself: start it with

```ts
const caller = await requireUser()            // or requireUser(['admin'])
if (caller instanceof Response) return caller // 401 signed out, 403 role not allowed
```

A handler that has its own answer for "not allowed" (for example one the nightly job also calls with the cron key) uses `getStaffUser()` instead: the user if the role is staff, else null. Never plain `getSessionUser()` as the only check, since it accepts any role.

`lib/__tests__/api-route-sign-in.test.ts` calls every handler signed out, and again signed in as a non-staff role, and fails if one does not refuse. Only `/api/auth/*` is exempt, and Wallet for the role run.

**Role home redirect:** `graphic` → `/graphic`, everyone else → `/dashboard`

---

### 4-Phase Product Upload

Each row in the Excel triggers four sequential Shopify API calls:

```
Phase 1 — REST POST /products.json
  Creates product: title, body_html, tags, variants (price, weight, SKU),
  options, status=draft. _suggested_category stripped before send.

Phase 2 — GraphQL metafieldsSet
  Attaches typed metafields to the product GID returned from Phase 1.
  Types handled: single_line_text, multi_line_text, rich_text_field,
  boolean, number_integer, number_decimal, date, date_time, url,
  color, json, rating, list.product_reference, metaobject_reference,
  dimension, volume, weight, money.

Phase 3 — GraphQL taxonomy.categories + productUpdate(category:)
  Searches Shopify Standard Product Taxonomy by AI-suggested category string,
  picks the best match, sets it on the product.

Phase 4 — GraphQL publishablePublish
  Fetches all publication IDs, publishes the product to every channel.
```

Phases 2–4 failures are non-fatal. Status is `partial` if product created but some phases failed. All errors are reported per-row.

Progress is streamed to the client via **Server-Sent Events** (SSE) on the `/api/shopify/upload-row` route so the UI shows live per-row progress.

---

### Google Sheets Structure

The tool uses one Google Sheet with multiple tabs:

| Tab | Purpose | Columns |
|-----|---------|---------|
| `Shopify product listed` | Upload audit log | timestamp, status, shopify_id, shopify_handle, shopify_url, metafields_summary, channels_published, errors, + all input columns |
| `auth_users` | Team member accounts | email, name, role, password |
| `change_log` | Action audit trail | timestamp, user, role, action, details |
| `Info` | Static metadata | Created/purpose notes |

Tab colors: upload log = indigo, auth_users = green, change_log = amber, Info = slate.

**Header row** is always overwritten on each upload to stay in sync with the current schema (prevents stale column misalignment).

---

### AI Enrichment

Rule-based enrichment runs instantly client-side. Claude Haiku is called server-side only when `ANTHROPIC_API_KEY` is set.

**Category rules** (keyword matching on title):
- T-shirt / Polo → "T-shirts"
- Hoodie / Sweatshirt → "Hoodies & Sweatshirts"
- Pants / Jeans / Palazzo / Shorts → "Pants"
- Skirt → "Skirts"
- Dress → "Dresses"
- etc.

**Tag rules:**
- Always adds: `Product Lister Claude Listing`
- Gender: `Men` / `Women` / `Unisex` (word-boundary regex)
- Wear type: `<Gender> Topwear` / `<Gender> Bottomwear`

Model used: `claude-haiku-4-5-20251001`. Results are cached per title in-memory for the session duration.

---

### Email Notifications

Email is sent via a **Google Apps Script** web app (free — uses Gmail quota).

**How it works:**
1. Next.js calls `lib/email.ts` → `sendEmail(subject, title, rows, imagePreview?)`
2. `email.ts` POSTs JSON `{ to, subject, html }` to `GOOGLE_APPS_SCRIPT_EMAIL_URL`
3. Apps Script's `doPost()` calls `GmailApp.sendEmail()` with formatted HTML body
4. If `GOOGLE_APPS_SCRIPT_EMAIL_URL` is not set → email is silently skipped (non-blocking)

**Triggers:**
- Product batch upload complete → summary email
- Image uploaded to a product → email with product name + image thumbnail
- Image deleted from a product → email with product name + deleted image thumbnail

**Recipient:** website@saadaa.in (hardcoded)

---

### Metafield Column Convention

Any Excel column named `metafield_<namespace>.<key>` is treated as a metafield. Headers are normalised to lowercase + underscores at parse time. Unknown namespaces default to `custom`.

Example column names:
```
metafield_custom.fabric
metafield_custom.care_instructions
metafield_shopify--discovery--product-listing.adjacent_color_pattern_gbp
```

---

### Variant Field Formats

SKU, weight, and price columns support three input formats:

| Format | Example | Meaning |
|--------|---------|---------|
| Single value | `29.99` | Same value for all variants |
| Positional list | `A,B,C,D,E` | One value per variant in order |
| Explicit map | `S:A,M:B,L:C` | Value keyed by variant name |

Weights are always in grams. Values < 10 are auto-multiplied by 1000 (`0.140` → `140 g`).

---

### Environment Variables (Vercel)

| Variable | Required | Description |
|----------|----------|-------------|
| `SHOPIFY_STORE` | ✅ | Store domain, e.g. `saadaa-design.myshopify.com` |
| `SHOPIFY_ACCESS_TOKEN` | ✅ | Shopify custom app Admin API token |
| `SHOPIFY_API_VERSION` | ✅ | e.g. `2025-10` |
| `NEXT_PUBLIC_SHOPIFY_STORE` | ✅ | Same store domain — exposed to client for building admin links |
| `AUTH_SECRET` | ✅ | Random string for JWT signing (min 32 chars) |
| `GOOGLE_SHEET_ID` | ✅ | ID from the Google Sheet URL |
| `GOOGLE_SERVICE_ACCOUNT_JSON_BASE64` | ✅ | `base64(service_account.json)` |
| `ANTHROPIC_API_KEY` | ⬜ | Enables Claude Haiku enrichment (optional) |
| `GOOGLE_APPS_SCRIPT_EMAIL_URL` | ⬜ | Apps Script web app URL for emails (optional) |
| `SUPABASE_PRODUCT_LISTER_URL` | ⬜ | Lister DB (Supabase project `shopify-product-lister`) URL — with the key below, records nightly runs, change events and theme-file snapshots (`lib/lister-db.ts`) |
| `PRODUCT_LISTER_SERVICE_ROLE_KEY` | ⬜ | Service-role key for the Lister DB (server-only). Missing either var = DB writes skipped |
| `LISTER_DB_WRITE` | ⬜ | Set to `0` to switch Lister DB writes off without removing the keys |

Required Shopify API scopes: `read_products`, `write_products`, `read_metaobjects`, `read_publications`, `write_publications`

---

### Deployment

**Vercel (production):**
- Root directory: `web/`
- Framework preset: Next.js
- Branch: `master` → auto-deploy on push
- All env vars set in Vercel dashboard

**Local dev:**
```bash
cd web
npm install
# create web/.env.local with the env vars above
npm run dev        # → http://localhost:3000
```

**Google Apps Script (email):**
```
scripts/send-email.gs → paste into script.google.com
Deploy → Web App → Execute as Me → Anyone
Copy URL → GOOGLE_APPS_SCRIPT_EMAIL_URL in Vercel
```

---

### Shopify Admin API Scopes Required

```
read_products
write_products
read_metaobjects
read_publications
write_publications
```

Without `read_publications` + `write_publications`, Phase 4 (channel publishing) fails.

---

### Key Architectural Decisions

| Decision | Reason |
|----------|--------|
| Products always created as `draft` | Safety — nothing goes live without manual review in Shopify |
| `values.update` instead of `values.append` for Sheets | `append` is unreliable with tab names containing spaces |
| Header row always overwritten | Prevents column misalignment when schema changes |
| User store in Google Sheets (not a DB) | Zero-infra, matches existing Google Sheets usage, 3-min cache avoids per-request API calls |
| Auth in `proxy.ts` not `middleware.ts` | Next.js middleware filename convention; file is named `proxy.ts` but exported as middleware config |
| SSE streaming for upload progress | Gives live per-row feedback without polling |
| Rule-based enrichment + optional LLM | Rules cover the full apparel catalogue; LLM is additive, not required |
| Email via Google Apps Script | Free (Gmail quota), no Resend/SendGrid account needed |
