# Lister database (Supabase project `xiriytsyufovfwfymcpz`, "shopify-product-lister")

**Every DB change = a migration file in `migrations/` in the same PR as the code that needs it.**

- Name: `YYYYMMDDHHMMSS_what_it_does.sql`. Additive first (new columns nullable, checks `NOT VALID`); drops last.
- New tables: `enable row level security` in the same file. The app only uses the service-role key.
- After a migration is applied, regenerate the types and commit them: `cd web && npm run db:types`
  (writes `web/lib/lister-db.types.ts`; Vercel builds from the committed file).

## History

- `20261006000000`, `20261007000000`: job rows for the nightly Broken Inventory / Sagun gift card tasks
  (no longer needed for new tasks: `startRun()` registers its job key itself).
- `20261007120000_lister_db_phase1.sql`: phase 1, applied by the owner on 2026-10-07 — job rows, indexes,
  `close_stale_runs()`, `apply_retention()` update, `touch_updated_at()`, anon/authenticated revokes,
  `change_events.op` + backfill, `gift_card_issues`, `members.sort_order` / `updated_at`, `jobs.state` / `updated_at`.
  The full plan (phase 2: check constraints, `target_kind` relabel, reader switches, drops) lives in the
  lister-db review notes.
- `20261007150000_gift_card_tables.sql`: applied 2026-10-07 — `gift_card_programs` (Saadaa Sagun = row 1),
  `gift_card_issues` renamed to `gift_card_orders` (+ `program_id`, `gift_card_id`), `gift_cards` (every
  Shopify card, last characters only — never the full code), `gift_card_events`. Leaves a compat view
  `gift_card_issues` for the code deployed before the rename.
- `20261007150100_drop_gift_card_issues_view.sql`: drops that view. Apply only AFTER the gift card tables
  PR is deployed (until then the live code still reads the view).
- `20261008120000_gift_card_grants.sql`: `gift_card_grants` + the `lifetime_5000` program row.
- `20261008150000_gift_card_customers.sql`: `gift_card_customers` + `gift_card_customer_orders` (the ₹5,000+ tab's
  stored totals without cancelled / RTO / refunded orders), `recompute_gift_card_customers()`, `gift_card_customer_list()`.
  After applying it, run the one-off load from `web/`: `node scripts/load-gift-card-customers.mjs --dry`, then without `--dry`.
- `20261231120000_ad_link_pages.sql`: applied 2026-12-31 — `ad_link_pages`, the collection pages the team adds as tabs on
  Ad links. Removing a tab sets `removed_at`; the row stays as history.

There is no baseline dump of the tables created before October 2026 yet (`supabase db pull` needs a
linked project, Docker and the DB password, and offers to write the remote migration history table).
