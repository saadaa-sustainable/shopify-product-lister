# Wallet (Shopify store credit)

Page `/wallet` (admins, Store credit lead, Store credit; nav group Customers). How to use it: `STORE-CREDIT-SOP.md`. Design: canvas https://claude.ai/artifact/VoEivYEFJd5Pu1sEABJqDn. Axentra capture it replaces: `AXENTRA-MAP.md`.

## What it does

- **Overview**: money held, what expires in 30 days, given / deducted / spent / expired in 28 days, lines not yet in Shopify, latest moves, who expires soon.
- **Customers**: wallet customers by balance, or "Expiring in 30 days". Customer page: balance, expiry, Add credit / Deduct / Reread Shopify, their ledger.
- **Ledger**: every line (All / Added / Deducted / Waiting / Not done). Line page: before → after, reason, order, expiry, team note, who, Shopify transaction; **Send again** for a waiting line.
- **Add or deduct**: 3 steps: Shopify customer search, then amount + type + expiry + reason + order + team note, then review, confirm popup.
  - Expiry defaults by type: refund to wallet never, promotion 30 days, goodwill 90, compensation 90, other never. "Never" and "Pick a date" are always offered.
  - Deduct is capped at the live balance. One line moves at most ₹50,000.
  - The customer is **not** emailed (`notify: false`).
- **Bulk sheet**: CSV `phone_or_email, amount, type, reason, order, expires_on`.
  - Up to 3,000 rows; each row is checked on upload; confirm before it runs.
  - Runs in ~45 s chunks while the page stays open (Continue picks it up again). Only one sheet runs at a time.

## How a write works (lib/wallet.ts)

1. A pending `wallet_lines` row is written with a unique idempotency key: the form's key, or `<batch>:<row>` for sheets. The same key twice returns the first line.
2. Shopify `storeCreditAccountCredit` (with `expiresAt`) or `storeCreditAccountDebit` runs.
3. The line is marked synced with the transaction id, then the account is reread (`syncAccount`).
4. If Shopify gives no answer, the line stays **pending**. `syncAccount` links it if the transaction turns up (same direction and amount, made after the line). Only then does Send again / the nightly send it again.
5. `userErrors` mark the line **failed** (Not done). Failed lines are final; make a new entry.

Lines are append-only (DB trigger): only status, balance_after, shopify_txn_gid, error and synced_at change. Corrections are new lines.

## Nightly (`/api/cron/wallet-sync`, task `wallet_sync`)

- Rereads up to 400 wallet customers whose last read is older than 20 h, oldest first: spent at checkout, expired, payment reverted, credit added in Shopify. It refreshes balance, `expiring_30d` and `next_expiry_on`.
- Retries Lister lines pending for more than 10 minutes.
- GET = dry run (counts only).

## Tables (migration `supabase/migrations/20261214120000_wallet_store_credit.sql`)

- `wallet_accounts`: per customer; masked contact only.
- `wallet_lines`: the ledger.
- `wallet_batches`: plus `wallet_batch_rows`.
- Functions:
  - `wallet_overview()`
  - `wallet_next_batch_code()`

RLS is on with no policies: the service-role key only. Tested locally in PGlite: re-runnable; append-only, unique key, one running sheet, debit-without-expiry and FK guards all hold.

After applying it, run `npm run db:types` and swap `walletDb()` in lib/wallet.ts to the typed client.

## Known gaps

- **Existing store credit not imported.** Shopify customer search cannot filter by store credit, so customers who got credit outside the Lister (Axentra, Shopify admin) appear only once the Lister touches them. A one-time bulk export of every customer's store credit accounts is needed to fill Overview / Customers.
- **GoKwik checkout.** Confirm that GoKwik checkout lets customers spend Shopify store credit before telling customers about the wallet.
- The ledger search is by name only (no fuzzy/Hinglish search yet: copy `lib/search` when needed).
