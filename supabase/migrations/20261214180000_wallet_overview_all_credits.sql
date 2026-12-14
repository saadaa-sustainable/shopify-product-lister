-- Wallet overview: "Given, last 4 weeks" counts every credit, also credit added in Shopify admin, GoKwik or flows
-- (owner, 14 Dec 2026). "Taken back" stays Lister/bulk corrections only; spent and expired have their own figures.
create or replace function public.wallet_overview()
 returns jsonb
 language sql
 stable
 set search_path to ''
as $function$
  select jsonb_build_object(
    'held',          coalesce((select sum(balance) from public.wallet_accounts), 0),
    'holders',       (select count(*) from public.wallet_accounts where balance > 0),
    'expiring_30d',  coalesce((select sum(expiring_30d) from public.wallet_accounts), 0),
    'expiring_customers', (select count(*) from public.wallet_accounts where expiring_30d > 0),
    'given_28d',     coalesce((select sum(amount) from public.wallet_lines where status = 'synced' and direction = 'credit' and created_at > now() - interval '28 days'), 0),
    'spent_28d',     coalesce((select sum(amount) from public.wallet_lines where status = 'synced' and kind = 'spent' and created_at > now() - interval '28 days'), 0),
    'taken_28d',     coalesce((select sum(amount) from public.wallet_lines where status = 'synced' and direction = 'debit' and source <> 'shopify' and created_at > now() - interval '28 days'), 0),
    'expired_28d',   coalesce((select sum(amount) from public.wallet_lines where status = 'synced' and kind = 'expired' and created_at > now() - interval '28 days'), 0),
    'not_synced',    (select count(*) from public.wallet_lines where status <> 'synced'),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week', w, 'given', given, 'spent', spent, 'net', net) order by w)
      from (
        select date_trunc('week', created_at)::date as w,
               sum(amount) filter (where direction = 'credit') as given,
               sum(amount) filter (where direction = 'debit') as spent,
               sum(case when direction = 'credit' then amount else -amount end) as net
        from public.wallet_lines
        where status = 'synced' and created_at > date_trunc('week', now()) - interval '11 weeks'
        group by 1
      ) s), '[]'::jsonb)
  )
$function$;
