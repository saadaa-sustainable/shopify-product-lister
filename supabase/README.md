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

There is no baseline dump of the tables created before October 2026 yet (`supabase db pull` needs a
linked project, Docker and the DB password, and offers to write the remote migration history table).
