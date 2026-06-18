# Setup — one-time

Do these once. After this, daily use is just `run_ui.bat`.

## 1. Install Python deps

```
py -m venv .venv
.venv\Scripts\python.exe -m pip install -r tools/requirements.txt
```

## 2. Shopify custom app

1. Shopify admin → **Settings → Apps and sales channels → Develop apps → Create an app**.
2. **Configure Admin API scopes** — tick:
   - `read_products`
   - `write_products`
   - `read_metaobjects`
   - `read_publications`
   - `write_publications`
3. **Install app** → copy the **Admin API access token** (starts with `shpat_`).

## 3. Google Sheets service account

Skip this section if you don't want sheet logging.

1. Open https://console.cloud.google.com/iam-admin/serviceaccounts → create a project (any name) → **+ Create service account** (any name, skip roles) → **Done**.
2. Click the account → **Keys → Add key → Create new key → JSON** → save the file as `service_account.json` in the project root.
3. Enable these APIs on the project:
   - https://console.cloud.google.com/apis/library/sheets.googleapis.com → Enable
   - https://console.cloud.google.com/apis/library/drive.googleapis.com → Enable
4. Open `service_account.json` → copy the `client_email` value.
5. Open your target Google Sheet → **Share** → paste the `client_email` → **Editor** → Send.

## 4. Write `.env`

Copy `.env.example` → `.env` and fill:

```
SHOPIFY_STORE=saadaa-design.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_...
SHOPIFY_API_VERSION=2024-10

GOOGLE_SHEETS_CREDENTIALS_PATH=service_account.json
GOOGLE_SHEET_ID=<the long id between /d/ and /edit in the sheet URL>
GOOGLE_SHEET_WORKSHEET=

# Optional — leave blank to use rule-based tag/category enrichment (recommended)
ANTHROPIC_API_KEY=
```

## 5. Prime the metafield definitions cache

```
.venv\Scripts\python.exe tools/fetch_metafields.py
```

Writes `tools/metafield_definitions.json` — one-time, refresh by deleting the file.

## 6. Launch

```
run_ui.bat
```

Browser opens at http://localhost:8501.

---

## Resuming development

To continue work in a fresh Claude Code session:

1. Open this project folder in Claude Code. `CLAUDE.md` is auto-loaded and explains the architecture in depth.
2. Start the UI: `run_ui.bat`.
3. Check memory: `/memory` shows saved notes. The key feedback rule is "always confirm before changes, especially Shopify writes".
4. Tell the model where to pick up. Useful starting points:
   - "Add image upload from URL column"
   - "Add update-existing-product mode (keyed by handle or SKU)"
   - "Make the CLI (`main.py`) feature-parity with the UI via `uploader.upload_row`"
   - "Parallelize batch uploads to cut total time"
   - "Add a `category` column that overrides the AI/rule suggestion"
