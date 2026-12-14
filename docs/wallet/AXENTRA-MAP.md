# Axentra Wallet — reverse-engineered map (14 Dec 2026)

Captured read-only from axentraos.com (Work Chrome, signed in) by recording the app's own API calls. Nothing was submitted.
Base API: `https://api.wallet.axentraos.com/api/v1/wallet/admin/*`, every call carries `shop`, `time` (cache-buster); lists carry `page`, `page_size` (10/25/50).

## Pages
| Route | Purpose |
| --- | --- |
| `/wallet/wallet-customers` | Dashboard: 5 stat cards (Top-ups, Store credit entries, Gift cards, Customers, Total value) + customer list (email, name, phone, store credit balance, last updated, View) + search |
| `/wallet/wallet-customers/{id}` | Customer: current balance, 3 counters (store credit / top-up / gift card events), profile card, activity timeline (filters: type, direction, status, search; page size) |
| `/wallet/store-credit` | Ledger: Import CSV · Deduct · Assign buttons; search (name, email, phone, reference, reason, ledger id); date range (Lifetime); tabs All / Credit / Debit; columns email, phone, credit/debit, assignment, reason, amount, closing, status, date, View |
| `/wallet/store-credit/assign` (`?mode=deduct`) | 3 steps: 1 Customer (Shopify search by name/email/mobile/ID, shows current Shopify store credit) → 2 Amount & reason (Type, Amount INR, Reason* "visible in ledger", Internal notes, Reference ID) → 3 Review (balance before/after est., "Single ledger entry", "creates an immutable ledger record and updates Shopify store credit") → Confirm & sync to Shopify |
| `/wallet/store-credit/import` | Tabs New import / Import history. Steps Upload & validate → Review & import → Progress. One active import per store, ≤ 3,000 rows. History columns: Import ID, File, Total, Success, Failed, Status, Created, Completed |
| `/wallet/gift-cards` (+`/create`) | List tabs All/Active/Disabled/Redeemed/Expired; create = 3 steps (customer → amount & expiry → review, create on Shopify) |
| `/wallet/top-ups` | Paid wallet top-ups (Pending/Credited/Failed) + settings — out of scope for SAADAA |

Assignment types — credit: manual (default), refund (needs reference_id), goodwill, promotion, compensation · debit: manual, correction, refund_reversal, chargeback.

CSV columns: `customer_email, phone_code, phone_number, amount*, transaction_type* (credit|debit), assignment_type, reason*, reference_id, expiry (YYYY-MM-DD, credit only)`; identify by email, or phone, or `shopify_customer_id`. Preview checks format only; matching + Shopify writes run row by row after confirm.

## Endpoints + response layout
- `GET /overview` → `data{topups{total,pending,credited,credited_volume}, store_credit{ledger_entries,credit_volume,debit_volume}, gift_cards{total,active,synced,outstanding_balance,issued_value}, customers{total}, total_value, currency}`
- `GET /customers?page&page_size` → `data{items[{wallet_account_id, shopify_customer_id, customer_email, customer_name, customer_phone_code, customer_phone_number, current_balance, …}], total, page, page_size}`
- `GET /customers/search?q=` → Shopify customer search (name / email / phone / id)
- `GET /customers/{id}/activity?page&page_size` → `data{customer{…, current_balance, currency}, summary{store_credit_events, topup_events, gift_card_events}, items[{kind, occurred_at, id, amount, direction, description, status, reference_id, wallet_transaction_uuid}], total, page, page_size, filters{kind,direction,status,search}}`
- `GET /store-credit/ledger?page&page_size` → `items[{ledger_uuid, transaction_id, shopify_customer_id, customer_name, customer_email, customer_phone_code, customer_phone_number, transaction_type, direction, credit_debit, transaction_category, credit_amount, debit_amount, amount, opening_balance, closing_balance, reason, notes, admin_user, source, assignment_type, assignment_type_label, reference_id, status, transaction_date, currency}]`
- `GET /gift-cards`, `GET /topups` → paged `items`

## What SAADAA's Lister version keeps
Store credit end to end (dashboard, customer, ledger, assign, deduct, bulk CSV import with history). Gift cards later (Lister already has /giftcards). Top-ups skipped (no paid wallet).
