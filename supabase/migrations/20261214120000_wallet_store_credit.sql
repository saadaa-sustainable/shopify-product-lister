-- Lister DB: Wallet = Shopify store credit with a ledger (2026-12-14). Additive only; nothing existing changes.
--   wallet_accounts    NEW — one row per customer whose store credit the Lister has seen (Shopify is the truth
--                            for the balance; this row caches it for the lists)
--   wallet_lines       NEW — the ledger: every credit and debit, from the Lister or read back from Shopify
--                            (spent at checkout, expired, reverted). Append-only: a trigger refuses edits
--                            except the sync fields, and refuses deletes.
--   wallet_batches     NEW — one row per uploaded bulk sheet; only one sheet runs at a time
--   wallet_batch_rows  NEW — every row of a sheet with its check result; a ready row becomes one line
-- Server-only: RLS on, no policies; the Lister reaches these tables with the service-role key.
-- Spec: canvas https://claude.ai/artifact/VoEivYEFJd5Pu1sEABJqDn (board "Supabase · wallet tables").
begin;

create table if not exists public.wallet_accounts (
  customer_gid         text primary key,                      -- gid://shopify/Customer/…
  shopify_account_gid  text unique,                           -- gid://shopify/StoreCreditAccount/… (INR)
  display_name         text not null default '',              -- "Anita S": first name + last initial
  contact_hint         text not null default '',              -- "+91 98•••••412 · ani•••@gmail.com" (masked)
  balance              numeric(12,2) not null default 0,      -- Shopify balance at the last read
  expiring_30d         numeric(12,2) not null default 0,      -- credit left that expires within 30 days
  next_expiry_on       date,
  history_loaded_at    timestamptz,                           -- Shopify history copied into wallet_lines
  last_line_at         timestamptz,
  synced_at            timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists wallet_accounts_balance on public.wallet_accounts (balance desc);
create index if not exists wallet_accounts_next_expiry on public.wallet_accounts (next_expiry_on);
alter table public.wallet_accounts enable row level security;
drop trigger if exists wallet_accounts_touch on public.wallet_accounts;
create trigger wallet_accounts_touch before update on public.wallet_accounts
  for each row execute function public.touch_updated_at();

create table if not exists public.wallet_batches (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,                       -- 'IMP-0001'
  file_name       text not null,
  rows_total      integer not null default 0,
  rows_ready      integer not null default 0,
  rows_to_fix     integer not null default 0,
  amount_total    numeric(14,2) not null default 0,           -- credits minus debits of the ready rows
  status          text not null default 'checked'
                    check (status in ('checked', 'running', 'done', 'failed', 'cancelled')),
  rows_done       integer not null default 0,
  rows_failed     integer not null default 0,
  created_by      text not null,                              -- member email
  confirmed_by    text,
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists wallet_batches_one_running on public.wallet_batches ((true)) where status = 'running';
alter table public.wallet_batches enable row level security;
drop trigger if exists wallet_batches_touch on public.wallet_batches;
create trigger wallet_batches_touch before update on public.wallet_batches
  for each row execute function public.touch_updated_at();
create sequence if not exists public.wallet_batch_code_seq;

create table if not exists public.wallet_lines (
  id               bigserial primary key,                     -- shown as WL-<id>
  customer_gid     text not null references public.wallet_accounts(customer_gid) on delete restrict,
  direction        text not null check (direction in ('credit', 'debit')),
  kind             text not null check (kind in (
                     'goodwill', 'refund', 'promotion', 'compensation', 'other',      -- Lister credits
                     'correction', 'refund_reversal', 'chargeback',                   -- Lister debits ('other' too)
                     'shopify_credit', 'spent', 'expired', 'reverted')),              -- read back from Shopify
  amount           numeric(12,2) not null check (amount > 0),
  balance_after    numeric(12,2),                             -- Shopify balanceAfterTransaction
  expires_on       date,                                      -- credits only; null = never
  reason           text not null default '',                  -- required for Lister lines (checked in the app)
  order_ref        text,                                      -- '#1601204'; required for refund, refund_reversal, chargeback
  team_note        text,
  source           text not null check (source in ('lister', 'bulk', 'shopify')),
  batch_id         uuid references public.wallet_batches(id) on delete restrict,
  actor            text,                                      -- member email; null for Shopify lines
  idempotency_key  text not null unique,                      -- form key, '<batch>:<row>' or the Shopify transaction gid
  status           text not null default 'pending' check (status in ('pending', 'synced', 'failed')),
  shopify_txn_gid  text unique,
  error            text,
  created_at       timestamptz not null default now(),        -- for Shopify lines: the transaction time
  synced_at        timestamptz,
  check (direction = 'credit' or expires_on is null)
);
create index if not exists wallet_lines_customer on public.wallet_lines (customer_gid, created_at desc);
create index if not exists wallet_lines_created on public.wallet_lines (created_at desc);
create index if not exists wallet_lines_status on public.wallet_lines (status) where status <> 'synced';
create index if not exists wallet_lines_batch on public.wallet_lines (batch_id);
alter table public.wallet_lines enable row level security;

-- Append-only: only the sync fields may change, and a line is never deleted.
create or replace function public.wallet_lines_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'wallet_lines is append-only: add a correction line instead';
  end if;
  if (new.customer_gid, new.direction, new.kind, new.amount, new.expires_on, new.reason, new.order_ref,
      new.team_note, new.source, new.batch_id, new.actor, new.idempotency_key, new.created_at)
     is distinct from
     (old.customer_gid, old.direction, old.kind, old.amount, old.expires_on, old.reason, old.order_ref,
      old.team_note, old.source, old.batch_id, old.actor, old.idempotency_key, old.created_at) then
    raise exception 'wallet_lines is append-only: only status, balance_after, shopify_txn_gid, error and synced_at change';
  end if;
  return new;
end $$;
drop trigger if exists wallet_lines_append_only on public.wallet_lines;
create trigger wallet_lines_append_only before update or delete on public.wallet_lines
  for each row execute function public.wallet_lines_guard();

create table if not exists public.wallet_batch_rows (
  batch_id      uuid not null references public.wallet_batches(id) on delete cascade,
  row_no        integer not null,                             -- sheet row number (header = 1)
  raw           jsonb not null,
  customer_gid  text,
  display_name  text,
  direction     text check (direction in ('credit', 'debit')),
  kind          text,
  amount        numeric(12,2),
  reason        text,
  order_ref     text,
  expires_on    date,
  check_state   text not null check (check_state in ('ready', 'to_fix')),
  problem       text,
  line_id       bigint references public.wallet_lines(id) on delete set null,
  primary key (batch_id, row_no)
);
create index if not exists wallet_batch_rows_todo on public.wallet_batch_rows (batch_id, row_no) where check_state = 'ready' and line_id is null;
alter table public.wallet_batch_rows enable row level security;

-- Next sheet code: IMP-0001, IMP-0002, …
create or replace function public.wallet_next_batch_code() returns text language sql set search_path = '' as $$
  select 'IMP-' || lpad(nextval('public.wallet_batch_code_seq')::text, 4, '0')
$$;

-- Overview figures in one call.
create or replace function public.wallet_overview() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'held',          coalesce((select sum(balance) from public.wallet_accounts), 0),
    'holders',       (select count(*) from public.wallet_accounts where balance > 0),
    'expiring_30d',  coalesce((select sum(expiring_30d) from public.wallet_accounts), 0),
    'expiring_customers', (select count(*) from public.wallet_accounts where expiring_30d > 0),
    'given_28d',     coalesce((select sum(amount) from public.wallet_lines where status = 'synced' and direction = 'credit' and source <> 'shopify' and created_at > now() - interval '28 days'), 0),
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
$$;

-- server-only: the app calls these with the service-role key
revoke all on function public.wallet_next_batch_code() from public, anon, authenticated;
revoke all on function public.wallet_overview() from public, anon, authenticated;
grant execute on function public.wallet_next_batch_code() to service_role;
grant execute on function public.wallet_overview() to service_role;

commit;
