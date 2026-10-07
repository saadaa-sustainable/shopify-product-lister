-- Apply AFTER this PR is deployed: the code now reads and writes gift_card_orders directly, so the
-- compat view left by 20261007150000_gift_card_tables.sql is no longer used.
drop view if exists public.gift_card_issues;
