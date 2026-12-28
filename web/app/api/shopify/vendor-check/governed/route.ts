import {NextResponse} from "next/server";
import {getSessionUser} from "@/lib/auth";
import {CHANGE_ID,hashReport,parseReport} from "@/lib/shopify-change-contract";
import {governanceStagingEnabled,stagingDb} from "@/lib/shopify-change-runtime";
import {executionStore,finalizeChange} from "@/lib/shopify-change-store";
import {executeVendorCorrection,vendorFinalReport,vendorOperation} from "@/lib/shopify-change-vendor-pilot";
import {operationHash} from "@/lib/shopify-change-executor";

export const runtime="nodejs";
export const maxDuration=90;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"cache-control":"private, no-store"}});
export async function POST(req:Request){
 if(!governanceStagingEnabled())return json({code:"DISABLED"},404);
 const secret=process.env.AUTH_SECRET;
 const allowed=new Set((process.env.GOVERNANCE_STAGING_OPERATOR_EMAILS??"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean));
 const origin=process.env.GOVERNANCE_STAGING_LISTER_ORIGIN;
 if(!secret||secret.length<32||!origin||!allowed.size)return json({code:"STAGING_CONFIG_REQUIRED"},503);
 if(req.headers.get("origin")!==origin||!req.headers.get("content-type")?.startsWith("application/json"))return json({code:"FORBIDDEN"},403);
 const user=await getSessionUser(),requesterId=user?.email?.trim().toLowerCase();
 if(!requesterId||user?.role!=="admin"||!allowed.has(requesterId))return json({code:"FORBIDDEN"},403);
 let input:{changeId:string;operationId:string;productId:string};
 try{
  const b=await req.json();
  if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).sort().join(",")!=="changeId,operationId,productId"||
    typeof b.changeId!=="string"||!CHANGE_ID.test(b.changeId)||typeof b.operationId!=="string"||!b.operationId||b.operationId.length>100||
    typeof b.productId!=="string"||!/^gid:\/\/shopify\/Product\/[1-9]\d*$/.test(b.productId))throw Error();
  input=b;
 }catch{return json({code:"INVALID_OPERATION"},400);}
 try{
  const db=stagingDb(),{store,operation}=vendorOperation(input.productId,input.operationId);
  const {data:row,error}=await db.from("shopify_changes").select("report,report_hash,requester_id,store,revision,execution").eq("change_id",input.changeId).maybeSingle();
  if(error)return json({code:"REGISTER_UNAVAILABLE"},503);
  if(!row||row.requester_id!==requesterId||row.store!==store||row.revision!==1||row.execution!=="planned")return json({code:"REGISTERED_PLAN_REQUIRED"},409);
  const report=parseReport(row.report);
  if(report.changeId!==input.changeId||hashReport(report)!==row.report_hash||report.category!=="catalog"||report.revision!==1||report.execution!=="planned"||report.theme||report.rollout)return json({code:"PLAN_MISMATCH"},409);
  const {data:ops,error:e}=await db.from("shopify_change_operations").select("operation_id,scope_hash,state").eq("change_id",input.changeId).limit(2);
  if(e)return json({code:"REGISTER_UNAVAILABLE"},503);
  if(!ops||ops.length!==1||ops[0].operation_id!==input.operationId||ops[0].scope_hash!==operationHash(operation)||ops[0].state!=="planned")return json({code:"OPERATION_SCOPE_MISMATCH"},409);
  // The RPC claim rechecks the stored approval, exact scope, expiry, requester,
  // store and verified OKR receipt atomically. No request can mint an approval.
  const result=await executeVendorCorrection(executionStore(db),{...input,requesterId});
  await finalizeChange(db,vendorFinalReport(report,result));
  return json({changeId:input.changeId,outcome:result.outcome,reporting:"queued"},result.outcome==="unknown"?202:200);
 }catch{
  // A failed read-back or database settlement may follow a successful Shopify
  // write. Never tell the operator to retry; reconcile the durable record.
  return json({code:"REVIEW_REGISTER_BEFORE_ANY_RETRY",changeId:input.changeId},409);
 }
}
