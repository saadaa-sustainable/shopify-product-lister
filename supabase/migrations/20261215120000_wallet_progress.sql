-- Wallet progress: a real % for bulk jobs (Shopify's own count of lines done in the running stage) and a sheet summary
-- (distinct customers, adds and deducts) so the page never says "2 customers get ₹0" for one customer with +1 and −1.
begin;

alter table public.wallet_batches
  add column if not exists job_done  integer,   -- lines Shopify finished in the running stage (BulkOperation.objectCount)
  add column if not exists job_total integer;   -- lines sent in the running stage; null while the stage has no known size

create or replace function public.wallet_batch_summary(p_batch uuid) returns json
language sql stable set search_path = '' as $$
  select json_build_object(
    'customers',     count(distinct coalesce(customer_gid, lower(raw->>'phone_or_email'))),
    'adds',          count(*) filter (where direction = 'credit'),
    'add_amount',    coalesce(sum(amount) filter (where direction = 'credit'), 0),
    'deducts',       count(*) filter (where direction = 'debit'),
    'deduct_amount', coalesce(sum(amount) filter (where direction = 'debit'), 0))
  from public.wallet_batch_rows where batch_id = p_batch and check_state = 'ready'
$$;
revoke execute on function public.wallet_batch_summary(uuid) from public, anon, authenticated;

commit;
