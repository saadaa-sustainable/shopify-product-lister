-- Lister DB: "₹5,000+ customers" gift card program + its send ledger (2026-10-08). Additive only.
--   gift_card_programs  + row 'lifetime_5000' (draft: set it live in /giftcards → Edit program to send)
--   gift_card_grants    NEW — one row per program + customer, the lock that stops a second card for the
--                       same customer (like gift_card_orders does per order for Saadaa Sagun)
begin;

insert into public.gift_card_programs
  (slug, name, status, card_value, validity_days, trigger_type, min_order_value, send_after,
   combine_with_offers, notify_customer, note_prefix, design)
values
  ('lifetime_5000', '₹5,000+ customers', 'draft', 500.00, 60, 'manual_batch', 5000.00, 'order_placed',
   false, true, 'Saadaa Thank You', '{"face": "pale-gold", "label": "Thank you gift"}'::jsonb)
on conflict (slug) do nothing;

create table if not exists public.gift_card_grants (
  id             uuid primary key default gen_random_uuid(),
  program_id     uuid not null references public.gift_card_programs(id) on delete restrict,
  customer_gid   text not null,                                   -- gid://shopify/Customer/…
  status         text not null default 'issuing' check (status in ('issuing', 'issued', 'failed')),
  gift_card_id   uuid references public.gift_cards(id) on delete set null,
  gift_card_gid  text,
  batch_id       uuid not null,                                   -- one "Send" click in /giftcards
  actor          text,
  run_id         uuid references public.job_runs(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (program_id, customer_gid)
);
create index if not exists gift_card_grants_batch on public.gift_card_grants (batch_id);
alter table public.gift_card_grants enable row level security;
drop trigger if exists gift_card_grants_touch on public.gift_card_grants;
create trigger gift_card_grants_touch before update on public.gift_card_grants
  for each row execute function public.touch_updated_at();

commit;

-- check
select slug, name, status, card_value, validity_days, trigger_type, min_order_value from public.gift_card_programs where slug = 'lifetime_5000';
select to_regclass('public.gift_card_grants') as gift_card_grants;
