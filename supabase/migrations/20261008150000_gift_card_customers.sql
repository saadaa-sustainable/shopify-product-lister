-- Lister DB: stored customers + orders for the "₹5,000+ customers" gift card program (2026-10-08). Additive only.
--   gift_card_customers        NEW — one row per customer whose Shopify amountSpent was ever > ₹5,000 (the candidates);
--                                    counted_spent = our total: cancelled, test, RTO and refunded orders left out
--   gift_card_customer_orders  NEW — every order of those customers, with the counting rule's verdict per order
--   recompute_gift_card_customers(text[])  — the one place the per-customer totals are summed from the orders
--   gift_card_customer_list(...)           — the /giftcards ₹5,000+ tab: filters, exact count, one page
-- Filled by web/scripts/load-gift-card-customers.mjs (run once by hand), kept fresh by the nightly task
-- nightly.gift_card_customers. Per-order rule (counts / skip_reason / is_rto): web/lib/gift-card-customers.ts.
begin;

create table if not exists public.gift_card_customers (
  customer_gid    text primary key,                         -- gid://shopify/Customer/…
  display_name    text not null,                            -- "Hemlata S": first word of first name + last initial; never email/phone
  city            text,
  orders_count    integer not null default 0,               -- every order stored for the customer
  counted_orders  integer not null default 0,               -- orders that count (gift_card_customer_orders.counts)
  shopify_spent   numeric(12,2),                            -- Shopify amountSpent (still includes RTO orders)
  counted_spent   numeric(12,2) not null default 0,         -- sum of counted_amount
  first_order_at  timestamptz,
  last_order_at   timestamptz,
  last_synced_at  timestamptz,                              -- set by recompute_gift_card_customers
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists gift_card_customers_counted_spent on public.gift_card_customers (counted_spent);
create index if not exists gift_card_customers_last_order_at on public.gift_card_customers (last_order_at);
create index if not exists gift_card_customers_last_synced_at on public.gift_card_customers (last_synced_at);
alter table public.gift_card_customers enable row level security;
drop trigger if exists gift_card_customers_touch on public.gift_card_customers;
create trigger gift_card_customers_touch before update on public.gift_card_customers
  for each row execute function public.touch_updated_at();

create table if not exists public.gift_card_customer_orders (
  order_gid           text primary key,                     -- gid://shopify/Order/…
  customer_gid        text not null references public.gift_card_customers(customer_gid) on delete cascade,
  order_name          text,                                 -- '#1570333'
  created_at_shop     timestamptz,
  financial_status    text,                                 -- displayFinancialStatus
  fulfillment_status  text,                                 -- displayFulfillmentStatus
  cancelled_at        timestamptz,
  total               numeric(12,2),                        -- totalPriceSet
  refunded            numeric(12,2),                        -- totalRefundedSet
  is_rto              boolean not null default false,
  counts              boolean not null,                     -- not test, not cancelled, not RTO, not refunded
  skip_reason         text check (skip_reason in ('test', 'cancelled', 'rto', 'refunded')),   -- null when it counts
  counted_amount      numeric(12,2) not null default 0,     -- total − refunded when it counts, else 0
  line_summary        text,                                 -- first item titles, ≤ 200 chars
  updated_at_shop     timestamptz,
  synced_at           timestamptz not null default now()
);
create index if not exists gift_card_customer_orders_customer on public.gift_card_customer_orders (customer_gid);
alter table public.gift_card_customer_orders enable row level security;

-- Totals of the given customers from their stored orders. Returns how many customer rows were updated.
create or replace function public.recompute_gift_card_customers(p_customers text[]) returns integer
language sql set search_path = '' as $$
  with s as (
    select c.customer_gid,
           count(o.order_gid)::int                                   as orders_count,
           (count(o.order_gid) filter (where o.counts))::int         as counted_orders,
           coalesce(sum(o.counted_amount) filter (where o.counts), 0) as counted_spent,
           min(o.created_at_shop)                                    as first_order_at,
           max(o.created_at_shop)                                    as last_order_at
      from public.gift_card_customers c
      left join public.gift_card_customer_orders o on o.customer_gid = c.customer_gid
     where c.customer_gid = any(p_customers)
     group by c.customer_gid),
  u as (
    update public.gift_card_customers c
       set orders_count = s.orders_count, counted_orders = s.counted_orders, counted_spent = s.counted_spent,
           first_order_at = s.first_order_at, last_order_at = s.last_order_at, last_synced_at = now()
      from s where c.customer_gid = s.customer_gid
    returning 1)
  select count(*)::int from u;
$$;

-- One page of the ₹5,000+ tab: { total, rows: [...] }, lowest counted_spent first. p_fresh leaves out customers
-- this program already sent a card to (grant issued / issuing). p_min_inclusive: >= p_min instead of > p_min.
create or replace function public.gift_card_customer_list(
  p_min numeric, p_min_inclusive boolean, p_min_orders integer, p_fresh boolean, p_offset integer, p_limit integer,
  p_program uuid default null, p_since timestamptz default null) returns jsonb
language sql stable set search_path = '' as $$
  with m as (
    select c.customer_gid, c.display_name, c.city, c.orders_count, c.counted_orders, c.counted_spent, c.shopify_spent,
           c.last_order_at, g.status as grant_status
      from public.gift_card_customers c
      left join public.gift_card_grants g on g.program_id = p_program and g.customer_gid = c.customer_gid
     where (c.counted_spent > p_min or (p_min_inclusive and c.counted_spent = p_min))
       and c.counted_orders >= p_min_orders
       and (p_since is null or c.last_order_at >= p_since)
       and not (p_fresh and coalesce(g.status in ('issued', 'issuing'), false)))
  select jsonb_build_object(
    'total', (select count(*) from m),
    'rows', coalesce((select jsonb_agg(to_jsonb(p) order by p.counted_spent, p.customer_gid)
                        from (select * from m order by counted_spent, customer_gid offset p_offset limit p_limit) p), '[]'::jsonb));
$$;

revoke all on function public.recompute_gift_card_customers(text[]) from public, anon, authenticated;
revoke all on function public.gift_card_customer_list(numeric, boolean, integer, boolean, integer, integer, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.recompute_gift_card_customers(text[]) to service_role;
grant execute on function public.gift_card_customer_list(numeric, boolean, integer, boolean, integer, integer, uuid, timestamptz) to service_role;

commit;

-- check
select to_regclass('public.gift_card_customers') as customers, to_regclass('public.gift_card_customer_orders') as orders;
select public.gift_card_customer_list(5000, false, 0, true, 0, 1);
