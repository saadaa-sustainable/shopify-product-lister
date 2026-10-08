-- Lister DB: date range on the "₹5,000+ customers" tab (2026-10-08). Additive only.
--   gift_card_customer_list_range(...)  — like gift_card_customer_list, but spend and orders are summed from the
--                                         orders that count AND were placed in [p_from, p_to] (IST days → bounds in
--                                         web/lib/date-range rangeBounds); a null end is open
--   gift_card_customer_orders_counted_at — index for that sum
-- Eligibility to send is unchanged (lifetime counted_spent > min_order_value, re-checked at send). Period spend is
-- part of the lifetime counted_spent, so a customer over ₹5,000 in a period is over ₹5,000 lifetime too.
begin;

create index if not exists gift_card_customer_orders_counted_at on public.gift_card_customer_orders (created_at_shop)
  include (customer_gid, counted_amount) where counts;

-- One page: { total, rows: [...] }, lowest period spend first. Rows carry the gift_card_customer_list fields
-- (lifetime totals, last order) plus period_spent / period_orders. p_fresh / p_min_inclusive as there.
create or replace function public.gift_card_customer_list_range(
  p_min numeric, p_min_inclusive boolean, p_min_orders integer, p_fresh boolean, p_offset integer, p_limit integer,
  p_program uuid default null, p_from timestamptz default null, p_to timestamptz default null) returns jsonb
language sql stable set search_path = '' as $$
  with s as (
    select o.customer_gid, sum(o.counted_amount) as period_spent, count(*)::int as period_orders
      from public.gift_card_customer_orders o
     where o.counts
       and (p_from is null or o.created_at_shop >= p_from)
       and (p_to is null or o.created_at_shop <= p_to)
     group by o.customer_gid),
  m as (
    select c.customer_gid, c.display_name, c.city, c.orders_count, c.counted_orders, c.counted_spent, c.shopify_spent,
           c.last_order_at, g.status as grant_status, s.period_spent, s.period_orders
      from s
      join public.gift_card_customers c on c.customer_gid = s.customer_gid
      left join public.gift_card_grants g on g.program_id = p_program and g.customer_gid = c.customer_gid
     where (s.period_spent > p_min or (p_min_inclusive and s.period_spent = p_min))
       and s.period_orders >= p_min_orders
       and not (p_fresh and coalesce(g.status in ('issued', 'issuing'), false)))
  select jsonb_build_object(
    'total', (select count(*) from m),
    'rows', coalesce((select jsonb_agg(to_jsonb(p) order by p.period_spent, p.customer_gid)
                        from (select * from m order by period_spent, customer_gid offset p_offset limit p_limit) p), '[]'::jsonb));
$$;

revoke all on function public.gift_card_customer_list_range(numeric, boolean, integer, boolean, integer, integer, uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.gift_card_customer_list_range(numeric, boolean, integer, boolean, integer, integer, uuid, timestamptz, timestamptz) to service_role;

commit;

-- check
select public.gift_card_customer_list_range(5000, false, 0, true, 0, 1, null, now() - interval '90 days', now());
