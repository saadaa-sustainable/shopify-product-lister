-- REVIEW-ONLY DDL. Do not apply to a live database. Generate a real migration
-- with the linked CLI after schema review and staging approval.
begin;
create table public.shopify_changes (
  change_id text primary key check (change_id ~ '^SC-[0-9]{8}-[0-9A-F-]{36}$'),
  store text not null,
  request_key text not null,
  requester_id text not null,
  task_id uuid,
  approval_id text unique,
  approval_hash text,
  approval_expires_at timestamptz,
  revision integer not null default 1 check (revision > 0),
  execution text not null check (execution in ('planned','applied','partial','failed','unknown','no_change','observed')),
  verification text not null default 'unverified' check (verification in ('unverified','verified','failed')),
  report jsonb,
  observed_event_id uuid unique references public.change_events(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(store,requester_id,request_key),
  check (execution = 'observed' or (task_id is not null and approval_id is not null and approval_hash is not null and approval_expires_at is not null))
);
create table public.shopify_change_operations (
  change_id text references public.shopify_changes(change_id) on delete restrict,
  operation_id text,
  scope_hash text not null,
  state text not null default 'planned' check (state in ('planned','executing','applied','failed','unknown','no_change')),
  claim_token uuid,
  evidence jsonb,
  primary key(change_id,operation_id)
);
create table public.shopify_change_deliveries (
  change_id text references public.shopify_changes(change_id) on delete restrict,
  destination text check (destination in ('okr','master_sheet','lister')),
  revision integer check (revision > 0),
  state text not null default 'pending' check (state in ('pending','leased','verified','investigate','blocked')),
  attempts integer not null default 0,
  due_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  receipt jsonb,
  last_error_code text,
  primary key(change_id,destination,revision)
);
create index shopify_change_delivery_due on public.shopify_change_deliveries(due_at) where state='pending';
alter table public.shopify_changes enable row level security;
alter table public.shopify_change_operations enable row level security;
alter table public.shopify_change_deliveries enable row level security;
revoke all on public.shopify_changes,public.shopify_change_operations,public.shopify_change_deliveries from public,anon,authenticated;
grant select,insert,update on public.shopify_changes,public.shopify_change_operations,public.shopify_change_deliveries to service_role;
-- Claim only current revisions. Serialize by destination for Sheets in the
-- eventual adapter; never automatically reclaim an expired external-write lease.
create function public.claim_shopify_change_delivery(p_destination text)
returns setof public.shopify_change_deliveries language sql security invoker set search_path='' as $$
  with candidate as (
    select d.change_id,d.destination,d.revision
    from public.shopify_change_deliveries d join public.shopify_changes c using(change_id)
    where d.destination=p_destination and d.state='pending' and d.due_at<=now()
      and d.revision=c.revision and c.execution<>'observed'
      and not exists(select 1 from public.shopify_change_deliveries x where x.change_id=d.change_id and x.destination=d.destination and x.state in ('leased','investigate'))
    order by d.due_at,d.change_id limit 1 for update of d skip locked
  )
  update public.shopify_change_deliveries d set state='leased',attempts=d.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
  from candidate k where (d.change_id,d.destination,d.revision)=(k.change_id,k.destination,k.revision) returning d.*;
$$;
create function public.quarantine_expired_shopify_deliveries() returns void language sql security invoker set search_path='' as $$
  update public.shopify_change_deliveries set state='investigate',last_error_code='LEASE_EXPIRED'
  where state='leased' and lease_until<=now();
$$;
revoke all on function public.claim_shopify_change_delivery(text),public.quarantine_expired_shopify_deliveries() from public,anon,authenticated;
grant execute on function public.claim_shopify_change_delivery(text),public.quarantine_expired_shopify_deliveries() to service_role;
-- Existing recordChange() / writeThemeFile() event hook. Capture candidates,
-- never infer approval or execution evidence. Legacy reporting stays active.
create function public.observe_lister_change() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.area in ('users','website') or new.op='sign_in' then return new; end if;
  insert into public.shopify_changes(change_id,store,request_key,requester_id,execution,observed_event_id)
  values ('SC-'||to_char(new.occurred_at at time zone 'Asia/Kolkata','YYYYMMDD')||'-'||upper(new.id::text),
          'saadaa-design.myshopify.com','observed:'||new.id::text,'unverified','observed',new.id)
  on conflict(observed_event_id) do nothing;
  return new;
end;
$$;
revoke all on function public.observe_lister_change() from public,anon,authenticated;
grant execute on function public.observe_lister_change() to service_role;
-- Trigger installation is explicitly deferred: a shadow trigger must be load
-- tested and scoped against legacy event sources first.
-- create trigger observe_lister_change after insert on public.change_events
-- for each row execute function public.observe_lister_change();
commit;
