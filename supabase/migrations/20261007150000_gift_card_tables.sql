-- Lister DB: the 4 gift card tables (2026-10-07). Additive except one rename; nothing deleted.
--   gift_card_programs  NEW  — who gets a card, how much, when (Saadaa Sagun = row 1)
--   gift_card_orders    RENAMED from gift_card_issues (0 rows) — one row per order a program checked
--   gift_cards          NEW  — every card on the store, mirrored from Shopify (last 4 chars only)
--   gift_card_events    NEW  — history: claimed, issued, emailed, redeemed, revoked …
-- A view named gift_card_issues stays for the live code until the code PR ships, then gets dropped.
begin;

alter table public.gift_card_issues rename to gift_card_orders;

create table if not exists public.gift_card_programs (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique check (slug ~ '^[a-z0-9_]+$'),   -- 'saadaa_sagun' (= gift_card_orders.program)
  name                 text not null,                                       -- 'Saadaa Sagun'
  status               text not null default 'draft'
                         check (status in ('draft', 'live', 'paused', 'archived')),
  card_value           numeric(12,2) not null check (card_value > 0),
  currency             text not null default 'INR',
  validity_days        integer check (validity_days > 0),                   -- null = never expires
  trigger_type         text not null
                         check (trigger_type in ('order_value', 'product_in_order', 'manual_batch')),
  min_order_value      numeric(12,2),
  trigger_product_gids text[] not null default '{}',                        -- products that mark a qualifying order
  send_after           text not null default 'delivered'
                         check (send_after in ('order_placed', 'delivered')),
  combine_with_offers  boolean not null default false,
  notify_customer      boolean not null default true,
  note_prefix          text not null,                                       -- gift card note, e.g. 'Saadaa Sagun'
  design               jsonb not null default '{}'::jsonb,                  -- card face: colours, label
  created_by           uuid references public.members(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
alter table public.gift_card_programs enable row level security;
drop trigger if exists gift_card_programs_touch on public.gift_card_programs;
create trigger gift_card_programs_touch before update on public.gift_card_programs
  for each row execute function public.touch_updated_at();

insert into public.gift_card_programs
  (slug, name, status, card_value, validity_days, trigger_type, min_order_value, trigger_product_gids,
   send_after, combine_with_offers, notify_customer, note_prefix, design)
values
  ('saadaa_sagun', 'Saadaa Sagun', 'draft', 500.00, 60, 'product_in_order', 1499.00,
   array['gid://shopify/Product/10331064959222', 'gid://shopify/Product/10331009024246'],
   'delivered', false, true, 'Saadaa Sagun',
   '{"face": "yellow", "label": "SAADAA SAGUN"}'::jsonb)
on conflict (slug) do nothing;

alter table public.gift_card_orders add column if not exists program_id uuid
  references public.gift_card_programs(id) on delete restrict;
update public.gift_card_orders i set program_id = p.id
  from public.gift_card_programs p where p.slug = i.program and i.program_id is null;
create index if not exists gift_card_orders_program_id on public.gift_card_orders (program_id);
alter table public.gift_card_orders drop constraint if exists gift_card_issues_program_check;
alter table public.gift_card_orders add constraint gift_card_orders_program_slug check (program ~ '^[a-z0-9_]+$');

-- Every gift card on the store (program + manual), mirrored from Shopify by the nightly sync.
-- Shopify stays the source of truth for the code and balance; never the full code here.
create table if not exists public.gift_cards (
  id                     uuid primary key default gen_random_uuid(),
  shopify_gift_card_gid  text not null unique,                    -- gid://shopify/GiftCard/…
  last_characters        text not null,                           -- 'fh22'
  program_id             uuid references public.gift_card_programs(id) on delete set null,
  source                 text not null default 'manual' check (source in ('program', 'manual')),
  customer_gid           text,
  initial_value          numeric(12,2) not null,
  balance                numeric(12,2) not null,
  currency               text not null default 'INR',
  status                 text not null default 'active' check (status in ('active', 'used', 'expired', 'disabled')),
  expires_on             date,
  issued_at              timestamptz,                             -- Shopify createdAt
  notified_at            timestamptz,
  disabled_at            timestamptz,
  disabled_reason        text,
  note                   text,
  last_synced_at         timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index if not exists gift_cards_program on public.gift_cards (program_id);
create index if not exists gift_cards_status  on public.gift_cards (status);
alter table public.gift_cards enable row level security;
drop trigger if exists gift_cards_touch on public.gift_cards;
create trigger gift_cards_touch before update on public.gift_cards
  for each row execute function public.touch_updated_at();

alter table public.gift_card_orders add column if not exists gift_card_id uuid
  references public.gift_cards(id) on delete set null;

-- History of every card and order: issued, emailed, redeemed, balance changed, revoked, expired …
create table if not exists public.gift_card_events (
  id                  bigserial primary key,
  program_id          uuid references public.gift_card_programs(id) on delete set null,
  gift_card_id        uuid references public.gift_cards(id) on delete cascade,
  gift_card_order_id  uuid references public.gift_card_orders(id) on delete cascade,
  event               text not null check (event in
                        ('claimed', 'issued', 'emailed', 'redeemed', 'balance_changed', 'revoked', 'expired', 'failed', 'skipped', 'synced')),
  amount              numeric(12,2),
  meta                jsonb not null default '{}'::jsonb,
  actor               text not null default 'nightly',
  run_id              uuid references public.job_runs(id) on delete set null,
  created_at          timestamptz not null default now()
);
create index if not exists gift_card_events_card  on public.gift_card_events (gift_card_id, created_at desc);
create index if not exists gift_card_events_order on public.gift_card_events (gift_card_order_id, created_at desc);
alter table public.gift_card_events enable row level security;

-- Compat: live code (PR #53) still reads/writes gift_card_issues. Auto-updatable view → upsert
-- with on conflict (program, order_gid) passes through to gift_card_orders. Drop after the code PR.
create view public.gift_card_issues with (security_invoker = true) as select * from public.gift_card_orders;
revoke all on public.gift_card_issues from anon, authenticated;

commit;

-- check
select slug, name, status, card_value, validity_days, send_after, combine_with_offers from public.gift_card_programs;
select json_build_object(
  'gift_cards', to_regclass('public.gift_cards'), 'gift_card_events', to_regclass('public.gift_card_events'),
  'gift_card_orders', to_regclass('public.gift_card_orders'), 'gift_card_issues_compat_view', to_regclass('public.gift_card_issues')) as tables;
