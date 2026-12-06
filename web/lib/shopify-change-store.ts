import type { SupabaseClient } from "@supabase/supabase-js";
import {type Report,type Receipt,type Destination,parseReport,hashReport,verifyReceipt} from "./shopify-change-contract";
import {type Claim,type DeliveryStore,type Transport,DeliveryConflict} from "./shopify-change-outbox";
type Db=SupabaseClient;
function check(e:unknown){if(e)throw new Error("GOVERNANCE_DB_OPERATION_FAILED");}
export async function claimDelivery(db:Db,destination:Destination):Promise<Claim|null>{
 const {data,error}=await db.rpc("claim_shopify_change_delivery",{p_destination:destination});check(error);
 if(!data?.length)return null;
 if(data.length!==1)throw Error("Unexpected lease count");
 const d=data[0];
 const {data:rev,error:re}=await db.from("shopify_change_revisions").select("report,report_hash").eq("change_id",d.change_id).eq("revision",d.revision).single();
 check(re);
 const report=parseReport(rev?.report);
 if(hashReport(report)!==rev?.report_hash||report.changeId!==d.change_id||report.revision!==d.revision||d.destination!==destination||typeof d.lease_token!=="string")throw Error("Corrupt delivery claim");
 return {report,destination,leaseToken:d.lease_token,attempts:d.attempts};
}
export function deliveryStore(db:Db):DeliveryStore{
 async function settle(c:Claim,state:string,receipt:Receipt|null,dueAt:string|null,reason:string|null){
  if(receipt&&!verifyReceipt(c.report,c.destination,receipt))throw Error("Invalid settlement receipt");
  const {data,error}=await db.rpc("settle_shopify_change_delivery",{p_change_id:c.report.changeId,p_destination:c.destination,p_revision:c.report.revision,p_token:c.leaseToken,p_state:state,p_receipt:receipt,p_due_at:dueAt,p_error:reason});check(error);
  if(data!==true)throw Error("Delivery settlement lease lost");
 }
 return {verified:(c,r)=>settle(c,"verified",r,null,null),retry:(c,d,r)=>settle(c,"pending",null,d,r),investigate:(c,r)=>settle(c,"investigate",null,null,r)};
}
export async function assertDeliveryLease(db:Db,c:Claim){
 const {data,error}=await db.rpc("shopify_delivery_lease_valid",{p_change_id:c.report.changeId,p_destination:c.destination,p_revision:c.report.revision,p_token:c.leaseToken});check(error);
 if(data!==true)throw Error("Delivery lease expired");
}
export async function quarantineExpired(db:Db){const {error}=await db.rpc("quarantine_expired_shopify_deliveries");check(error);}
export function listerTransport(db:Db):Transport{
 return {async read(r){
  const {data,error}=await db.from("shopify_change_revisions").select("report,report_hash").eq("change_id",r.changeId).eq("revision",r.revision).maybeSingle();
  check(error);
  if(!data)throw new DeliveryConflict("LISTER_REPORT_MISSING");
  const actual=parseReport(data.report);
  if(hashReport(actual)!==hashReport(r)||data.report_hash!==hashReport(r))throw new DeliveryConflict("LISTER_REPORT_CONFLICT");
  return {changeId:r.changeId,revision:r.revision,destination:"lister",reference:"change:"+r.changeId,reportHash:data.report_hash};
 },async write(){throw new DeliveryConflict("LISTER_RECEIPT_REQUIRES_DURABLE_REVISION");}};
}

import type {ExecutionStore} from "./shopify-change-executor";
export function executionStore(db:Db):ExecutionStore{
 return {
  async register(i){const {data,error}=await db.rpc("register_governed_shopify_change",{p_store:i.store,p_requester:i.requesterId,p_request_key:i.requestKey,p_approval_id:i.approvalId,p_plan_hash:i.planHash,p_report:i.report,p_report_hash:i.reportHash,p_operations:i.operations});check(error);return parseReport(data);},
  async claim(changeId,operationId,scopeHash,requesterId,store){const {data,error}=await db.rpc("claim_governed_shopify_operation",{p_change_id:changeId,p_operation_id:operationId,p_scope_hash:scopeHash,p_requester:requesterId,p_store:store});check(error);return typeof data==="string"?data:null;},
  async settle(changeId,operationId,token,result){const {data,error}=await db.rpc("settle_governed_shopify_operation",{p_change_id:changeId,p_operation_id:operationId,p_token:token,p_state:result.outcome,p_evidence_hash:result.evidenceHash});check(error);if(data!==true)throw Error("Operation settlement lease lost");}
 };
}
export async function finalizeChange(db:Db,report:Report){
 const r=parseReport(report);const {data,error}=await db.rpc("finalize_governed_shopify_change",{p_report:r,p_hash:hashReport(r)});check(error);if(data!==true)throw Error("Finalization rejected");
}
