-- Lister DB phase 1 (2026-10-07): additive only — no drops, no renames.
-- Steps 1, 2, 3, 4, 6, 9 of lister-db-review/migration-plan.md.
begin;
-- -------------------------------------------------------------------------------------
-- STEP 1 — register the nightly tasks that are missing (URGENT: before 2026-10-07 20:30 UTC)
-- Code: lib/lister-db.ts startRun() also upserts the job key (so this never recurs);
--       app/api/cron/nightly/route.ts + lib/nightly-view.ts rename 'ab-stock-sync' -> 'ab_stock_sync'.
-- Rollback: delete from jobs where key in (...) and not exists (select 1 from job_runs r where r.job_key = jobs.key);
-- -------------------------------------------------------------------------------------
insert into public.jobs (key, title, schedule, enabled) values
  ('nightly.sagun_gift_cards', 'Saadaa Sagun gift cards', '30 20 * * *', true),
  ('nightly.ab_stock_sync',    'A/B copy stock sync',     '30 20 * * *', true),
  ('nightly.ab-stock-sync',    'A/B copy stock sync (old key, remove after rename ships)', '30 20 * * *', true)
on conflict (key) do nothing;
-- If the code rename ships before tonight, the 'nightly.ab-stock-sync' row can be left out.


-- -------------------------------------------------------------------------------------
-- STEP 2 — indexes for real query patterns (own file each; concurrently = no table lock)
-- Code: none.  Rollback: drop index concurrently ...;
-- -------------------------------------------------------------------------------------
create index if not exists snapshots_sha256          on public.snapshots (sha256);           -- saveSnapshot() dedupe lookup
create index if not exists change_events_occurred_at on public.change_events (occurred_at desc); -- runWindowCounts(), global feed


-- -------------------------------------------------------------------------------------
-- STEP 3 — close stale runs + shared updated_at trigger + revoke default grants
-- Code: app/api/cron/nightly/route.ts calls rpc('close_stale_runs') before startRun('nightly').
-- Rollback: restore the previous apply_retention() body (kept below as comment), drop close_stale_runs,
--           re-grant (grant all on all tables in schema public to anon, authenticated;) if anything breaks
--           (nothing should: the app only uses service_role).
-- -------------------------------------------------------------------------------------
create or replace function public.close_stale_runs() returns integer
language sql security definer set search_path = '' as $$
  with closed as (
    update public.job_runs
       set status = 'failed', finished_at = now(),
           error  = coalesce(error, 'timed out (no finish recorded)')
     where status = 'running' and started_at < now() - interval '15 minutes'
    returning 1)
  select count(*)::int from closed;
$$;
revoke all on function public.close_stale_runs() from public, anon, authenticated;
grant execute on function public.close_stale_runs() to service_role;

create or replace function public.apply_retention() returns void
language sql security definer set search_path = '' as $$
  select public.close_stale_runs();
  delete from public.job_runs where started_at < now() - interval '1 year';
  delete from public.drafts   where updated_at < now() - interval '30 days';
  delete from public.snapshots s
   using (select id, row_number() over (partition by key order by created_at desc) as rn
            from public.snapshots) r
   where s.id = r.id and r.rn > 10 and s.created_at < now() - interval '90 days';
  -- bucket objects are NOT deleted here (Storage API only) — see migration-plan step 12
$$;
-- previous body = the same minus the first `select public.close_stale_runs();` line.

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;


-- -------------------------------------------------------------------------------------
-- STEP 4 — change_events vocabulary: add `op`, normalise target_kind, constrain area
-- Code: lib/lister-db.ts (ChangeInput.op, changeOp(action) mirroring the CASE below; KINDS map
--       'file'->'media'), lib/theme-file.ts (op 'write', kind 'theme_file').
-- Rollback: alter table ... drop constraint ...; alter table change_events drop column op;
--           update change_events set target_kind='file' where target_kind='media'; (and 'theme')
-- -------------------------------------------------------------------------------------
alter table public.change_events add column if not exists op text;

update public.change_events set op = case
    when area = 'website'                                  then case when action = 'live' then 'publish' else 'other' end
                                                           -- website rows carry the sheet *status* in action
    when action ~* '(delet|remov)'                         then 'delete'
    when action ~* 'unpublish'                             then 'unpublish'
    when action ~* 'publish' or action = 'live'            then 'publish'
    when action ~* '(pushed|drawer menu)'                  then 'push'
    when action ~* '(synced|re-applied)'                   then 'sync'
    when action ~* 'applied'                               then 'apply'
    when action ~* 'cleared'                               then 'clear'
    when action ~* 'rebuilt'                               then 'rebuild'
    when action = 'write'                                  then 'write'
    when action ~* 'issued'                                then 'issue'
    when action ~* 'revoked'                               then 'revoke'
    when action ~* 'signed in'                             then 'sign_in'
    when action ~* '(creat|added|upload|duplicat|launch)'  then 'create'
    when action ~* '(updat|changed|renam|reorder|enabled|disabled|saved|metafield)' then 'update'
    else 'other' end
 where op is null;
