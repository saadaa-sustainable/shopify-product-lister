# Plan: Fake Price Automation System

**Goal:** Replace all manual liquid file editing with a UI-driven system: enter tag → fetch products from Shopify → set display prices → schedule start/end → system auto-edits the 5 live liquid files via Shopify Theme API.

**Architecture:**
```
UI (/fake-price)
  → API: /api/fake-price/products-by-tag   (fetch from Shopify, read-only)
  → API: /api/fake-price/schedule          (save campaign to JSON store)
  → API: /api/fake-price/apply             (write theme files via Theme REST API)
  → API: /api/fake-price/revert            (write original snippets back)
  → Cron/scheduler: checks campaigns every minute, fires apply/revert at right time
```

**Theme API approach:**
- Shopify REST API: `GET /admin/api/VERSION/themes.json` → find live theme ID
- `GET /admin/api/VERSION/themes/:id/assets.json?asset[key]=snippets/price-list.liquid`
- `PUT /admin/api/VERSION/themes/:id/assets.json` with modified content
- Requires `write_themes` scope added to the Shopify app

**New scope needed:** `write_themes` (add to CLAUDE.md + .env docs)

**Data persistence:** JSON file at `data/fake-price-campaigns.json` (simple, no DB needed)

---

## Files

### New API routes
- CREATE: `web/app/api/fake-price/products-by-tag/route.ts`
- CREATE: `web/app/api/fake-price/schedule/route.ts`
- CREATE: `web/app/api/fake-price/apply/route.ts`
- CREATE: `web/app/api/fake-price/revert/route.ts`
- CREATE: `web/app/api/fake-price/campaigns/route.ts`

### New lib
- CREATE: `web/lib/fake-price-campaigns.ts`  (CRUD for campaign JSON store)
- CREATE: `web/lib/shopify-theme-client.ts`  (Theme REST API: get/put assets)
- CREATE: `web/lib/fake-price-liquid-patcher.ts` (patch the 5 liquid files)
- MODIFY: `web/lib/fake-price-generator.ts`  (already exists — extend with patcher-compatible output)

### UI
- REPLACE: `web/app/fake-price/page.tsx`     (full new UI)
- REPLACE: `web/components/FakePriceBuilder.tsx` (complete rebuild)

### Scheduler
- CREATE: `web/app/api/fake-price/tick/route.ts`  (called by Vercel cron or external ping)

---

## Data model

```typescript
interface FakePriceCampaign {
  id: string              // uuid
  tag: string             // e.g. 'SUOST'
  label: string           // human name e.g. 'OST Pre-launch'
  products: CampaignProduct[]
  startAt: string         // ISO datetime
  endAt: string           // ISO datetime
  status: 'scheduled' | 'active' | 'reverted' | 'error'
  createdAt: string
  appliedAt?: string
  revertedAt?: string
  errorMsg?: string
}

interface CampaignProduct {
  id: string              // Shopify GID
  title: string
  handle: string
  image: string | null
  currentPricePaise: number    // actual Shopify price (read-only display)
  currentComparePaise: number  // actual Shopify compare_at (read-only display)
  fakePricePaise: number       // what to show as selling price
  fakeMrpPaise: number         // what to show as slashed MRP
}
```

---

## Liquid patching strategy

Each of the 5 files has a clearly delimited block we own. We use sentinel comments:

```liquid
{% comment %} SD_FAKE_PRICE_START {% endcomment %}
... generated override code ...
{% comment %} SD_FAKE_PRICE_END {% endcomment %}
```

**On apply:** replace everything between sentinels with generated override code
**On revert:** replace everything between sentinels with empty string (or original placeholder)

The 5 files and what gets injected between sentinels:

| File | Injected code |
|------|--------------|
| `snippets/price-list.liquid` | tag-based override block (if/elsif chain on product.tags) |
| `snippets/product-card.liquid` | product_mappings assign string |
| `snippets/product-info.liquid` | product_mappings assign string (same) |
| `sections/*.liquid` (sidecart) | JS discountedProductData array |
| `sections/*.liquid` (fittora) | JS winterWearConfig array |

**First-time setup:** The user must manually add the sentinel comments to their live theme files once. We provide a setup guide in the UI.

---

## Tasks

### Task 1: Theme client + campaign store

### Task 2: Liquid patcher

### Task 3: API routes (products-by-tag, schedule, apply, revert, campaigns, tick)

### Task 4: UI rebuild (tag input → product list → price editor → schedule → campaign list)

### Task 5: Auto-scheduler (tick route + Vercel cron config)
