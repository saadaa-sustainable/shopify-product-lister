-- DAM Supabase project (npxpywozmrptzzytzdmg), table public.product_master. APPLIED 17 Dec 2026 as migration 20261217110916.
-- Owner, 17 Dec 2026: "once a variant or product code is discontinued the same should be mapped to
-- supabase product master table, create new status column for this".
--
-- discontinue_status is computed from the row's Shopify tags, so it can never disagree with Shopify:
--   'discontinued' when the product carries the tag `discontinued` (any case), else 'continuing'.
-- It fills itself for the 110 products already tagged, follows hand edits in Shopify at the next
-- DAM sync, and follows a Product Lister Discontinue / Revert at once (the Lister copies the new tag
-- list into product_master.tags right after its Shopify write).
-- The DAM sync writes explicit columns (insert / upsert by id), never this one: nothing to change there.
--
-- Rollback: alter table public.product_master drop column discontinue_status;
--           drop function public.product_tags_discontinued(text[]);

create or replace function public.product_tags_discontinued(tags text[])
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(bool_or(lower(btrim(t)) = 'discontinued'), false) from unnest(tags) as t
$$;

comment on function public.product_tags_discontinued(text[]) is
  'True when a Shopify tag list carries the tag discontinued. Drives product_master.discontinue_status.';

alter table public.product_master
  add column if not exists discontinue_status text
  generated always as (case when public.product_tags_discontinued(tags) then 'discontinued' else 'continuing' end) stored;

comment on column public.product_master.discontinue_status is
  'discontinued | continuing — from the Shopify tag "discontinued" (set by Product Lister Master Hub Discontinue / Revert). Product level: every size row of a colour product carries the same value.';
