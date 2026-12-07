import test from "node:test";
import assert from "node:assert/strict";
import {adminOperation,executeGuardedAdminRequest,guardedShopifyFetch,isolatedShopifyConfig,isReadOnly} from "./shopify-change-boundary.ts";
import {operationHash} from "./shopify-change-executor.ts";
const env={SHOPIFY_GOVERNANCE_STAGING:"1",VERCEL_ENV:"preview",GOVERNANCE_STAGING_SHOPIFY_STORE:"test-store.myshopify.com",GOVERNANCE_STAGING_SHOPIFY_ACCESS_TOKEN:"fixture-token",GOVERNANCE_STAGING_SHOPIFY_API_VERSION:"2026-10"};
const url="https://test-store.myshopify.com/admin/api/2026-10/graphql.json";
const headers={"x-shopify-access-token":"fixture-token","content-type":"application/json"};
const read={method:"POST",headers,body:JSON.stringify({query:"query($id: ID!) { product(id:$id) { id vendor } }",variables:{id:"gid://shopify/Product/1"}})};
const write={method:"POST",headers,body:JSON.stringify({query:"mutation { productUpdate(product:{id:\"gid://shopify/Product/1\",vendor:\"Saadaa\"}) { userErrors { message } } }"})};
const input={changeId:"fixture",operationId:"one",requesterId:"fixture-operator",url,init:write};
const result={outcome:"applied",evidenceHash:"a".repeat(64)};
test("isolated staging rejects production, live store, reused credentials and missing configuration",()=>{
 for(const e of [{...env,VERCEL_ENV:"production"},{...env,GOVERNANCE_STAGING_SHOPIFY_STORE:"saadaa-design.myshopify.com"},{...env,SHOPIFY_ACCESS_TOKEN:"fixture-token"},{...env,SHOPIFY_STORE:"test-store.myshopify.com"},{...env,GOVERNANCE_STAGING_SHOPIFY_STORE:""}])assert.throws(()=>isolatedShopifyConfig(e),/ISOLATED/);
});
test("reads only isolated target; mutation or method override cannot pass without a permit",async()=>{
 let calls=0;const request=async()=>{calls++;return new Response("{}");};
 await guardedShopifyFetch(url,read,request,env);
 await assert.rejects(guardedShopifyFetch(url,write,request,env),/APPROVAL_REQUIRED/);
 await assert.rejects(guardedShopifyFetch("https://saadaa-design.myshopify.com/admin/api/2026-10/graphql.json",read,request,env),/TARGET_BLOCKED/);
 await assert.rejects(guardedShopifyFetch(url,{...read,headers:{...headers,"x-http-method-override":"DELETE"}},request,env),/HEADER_BLOCKED/);
 await assert.rejects(guardedShopifyFetch(url,{method:"GET",headers},request,env),/APPROVAL_REQUIRED/);
 assert.equal(calls,1);
});
test("ambiguous GraphQL and multiple operations fail closed",()=>{
 for(const query of ["mutation { x }","query { x } mutation { y }","subscription { x }","# comment\nmutation { x }","query { x } subscription { y }"])assert.equal(isReadOnly({url,method:"POST",body:JSON.stringify({query})}),false);
 assert.equal(isReadOnly({url,method:"POST",body:JSON.stringify({query:"query {x}",operationName:"something"})}),false);
});
test("persistent claim binds exact URL/method/body; no approved claim means no fetch",async()=>{
 const expected=operationHash(adminOperation("one",url,write));
 let calls=0,settled;
 const db={claim:async(change,op,hash,requester,store)=>{assert.equal(hash,expected);assert.equal(store,"test-store.myshopify.com");return null},settle:async()=>assert.fail()};
 await assert.rejects(executeGuardedAdminRequest(db,input,async()=>result,async()=>{calls++;return new Response()},env),/not authorized/);
 assert.equal(calls,0);
});
test("one-shot permit is consumed and cannot be replayed; success evidence settled",async()=>{
 let calls=0,claimed=false,settled;
 const db={claim:async()=>claimed?null:(claimed=true,"fixture-lease"),settle:async(a,b,c,v)=>{settled=v}};
 const request=async(u,i)=>{calls++;assert.equal(i.redirect,"error");await assert.rejects(guardedShopifyFetch(u,i,async()=>assert.fail(),env),/APPROVAL_REQUIRED/);return new Response("{}");};
 assert.deepEqual(await executeGuardedAdminRequest(db,input,async()=>result,request,env),result);
 await assert.rejects(executeGuardedAdminRequest(db,input,async()=>result,request,env),/not authorized/);
 await assert.rejects(guardedShopifyFetch(url,write,request,env),/APPROVAL_REQUIRED/);
 assert.equal(calls,1);assert.deepEqual(settled,result);
});
test("ambiguous response does not cause automatic second write",async()=>{
 let calls=0,settled;const db={claim:async()=>"fixture-lease",settle:async(a,b,c,v)=>{settled=v}};
 assert.deepEqual(await executeGuardedAdminRequest(db,input,async()=>assert.fail(),async()=>{calls++;throw Error("timeout")},env),{outcome:"unknown",evidenceHash:null});
 assert.equal(calls,1);assert.equal(settled.outcome,"unknown");
});
test("governance disabled leaves existing transport unchanged",async()=>{
 let calls=0;await guardedShopifyFetch(url,write,async(u,i)=>{calls++;assert.equal(u,url);assert.equal(i,write);return new Response("{}");},{SHOPIFY_GOVERNANCE_STAGING:"0"});assert.equal(calls,1);
});
