-- REVIEW ONLY: apply after phase 1 in a disposable database. Not a migration.
begin;
create table public.shopify_change_approvals (
 id text primary key, store text not null, requester_id text not null, task_id uuid not null,
 approver_id uuid not null, plan_hash text not null check(plan_hash ~ '^[a-f0-9]{64}$'),
 operations jsonb not null check(jsonb_typeof(operations)='array'),
 approved_at timestamptz not null, expires_at timestamptz not null, revoked_at timestamptz,
 check(expires_at>approved_at and expires_at<=approved_at+interval '30 minutes')
);
alter table public.shopify_changes add column report_hash text;
alter table public.shopify_changes add constraint governed_approval_fk foreign key(approval_id) references public.shopify_change_approvals(id) on delete restrict;
create table public.shopify_change_revisions (
 change_id text references public.shopify_changes(change_id) on delete restrict,
 revision integer check(revision>0),report jsonb not null,report_hash text not null check(report_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),primary key(change_id,revision)
);
alter table public.shopify_change_approvals enable row level security;
alter table public.shopify_change_revisions enable row level security;
revoke all on public.shopify_change_approvals,public.shopify_change_revisions from public,anon,authenticated;
grant select,insert,update on public.shopify_change_approvals to service_role;
grant select,insert on public.shopify_change_revisions to service_role;
-- Approval records must be minted by a trusted, authenticated approval service.
-- This function accepts only that persisted scope, never a client assertion.
create function public.register_governed_shopify_change(p_store text,p_requester text,p_request_key text,p_approval_id text,p_plan_hash text,p_report jsonb,p_report_hash text,p_operations jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.shopify_change_approvals; c public.shopify_changes; cid text:=p_report->>'changeId';
begin
 if p_report->>'execution' is distinct from 'planned' or p_report->>'verification' is distinct from 'unverified'
 or p_report->>'revision' is distinct from '1' or p_report_hash is null or p_report_hash!~'^[a-f0-9]{64}$'
 or p_request_key is null or length(p_request_key) not between 1 and 200 or jsonb_typeof(p_operations) is distinct from 'array'
 then raise exception 'Invalid registration'; end if;
 if jsonb_array_length(p_operations) not between 1 and 10000 or exists(
   select 1 from jsonb_array_elements(p_operations) x where coalesce(length(x->>'operationId'),0)<1 or coalesce(x->>'scopeHash','')!~'^[a-f0-9]{64}$'
 ) then raise exception 'Invalid operation scope'; end if;
 select * into a from public.shopify_change_approvals where id=p_approval_id for update;
 if not found or a.revoked_at is not null or a.approved_at>now() or a.expires_at<=now()
 or a.store is distinct from p_store or a.requester_id is distinct from p_requester or a.plan_hash is distinct from p_plan_hash
 or a.operations is distinct from p_operations or a.task_id::text is distinct from p_report->>'taskId'
 or a.approver_id::text is distinct from p_report->>'approvedByProfileId' then raise exception 'Approval invalid'; end if;
 select * into c from public.shopify_changes where store=p_store and requester_id=p_requester and request_key=p_request_key for update;
 if found then
   if c.approval_id is distinct from p_approval_id or c.approval_hash is distinct from p_plan_hash then raise exception 'Idempotency conflict'; end if;
   return (select report from public.shopify_change_revisions where change_id=c.change_id and revision=1);
 end if;
 insert into public.shopify_changes(change_id,store,request_key,requester_id,task_id,approval_id,approval_hash,approval_expires_at,execution,verification,report,report_hash)
 values(cid,p_store,p_request_key,p_requester,a.task_id,a.id,a.plan_hash,a.expires_at,'planned','unverified',p_report,p_report_hash);
 insert into public.shopify_change_operations(change_id,operation_id,scope_hash)
 select cid,x->>'operationId',x->>'scopeHash' from jsonb_array_elements(p_operations) x;
 insert into public.shopify_change_revisions(change_id,revision,report,report_hash) values(cid,1,p_report,p_report_hash);
 insert into public.shopify_change_deliveries(change_id,destination,revision) select cid,d,1 from unnest(array['okr','master_sheet','lister']) d;
 return p_report;
end;$$;
-- Lock approval then parent, matching registration lock order. The plan scope,
-- original OKR receipt and requester must agree before an operation can start.
create function public.claim_governed_shopify_operation(p_change_id text,p_operation_id text,p_scope_hash text,p_requester text,p_store text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare c public.shopify_changes; a public.shopify_change_approvals; aid text; token uuid;
begin
 select approval_id into aid from public.shopify_changes where change_id=p_change_id;
 if aid is null then return null; end if;
 select * into a from public.shopify_change_approvals where id=aid for update;
 if not found or a.revoked_at is not null or a.approved_at>now() or a.expires_at<=now() then return null; end if;
 select * into c from public.shopify_changes where change_id=p_change_id for update;
 if not found or c.execution<>'planned' or c.approval_id is distinct from a.id or c.requester_id is distinct from p_requester or c.store is distinct from p_store then return null; end if;
 if not exists(select 1 from public.shopify_change_deliveries where change_id=p_change_id and destination='okr' and revision=1 and state='verified' and receipt->>'reportHash'=c.report_hash) then return null; end if;
 update public.shopify_change_operations set state='executing',claim_token=gen_random_uuid()
 where change_id=p_change_id and operation_id=p_operation_id and state='planned' and scope_hash=p_scope_hash returning claim_token into token;
 return token;
end;$$;
create function public.settle_governed_shopify_operation(p_change_id text,p_operation_id text,p_token uuid,p_state text,p_evidence_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_state is null or p_state not in ('applied','no_change','failed','unknown') or (p_state<>'unknown' and coalesce(p_evidence_hash,'')!~'^[a-f0-9]{64}$') then return false; end if;
 perform 1 from public.shopify_changes where change_id=p_change_id and execution='planned' for update;
 if not found then return false; end if;
 update public.shopify_change_operations set state=p_state,evidence=jsonb_build_object('hash',p_evidence_hash)
 where change_id=p_change_id and operation_id=p_operation_id and claim_token=p_token and state='executing';
 return found;
end;$$;
-- Publish one new immutable report revision only after all children have
-- settled. Unknown outcomes remain unknown; no fabricated verified result.
create function public.finalize_governed_shopify_change(p_report jsonb,p_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare c public.shopify_changes; cid text:=p_report->>'changeId'; expected text; v text; n integer;
begin
 select * into c from public.shopify_changes where change_id=cid for update;
 if not found or c.report->>'taskId' is distinct from p_report->>'taskId' or c.report->>'approvedByProfileId' is distinct from p_report->>'approvedByProfileId'
 or c.report->>'category' is distinct from p_report->>'category' or c.report->>'title' is distinct from p_report->>'title'
 or c.report->>'revertsChangeId' is distinct from p_report->>'revertsChangeId' then return false; end if;
 n=(p_report->>'revision')::integer;
 if c.revision=n then return c.report_hash=p_hash and c.report=p_report; end if;
 if c.execution<>'planned' or n is distinct from c.revision+1 or coalesce(p_hash,'')!~'^[a-f0-9]{64}$' then return false; end if;
 if not exists(select 1 from public.shopify_change_operations where change_id=cid)
 or exists(select 1 from public.shopify_change_operations where change_id=cid and state in ('planned','executing')) then return false; end if;
 if exists(select 1 from public.shopify_change_operations where change_id=cid and state='unknown') then expected:='unknown';v:='unverified';
 elsif exists(select 1 from public.shopify_change_operations where change_id=cid and state='failed') then
   expected:=case when exists(select 1 from public.shopify_change_operations where change_id=cid and state='applied') then 'partial' else 'failed' end;v:='failed';
 elsif exists(select 1 from public.shopify_change_operations where change_id=cid and state='applied') then expected:='applied';v:='verified';
 else expected:='no_change';v:='verified';end if;
 if p_report->>'execution' is distinct from expected or p_report->>'verification' is distinct from v then return false;end if;
 insert into public.shopify_change_revisions(change_id,revision,report,report_hash) values(cid,n,p_report,p_hash);
 update public.shopify_changes set revision=n,execution=expected,verification=v,report=p_report,report_hash=p_hash where change_id=cid;
 update public.shopify_change_deliveries set state='blocked',last_error_code='SUPERSEDED' where change_id=cid and revision<n and state='pending';
 insert into public.shopify_change_deliveries(change_id,destination,revision) select cid,d,n from unnest(array['okr','master_sheet','lister']) d;
 return true;
end;$$;
-- A transaction advisory lock serializes lease acquisition. Any uncertain
-- Sheet write quarantines the global Sheet writer; never blindly re-append.
create or replace function public.claim_shopify_change_delivery(p_destination text)
returns setof public.shopify_change_deliveries language plpgsql security invoker set search_path='' as $$
begin
 if p_destination is null or p_destination not in ('okr','master_sheet','lister') then return;end if;
 perform pg_advisory_xact_lock(hashtext('shopify-governance-delivery:'||p_destination));
 if p_destination='master_sheet' and exists(select 1 from public.shopify_change_deliveries where destination=p_destination and state in ('leased','investigate')) then return;end if;
 return query with candidate as (
  select d.change_id,d.destination,d.revision from public.shopify_change_deliveries d join public.shopify_changes c using(change_id)
  where d.destination=p_destination and d.state='pending' and d.due_at<=now() and d.revision=c.revision and c.execution<>'observed'
  and not exists(select 1 from public.shopify_change_deliveries x where x.change_id=d.change_id and x.destination=d.destination and x.state in ('leased','investigate'))
  and (p_destination<>'master_sheet' or exists(select 1 from public.shopify_change_deliveries x where x.change_id=d.change_id and x.revision=d.revision and x.destination='okr' and x.state='verified'))
  order by d.due_at,d.change_id limit 1 for update of d skip locked
 )
 update public.shopify_change_deliveries d set state='leased',attempts=d.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 from candidate k where (d.change_id,d.destination,d.revision)=(k.change_id,k.destination,k.revision) returning d.*;
end;$$;
create function public.shopify_delivery_lease_valid(p_change_id text,p_destination text,p_revision integer,p_token uuid)
returns boolean language sql security invoker set search_path='' as $$
 select exists(select 1 from public.shopify_change_deliveries d join public.shopify_changes c using(change_id)
 where d.change_id=p_change_id and d.destination=p_destination and d.revision=p_revision and c.revision=p_revision and d.state='leased' and d.lease_token=p_token and d.lease_until>now()+interval '30 seconds');
$$;
create function public.settle_shopify_change_delivery(p_change_id text,p_destination text,p_revision integer,p_token uuid,p_state text,p_receipt jsonb,p_due_at timestamptz,p_error text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare h text;
begin
 if p_state is null or p_state not in ('verified','pending','investigate') then return false;end if;
 if p_state='verified' then
  select report_hash into h from public.shopify_change_revisions where change_id=p_change_id and revision=p_revision;
  if h is null or p_receipt->>'reportHash' is distinct from h or p_receipt->>'changeId' is distinct from p_change_id or p_receipt->>'revision' is distinct from p_revision::text or p_receipt->>'destination' is distinct from p_destination or coalesce(trim(p_receipt->>'reference'),'')='' then return false;end if;
 elsif p_state='pending' and p_due_at is null then return false;end if;
 update public.shopify_change_deliveries set state=p_state,receipt=p_receipt,due_at=coalesce(p_due_at,due_at),last_error_code=p_error,lease_until=null
 where change_id=p_change_id and destination=p_destination and revision=p_revision and lease_token=p_token and state='leased' and lease_until>now();
 return found;
end;$$;
revoke all on function public.register_governed_shopify_change(text,text,text,text,text,jsonb,text,jsonb),public.claim_governed_shopify_operation(text,text,text,text,text),public.settle_governed_shopify_operation(text,text,uuid,text,text),public.finalize_governed_shopify_change(jsonb,text),public.shopify_delivery_lease_valid(text,text,integer,uuid),public.settle_shopify_change_delivery(text,text,integer,uuid,text,jsonb,timestamptz,text) from public,anon,authenticated;
grant execute on function public.register_governed_shopify_change(text,text,text,text,text,jsonb,text,jsonb),public.claim_governed_shopify_operation(text,text,text,text,text),public.settle_governed_shopify_operation(text,text,uuid,text,text),public.finalize_governed_shopify_change(jsonb,text),public.shopify_delivery_lease_valid(text,text,integer,uuid),public.settle_shopify_change_delivery(text,text,integer,uuid,text,jsonb,timestamptz,text) to service_role;
commit;
