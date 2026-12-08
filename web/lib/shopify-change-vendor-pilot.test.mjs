import test from "node:test";
import assert from "node:assert/strict";
import {executeVendorCorrection,vendorOperation,vendorFinalReport} from "./shopify-change-vendor-pilot.ts";
import {operationHash} from "./shopify-change-executor.ts";
const env={SHOPIFY_GOVERNANCE_STAGING:"1",VERCEL_ENV:"preview",GOVERNANCE_STAGING_SHOPIFY_STORE:"test-store.myshopify.com",GOVERNANCE_STAGING_SHOPIFY_ACCESS_TOKEN:"fixture",GOVERNANCE_STAGING_SHOPIFY_API_VERSION:"2026-10"};
const input={changeId:"fixture",operationId:"vendor1",requesterId:"operator",productId:"gid://shopify/Product/1"};
function fixture({before="Wrong",after="Saadaa",approved=true,timeout=false}={}){
 let current=before,mutations=0,reads=0,claims=0,settled;
 const db={claim:async(id,op,hash,requester,store)=>{claims++;assert.equal(hash,operationHash(vendorOperation(input.productId,input.operationId,env).operation));assert.equal(requester,input.requesterId);assert.equal(store,"test-store.myshopify.com");return approved&&claims===1?"lease":null;},settle:async(a,b,c,r)=>{settled=r}};
 const request=async(url,init)=>{
  const {query}=JSON.parse(init.body);
  if(query.startsWith("mutation")){mutations++;if(timeout)throw Error("timeout");current=after;return Response.json({data:{productUpdate:{product:{id:input.productId,vendor:"Saadaa"},userErrors:[]}}});}
  reads++;return Response.json({data:{product:{id:input.productId,vendor:current}}});
 };
 return {db,request,stats:()=>({mutations,reads,claims,settled})};
}
test("approved vendor correction independently reads before and after",async()=>{
 const f=fixture();const r=await executeVendorCorrection(f.db,input,f.request,env);
 assert.equal(r.outcome,"applied");assert.match(r.evidenceHash,/^[a-f0-9]{64}$/);assert.equal(f.stats().mutations,1);assert.equal(f.stats().reads,2);
});
test("already-correct vendor settles no change without any mutation",async()=>{
 const f=fixture({before:"Saadaa"});assert.equal((await executeVendorCorrection(f.db,input,f.request,env)).outcome,"no_change");assert.equal(f.stats().mutations,0);
});
test("unapproved operation cannot send mutation",async()=>{
 const f=fixture({approved:false});await assert.rejects(executeVendorCorrection(f.db,input,f.request,env),/not authorized/);assert.equal(f.stats().mutations,0);
});
test("timeout or wrong read-back is unknown, not verified, never retried",async()=>{
 for(const config of [{timeout:true},{after:"Wrong"}]){const f=fixture(config);assert.deepEqual(await executeVendorCorrection(f.db,input,f.request,env),{outcome:"unknown",evidenceHash:null});assert.equal(f.stats().mutations,1);}
});
test("vendor outcome creates distinct immutable final report revision",()=>{
 const r={category:"catalog",revision:1,execution:"planned",verification:"unverified",title:"Fixture"};
 assert.equal(vendorFinalReport(r,{outcome:"applied",evidenceHash:"a".repeat(64)}).verification,"verified");
 assert.equal(vendorFinalReport(r,{outcome:"unknown",evidenceHash:null}).verification,"unverified");
 assert.equal(vendorFinalReport(r,{outcome:"unknown",evidenceHash:null}).revision,2);assert.equal(r.revision,1);
 assert.throws(()=>vendorFinalReport({...r,category:"theme"},{outcome:"applied",evidenceHash:"a".repeat(64)}));
});
