-- Wallet bulk job: big sheets (thousands to lakhs of rows) run as Shopify bulk operations instead of one request
-- per row (lib/wallet-job.ts). Stages: resolve (bulk query of every customer → phone/email to customer id) → lines
-- (ledger lines made in SQL) → credit (bulk mutation) → debit (bulk mutation) → history (bulk metafieldsSet on the
-- customer page) → done. The heavy row work stays in SQL so 1 lakh rows is a few calls, not 1 lakh.
begin;

alter table public.wallet_batches
  add column if not exists mode       text not null default 'rows' check (mode in ('rows', 'job')),
  add column if not exists job_stage  text check (job_stage in ('resolve', 'lines', 'credit', 'debit', 'history', 'done')),
  add column if not exists job_op     text,          -- gid://shopify/BulkOperation/… the stage waits on
  add column if not exists job_note   text;          -- last stage message, shown on the page

alter table public.wallet_batch_rows
  add column if not exists job_seq    integer,       -- line number inside its direction's bulk file (0-based)
  add column if not exists prior_log  text;          -- customer page history before the sheet (first row of a customer)

-- Resolve results in one call: [{row_no, customer_gid, display_name, problem, prior_log}]
create or replace function public.wallet_job_set_rows(p_batch uuid, p_rows jsonb) returns integer
language sql set search_path = '' as $$
  with r as (
    select * from jsonb_to_recordset(p_rows) as x(row_no int, customer_gid text, display_name text, problem text, prior_log text)
  ), u as (
    update public.wallet_batch_rows b
       set customer_gid = coalesce(r.customer_gid, b.customer_gid), display_name = coalesce(r.display_name, b.display_name),
           problem = r.problem, prior_log = r.prior_log
      from r where b.batch_id = p_batch and b.row_no = r.row_no
    returning 1
  ) select count(*)::int from u
$$;

-- Ledger lines for every ready, resolved row (idempotency key '<batch>:<row>' so a second call adds nothing), linked
-- back to the rows, then numbered per direction for the bulk files. Accounts must exist first (wallet_accounts FK).
create or replace function public.wallet_job_make_lines(p_batch uuid, p_actor text) returns integer
language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into public.wallet_lines (customer_gid, direction, kind, amount, expires_on, reason, order_ref, source, batch_id, actor, idempotency_key, status)
  select r.customer_gid, r.direction, r.kind, r.amount, case when r.direction = 'credit' then r.expires_on end, coalesce(r.reason, ''), r.order_ref,
         'bulk', p_batch, p_actor, p_batch::text || ':' || r.row_no, 'pending'
    from public.wallet_batch_rows r
   where r.batch_id = p_batch and r.check_state = 'ready' and r.problem is null and r.customer_gid is not null and r.line_id is null
  on conflict (idempotency_key) do nothing;

  update public.wallet_batch_rows r set line_id = l.id
    from public.wallet_lines l
   where r.batch_id = p_batch and r.line_id is null and l.idempotency_key = p_batch::text || ':' || r.row_no;

  update public.wallet_batch_rows r set job_seq = s.seq
    from (select row_no, (row_number() over (partition by direction order by line_id) - 1)::int as seq
            from public.wallet_batch_rows where batch_id = p_batch and line_id is not null) s
   where r.batch_id = p_batch and r.row_no = s.row_no;

  select count(*) into n from public.wallet_batch_rows where batch_id = p_batch and line_id is not null;
  return n;
end $$;

-- Bulk mutation results in one call: [{seq, ok, txn, after, account, error}] for one direction. Lines Shopify gave no answer
-- for stay pending (the nightly sync finds them in the Shopify history or sends them again).
create or replace function public.wallet_job_apply(p_batch uuid, p_direction text, p_rows jsonb) returns integer
language sql set search_path = '' as $$
  with r as (
    select * from jsonb_to_recordset(p_rows) as x(seq int, ok boolean, txn text, after numeric, account text, error text)
  ), u as (
    update public.wallet_lines l
       set status = case when r.ok then 'synced' else 'failed' end,
           shopify_txn_gid = case when r.ok then r.txn end,
           balance_after = case when r.ok then r.after end,
           error = case when r.ok then null else left(r.error, 500) end,
           synced_at = case when r.ok then now() end
      from r join public.wallet_batch_rows b on b.batch_id = p_batch and b.direction = p_direction and b.job_seq = r.seq
     where l.id = b.line_id and l.status = 'pending'
    returning l.customer_gid, l.balance_after, l.id, r.account
  ), latest as (
    select distinct on (customer_gid) customer_gid, balance_after, account from u where balance_after is not null order by customer_gid, id desc
  ), a as (
    update public.wallet_accounts w set balance = latest.balance_after, last_line_at = now(), shopify_account_gid = coalesce(w.shopify_account_gid, latest.account)
      from latest where w.customer_gid = latest.customer_gid
    returning 1
  ) select count(*)::int from u
$$;

commit;
