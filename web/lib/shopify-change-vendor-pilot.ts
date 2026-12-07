import {createHash} from "node:crypto";
import {BRAND_VENDOR} from "./brand";
import {adminOperation,executeGuardedAdminRequest,guardedShopifyFetch,isolatedShopifyConfig} from "./shopify-change-boundary";
import {canonicalJson,type Report} from "./shopify-change-contract";
import {executeRegisteredOperation,type ExecutionStore,type Result} from "./shopify-change-executor";
type Env=Record<string,string|undefined>;
export type VendorInput={changeId:string;operationId:string;requesterId:string;productId:string};
const PRODUCT=/^gid:\/\/shopify\/Product\/[1-9]\d*$/;
const mutation="mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { product { id vendor } userErrors { message } } }";
const query="query($id: ID!) { product(id: $id) { id vendor } }";
export function vendorOperation(productId:string,operationId:string,env:Env=process.env){
 if(!PRODUCT.test(productId)||!operationId||operationId.length>100)throw Error("Invalid vendor operation");
 const c=isolatedShopifyConfig(env),url="https://"+c.store+"/admin/api/"+c.version+"/graphql.json";
 const headers={"x-shopify-access-token":c.token,"content-type":"application/json"};
 const init={method:"POST",headers,body:JSON.stringify({query:mutation,variables:{p:{id:productId,vendor:BRAND_VENDOR}}})};
 return {store:c.store,url,init,operation:adminOperation(operationId,url,init)};
}
const unknown:Result={outcome:"unknown",evidenceHash:null};
const digest=(v:unknown)=>createHash("sha256").update(canonicalJson(v)).digest("hex");
// Narrow first pilot: the caller supplies an already registered operation.
// A read-back must match the exact product and desired vendor. No blind retry.
export async function executeVendorCorrection(db:ExecutionStore,input:VendorInput,request:typeof fetch=fetch,env:Env=process.env):Promise<Result>{
 const {store,url,init,operation}=vendorOperation(input.productId,input.operationId,env);
 async function readVendor(){
  const r=await guardedShopifyFetch(url,{method:"POST",headers:init.headers,body:JSON.stringify({query,variables:{id:input.productId}})},request,env);
  if(!r.ok)throw Error("Vendor read unavailable");
  const d=await r.json(),p=d?.data?.product;
  if(d?.errors?.length||p?.id!==input.productId||typeof p.vendor!=="string")throw Error("Vendor read unverified");
  return p.vendor as string;
 }
 const before=await readVendor();
 if(before===BRAND_VENDOR){
  // Claim the same approved operation but do not make an unnecessary write.
  return executeRegisteredOperation(db,{changeId:input.changeId,requesterId:input.requesterId,store,operation},async()=>readVendor(),async(_op,after)=>after===BRAND_VENDOR?{outcome:"no_change",evidenceHash:digest({productId:input.productId,before,after})}:unknown);
 }
 return executeGuardedAdminRequest(db,{changeId:input.changeId,operationId:input.operationId,requesterId:input.requesterId,url,init},async response=>{
  if(!response.ok)return unknown;
  const data=await response.json(),p=data?.data?.productUpdate;
  if(data?.errors?.length||!Array.isArray(p?.userErrors)||p.userErrors.length||p.product?.id!==input.productId||p.product?.vendor!==BRAND_VENDOR)return unknown;
  const after=await readVendor();
  return after===BRAND_VENDOR?{outcome:"applied",evidenceHash:digest({productId:input.productId,before,after})}:unknown;
 },request,env);
}
export function vendorFinalReport(report:Report,result:Result):Report{
 if(report.category!=="catalog"||report.revision!==1||report.execution!=="planned"||report.theme||report.rollout)throw Error("Not a single catalog correction plan");
 return {...report,revision:2,execution:result.outcome,verification:result.outcome==="unknown"?"unverified":result.outcome==="failed"?"failed":"verified"};
}
