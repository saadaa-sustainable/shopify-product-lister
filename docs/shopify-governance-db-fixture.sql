-- Disposable CI database only: minimal dependencies of phase 1.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.change_events(id uuid primary key, area text, op text, occurred_at timestamptz);
