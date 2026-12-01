-- Compute watch (owner 1 Dec 2026): the DAM health watch reads this every 10 minutes with this project's
-- public key to tell whether the database disk is throttled (seconds per checkpoint) and Slacks Devesh when
-- compute must go up a size. Returns only cumulative checkpoint counters — no data.
-- Already applied to the live database on 1 Dec 2026; this file records it.
create or replace function public.ops_db_pressure()
returns table (checkpoints bigint, checkpoint_write_ms double precision, stats_reset timestamptz)
language sql stable security definer set search_path = pg_catalog, public
as $$ select (c.num_timed + c.num_requested)::bigint, c.write_time, c.stats_reset from pg_stat_checkpointer c $$;
revoke all on function public.ops_db_pressure() from public;
grant execute on function public.ops_db_pressure() to anon, authenticated, service_role;