-- ~11.4k rows, one pass. Dry-run as a SELECT on 2026-10-07 (live data): create 6,030 · update 2,801 ·
-- delete 1,426 · publish 722 · other 321 (all website statuses logged/ongoing/review/post-launch) ·
-- write 35 · push 30 · apply 16 · rebuild 13 · clear 13 · sync 14 · sign_in 10. Re-check 'other' before 4b:
--   select area, action, count(*) from change_events where op = 'other' group by 1,2 order by 3 desc;

-- (phase 2) update public.change_events set target_kind = 'media'      where target_kind = 'file';
-- (phase 2) update public.change_events set target_kind = 'theme_file' where target_kind = 'theme';

-- 4b (change_events op/area/target_kind checks + upload_rows status check) moved to phase 2:
-- they must wait until the new code ships, or today's code (which still writes 'file'/'theme') would be rejected.

-- -------------------------------------------------------------------------------------
-- STEP 6 — gift_card_issues (replaces the 4-table draft in docs/supabase/gift_cards_schema.sql)
-- Code: lib/sagun-gift-cards.ts (claim -> create -> mark), lib/giftcards.ts (read stages).
-- Rollback: stop writing (code revert). Do NOT drop once real cards are recorded — it is the money ledger.
-- -------------------------------------------------------------------------------------
create table if not exists public.gift_card_issues (
  id                  uuid primary key default gen_random_uuid(),
  program             text not null check (program in ('saadaa_sagun')),
  order_gid           text not null,
  order_name          text not null,
  customer_gid        text,
  status              text not null default 'issuing'
                        check (status in ('issuing','issued','failed','revoked','not_eligible')),
  gift_card_gid       text unique,
  amount              numeric(12,2) not null check (amount > 0),
  currency            text not null default 'INR',
  expires_on          date,
  notified            boolean not null default false,
  not_eligible_reason text,
  revoke_reason       text,
  used_before_revoke  numeric(12,2),
  run_id              uuid references public.job_runs(id) on delete set null,
  claimed_at          timestamptz not null default now(),
  issued_at           timestamptz,
  revoked_at          timestamptz,
  updated_at          timestamptz not null default now(),
  unique (program, order_gid)
);
create index if not exists gift_card_issues_status on public.gift_card_issues (program, status);
create index if not exists gift_card_issues_run    on public.gift_card_issues (run_id);
alter table public.gift_card_issues enable row level security;
create trigger gift_card_issues_touch before update on public.gift_card_issues
  for each row execute function public.touch_updated_at();
-- Backfill (optional): one row per order already tagged sagun-gc-sent, from Shopify
-- (order gid/name, custom.sagun_gift_card_id) — a one-off script, status 'issued' / 'revoked'.


-- -------------------------------------------------------------------------------------
-- STEP 9 — members becomes the source of truth
-- Code: lib/user-store.ts + lib/auth.ts read members (sheet becomes an export), lib/lister-db.ts MemberPatch.
-- Rollback: env USERS_SOURCE=sheet (the sheet keeps being written during parity); new columns are harmless.
-- -------------------------------------------------------------------------------------
alter table public.members add column if not exists sort_order integer;
alter table public.members add column if not exists updated_at timestamptz not null default now();
update public.members set sort_order = position::int where sort_order is null and position ~ '^\d+$';
-- (phase 2) alter table public.members add constraint members_email_lower check (email = lower(email)) not valid;
-- (phase 2) alter table public.members validate constraint members_email_lower;
create trigger members_touch before update on public.members
  for each row execute function public.touch_updated_at();
alter table public.jobs add column if not exists state jsonb not null default '{}'::jsonb;   -- resume cursors (Loox)
alter table public.jobs add column if not exists updated_at timestamptz not null default now();
create trigger jobs_touch before update on public.jobs for each row execute function public.touch_updated_at();



commit;
-- check
select key from public.jobs where key like 'nightly.%' order by key;
select count(*) filter (where op is not null) as events_with_op, count(*) as events from public.change_events;
select to_regclass('public.gift_card_issues') as gift_card_issues;
