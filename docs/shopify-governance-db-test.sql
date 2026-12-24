-- Run only against disposable fixture database after both review schemas.
begin;
do $$
declare
 cid text:='SC-20261206-12345678-1234-1234-1234-123456789ABC';
 tid uuid:='12345678-1234-1234-1234-123456789abc';
 digest text:=repeat('a',64); scope text:=repeat('b',64); next_hash text:=repeat('c',64);
 report jsonb; operations jsonb; lease uuid; token uuid; ret jsonb; delivery public.shopify_change_deliveries;
begin
 report:=jsonb_build_object('schemaVersion',1,'changeId',cid,'taskId',tid::text,'revision',1,'category','discount','title','Fixture','occurredAt','2026-12-06T00:00:00Z','approvedByProfileId',tid::text,'execution','planned','verification','unverified','revertsChangeId',null);
 operations:=jsonb_build_array(jsonb_build_object('operationId','op1','scopeHash',scope));
 insert into public.shopify_change_approvals(id,store,requester_id,task_id,approver_id,plan_hash,operations,approved_at,expires_at)
 values('fixture','example.myshopify.com','requester',tid,tid,digest,operations,now()-interval '1 minute',now()+interval '5 minutes');
 ret:=public.register_governed_shopify_change('example.myshopify.com','requester','req','fixture',digest,report,digest,operations);
 if ret is distinct from report then raise exception 'Registration failed';end if;
 ret:=public.register_governed_shopify_change('example.myshopify.com','requester','req','fixture',digest,report,digest,operations);
 if ret is distinct from report or (select count(*) from public.shopify_change_deliveries where change_id=cid)<>3 then raise exception 'Duplicate registration';end if;
 begin
 perform public.register_governed_shopify_change('example.myshopify.com','requester','req2','fixture',digest,report,digest,operations);
 raise exception 'Approval reused' using errcode='P0002';
 exception when unique_violation then null;end;
 if public.claim_governed_shopify_operation(cid,'op1',scope,'requester','example.myshopify.com') is not null then raise exception 'Missing OKR preflight';end if;
 if exists(select 1 from public.claim_shopify_change_delivery('master_sheet')) then raise exception 'Sheet before OKR';end if;
 select * into delivery from public.claim_shopify_change_delivery('okr');
 lease:=delivery.lease_token;
 if lease is null then raise exception 'Missing OKR lease';end if;
 if public.settle_shopify_change_delivery(cid,'okr',1,gen_random_uuid(),'verified',jsonb_build_object('changeId',cid,'revision',1,'destination','okr','reference','task:'||tid,'reportHash',digest),null,null) then raise exception 'Wrong lease accepted';end if;
 if public.settle_shopify_change_delivery(cid,'okr',1,lease,'verified',jsonb_build_object('changeId',cid,'revision',1,'destination','okr','reference','task:'||tid,'reportHash',scope),null,null) then raise exception 'Wrong digest accepted';end if;
 if not public.settle_shopify_change_delivery(cid,'okr',1,lease,'verified',jsonb_build_object('changeId',cid,'revision',1,'destination','okr','reference','task:'||tid,'reportHash',digest),null,null) then raise exception 'Valid receipt rejected';end if;
 if public.claim_governed_shopify_operation(cid,'op1',digest,'requester','example.myshopify.com') is not null then raise exception 'Wrong operation scope accepted';end if;
 token:=public.claim_governed_shopify_operation(cid,'op1',scope,'requester','example.myshopify.com');
 if token is null or public.claim_governed_shopify_operation(cid,'op1',scope,'requester','example.myshopify.com') is not null then raise exception 'One-time claim failure';end if;
 if public.settle_governed_shopify_operation(cid,'op1',gen_random_uuid(),'applied',scope) then raise exception 'Wrong operation claim token';end if;
 if not public.settle_governed_shopify_operation(cid,'op1',token,'unknown',null) then raise exception 'Unknown settlement failed';end if;
 if public.finalize_governed_shopify_change(report||'{"revision":2,"execution":"applied","verification":"verified"}',next_hash) then raise exception 'Unknown mutation marked verified';end if;
 if not public.finalize_governed_shopify_change(report||'{"revision":2,"execution":"unknown","verification":"unverified"}',next_hash) then raise exception 'Unknown finalization failed';end if;
 select * into delivery from public.claim_shopify_change_delivery('okr');
 if delivery.revision<>2 then raise exception 'Latest revision not selected';end if;
 if not public.settle_shopify_change_delivery(cid,'okr',2,delivery.lease_token,'verified',jsonb_build_object('changeId',cid,'revision',2,'destination','okr','reference','task:'||tid,'reportHash',next_hash),null,null) then raise exception 'Second receipt rejected';end if;
 select * into delivery from public.claim_shopify_change_delivery('master_sheet');
 if delivery.revision<>2 or delivery.lease_token is null then raise exception 'Sheet lease missing';end if;
 if exists(select 1 from public.claim_shopify_change_delivery('master_sheet')) then raise exception 'Duplicate sheet lease';end if;
 update public.shopify_change_deliveries set lease_until=now()-interval '1 minute' where change_id=cid and destination='master_sheet' and revision=2;
 perform public.quarantine_expired_shopify_deliveries();
 if (select state from public.shopify_change_deliveries where change_id=cid and destination='master_sheet' and revision=2)<>'investigate' then raise exception 'Lease not quarantined';end if;
 if exists(select 1 from public.claim_shopify_change_delivery('master_sheet')) then raise exception 'Quarantine bypass';end if;
 if has_table_privilege('authenticated','public.shopify_change_approvals','INSERT') or has_function_privilege('anon','public.claim_governed_shopify_operation(text,text,text,text,text)','EXECUTE') then raise exception 'Unauthorized grant';end if;
 raise notice 'PASS: registration/idempotency, scope/approval, receipts, one-time operations, unknown settlement, latest revision, sheet lease/quarantine, grants';
end;$$;
rollback;
