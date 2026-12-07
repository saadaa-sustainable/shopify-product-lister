import {createHmac,randomUUID,timingSafeEqual} from "node:crypto";
import {type Plan,type Report,parseReport,hashReport,planHash,newChangeId,canonicalJson} from "./shopify-change-contract";
import {operationHash} from "./shopify-change-executor";
import {vendorOperation} from "./shopify-change-vendor-pilot";
type Env=Record<string,string|undefined>;
export type Identity={email:string;role:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRODUCT=/^gid:\/\/shopify\/Product\/[1-9]\d*$/;
const EMAIL=/^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@saadaa\.in$/;
const PREVIEW_TTL=10*60_000;
export function approvalIdentity(user:Identity|null,env:Env=process.env){
 if(env.SHOPIFY_GOVERNANCE_STAGING!=="1"||env.VERCEL_ENV==="production"||(env.AUTH_SECRET??"").length<32)throw Error("APPROVAL_CONFIG_REQUIRED");
 const email=user?.email?.trim().toLowerCase();
 if(!email||user?.role!=="admin"||!EMAIL.test(email))throw Error("APPROVAL_FORBIDDEN");
 const operators=new Set((env.GOVERNANCE_STAGING_OPERATOR_EMAILS??"").split(",").map(x=>x.trim().toLowerCase()));
 const founders=new Set((env.GOVERNANCE_STAGING_FOUNDER_EMAILS??"").split(",").map(x=>x.trim().toLowerCase()));
 // Server-side explicit mapping from an authenticated staging founder email
 // to a verified OKR fixture profile UUID. Client cannot supply the actor ID.
 let map:Record<string,unknown>;
 try{map=JSON.parse(env.GOVERNANCE_STAGING_APPROVER_PROFILES??"{}");}catch{throw Error("APPROVAL_CONFIG_REQUIRED");}
 if(!map||typeof map!=="object"||Array.isArray(map))throw Error("APPROVAL_CONFIG_REQUIRED");
 const profile=map[email];
 if(!operators.has(email)||!founders.has(email)||typeof profile!=="string"||!UUID.test(profile))throw Error("APPROVAL_FORBIDDEN");
 return {email,profile};
}
export type ApprovalPreview={requestId:string;changeId:string;operationId:string;productId:string;taskId:string;reason:string;store:string;requester:string;approverId:string;planHash:string;createdAt:number;expiresAt:number};
export type ApprovalRegistration={approvalId:string;requestKey:string;report:Report;reportHash:string;planHash:string;operations:{operationId:string;scopeHash:string}[];store:string;requesterId:string;previewHash:string;previewExpiresAt:string};
function secret(env:Env){
 const k=env.GOVERNANCE_STAGING_APPROVAL_SECRET;
 if(!k||k.length<32||k===env.AUTH_SECRET||k===env.SHOPIFY_GOVERNANCE_REPORT_SECRET)throw Error("APPROVAL_CONFIG_REQUIRED");return k;
}
function sign(payload:string,k:string){return createHmac("sha256",k).update("vendor-approval-v1."+payload).digest("hex");}
function validateInput(x:unknown){
 const r=x as {taskId?:unknown;productId?:unknown;reason?:unknown};
 if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).sort().join(",")!=="productId,reason,taskId"||
 typeof r.taskId!=="string"||!UUID.test(r.taskId)||typeof r.productId!=="string"||!PRODUCT.test(r.productId)||
 typeof r.reason!=="string"||r.reason.trim().length<5||r.reason.trim().length>180||/[\x00-\x1f]/.test(r.reason))throw Error("INVALID_APPROVAL_INPUT");
 return {taskId:r.taskId.toLowerCase(),productId:r.productId,reason:r.reason.trim()};
}
function vendorPlan(v:{store:string;taskId:string;requester:string;productId:string;operationId:string},env:Env):Plan{
 const op=vendorOperation(v.productId,v.operationId,env);
 if(op.store!==v.store)throw Error("APPROVAL_SCOPE_CHANGED");
 return {store:v.store,taskId:v.taskId,requestedBy:v.requester,operations:[op.operation]};
}
export function previewApproval(input:unknown,user:Identity|null,env:Env=process.env,now=Date.now()){
 const actor=approvalIdentity(user,env),r=validateInput(input),k=secret(env),requestId=randomUUID(),operationId="vendor:"+requestId;
 const {store}=vendorOperation(r.productId,operationId,env);
 const base={...r,requestId,operationId,changeId:newChangeId(new Date(now)),store,requester:actor.email,approverId:actor.profile,createdAt:now,expiresAt:now+PREVIEW_TTL};
 const preview:ApprovalPreview={...base,planHash:planHash(vendorPlan(base,env))};
 const payload=Buffer.from(canonicalJson(preview)).toString("base64url");
 return {preview,challenge:payload+"."+sign(payload,k)};
}
// Preview is stateless, but approval registration is atomic and keyed by the
// signed request UUID. A replay returns the same registration, never new scope.
export function confirmedApproval(challenge:unknown,confirmation:unknown,user:Identity|null,env:Env=process.env,now=Date.now()):ApprovalRegistration{
 const actor=approvalIdentity(user,env),k=secret(env);
 if(typeof challenge!=="string"||challenge.length>4096||confirmation!=="APPROVE EXACT STAGING VENDOR CHANGE")throw Error("EXPLICIT_CONFIRMATION_REQUIRED");
 const parts=challenge.split(".");
 if(parts.length!==2||!/^[a-zA-Z0-9_-]+$/.test(parts[0])||!/^[a-f0-9]{64}$/.test(parts[1])||!timingSafeEqual(Buffer.from(parts[1],"hex"),Buffer.from(sign(parts[0],k),"hex")))throw Error("APPROVAL_CHALLENGE_INVALID");
 const v=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8")) as ApprovalPreview;
 if(v.requester!==actor.email||v.approverId!==actor.profile||!UUID.test(v.requestId)||v.operationId!=="vendor:"+v.requestId||
 !Number.isSafeInteger(v.createdAt)||!Number.isSafeInteger(v.expiresAt)||v.createdAt>now||v.expiresAt<=now||v.expiresAt-v.createdAt!==PREVIEW_TTL)throw Error("APPROVAL_CHALLENGE_EXPIRED_OR_MISMATCH");
 validateInput({taskId:v.taskId,productId:v.productId,reason:v.reason});
 const plan=vendorPlan(v,env),digest=planHash(plan);
 if(digest!==v.planHash)throw Error("APPROVAL_SCOPE_CHANGED");
 // Stable immutable report for the same signed request. The database records
 // actual approval time and expiry; occurredAt is the plan creation time.
 const report=parseReport({schemaVersion:1,changeId:v.changeId,revision:1,taskId:v.taskId,category:"catalog",title:"Vendor correction — "+v.productId.split("/").at(-1)+": "+v.reason,occurredAt:new Date(v.createdAt).toISOString(),approvedByProfileId:actor.profile,execution:"planned",verification:"unverified",revertsChangeId:null});
 return {approvalId:v.requestId,requestKey:v.requestId,report,reportHash:hashReport(report),planHash:digest,operations:plan.operations.map(o=>({operationId:o.operationId,scopeHash:operationHash(o)})),store:plan.store,requesterId:actor.email,previewHash:createHmac("sha256",k).update(canonicalJson(v)).digest("hex"),previewExpiresAt:new Date(v.expiresAt).toISOString()};
}
