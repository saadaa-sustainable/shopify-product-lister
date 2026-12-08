import test from "node:test";
import assert from "node:assert/strict";
import {checkShopifyReadiness} from "../scripts/shopify-readiness.mjs";
const store="saadaa-design.myshopify.com";
const env={SHOPIFY_STORE:store,SHOPIFY_ACCESS_TOKEN:"fixture-token-do-not-print",SHOPIFY_API_VERSION:"2026-10"};
function fake({reject=false,theme=true,rollouts=true,wrongShop=false}={}){
 const calls=[];
 const request=async(url,init)=>{
  calls.push({url,method:init.method,query:JSON.parse(init.body).query,redirect:init.redirect});
  assert.equal(init.headers["X-Shopify-Access-Token"],env.SHOPIFY_ACCESS_TOKEN);
  assert.equal(init.redirect,"error");
  assert.match(url,/^https:\/\/saadaa-design\.myshopify\.com\/admin\/api\/2026-10\/graphql\.json$/);
  if(reject)return Response.json({errors:env.SHOPIFY_ACCESS_TOKEN},{status:401});
  const query=JSON.parse(init.body).query;
  const data=query.includes("ReadinessIdentity")?{shop:{name:"Fixture",myshopifyDomain:wrongShop?"other.myshopify.com":store},currentAppInstallation:{accessScopes:[{handle:"read_themes"},{handle:"read_rollouts"}]}}:query.includes("ReadinessTheme")?{themes:{nodes:theme?[{id:"gid://shopify/OnlineStoreTheme/123",name:"Fixture",role:"MAIN"}]:[],pageInfo:{hasNextPage:false}}}:null;
  return Response.json(data?{data}:rollouts?{data:{rollouts:{nodes:[{id:"gid://shopify/Rollout/1",status:"ACTIVE"}],pageInfo:{hasNextPage:true}}}}:{errors:[{message:env.SHOPIFY_ACCESS_TOKEN,extensions:{code:"ACCESS_DENIED"}}]},{headers:{"x-shopify-api-version":"2026-10"}});
 };
 return {calls,request};
}
test("reuses exact configured shop; only read queries and no credential output",async()=>{const f=fake(),r=await checkShopifyReadiness(env,f.request);assert.equal(r.ok,true);assert.equal(r.readyForThemeAndRollouts,true);assert.equal(r.mainTheme.id,"gid://shopify/OnlineStoreTheme/123");assert.equal(r.rollouts.hasAny,true);assert.equal(f.calls.length,3);assert.ok(f.calls.every(c=>/^query /.test(c.query)&&c.redirect==="error"));assert.ok(!JSON.stringify(r).includes(env.SHOPIFY_ACCESS_TOKEN));});
test("missing token, wrong hostname, invalid version send no requests",async()=>{for(const e of [{...env,SHOPIFY_ACCESS_TOKEN:""},{...env,SHOPIFY_STORE:"other.myshopify.com"},{...env,SHOPIFY_READ_API_VERSION:"../../wrong"}])assert.equal((await checkShopifyReadiness(e,async()=>assert.fail())).ok,false);});
test("401 reports token rejected and stops before additional queries",async()=>{const f=fake({reject:true}),r=await checkShopifyReadiness(env,f.request);assert.equal(r.code,"TOKEN_REJECTED");assert.equal(f.calls.length,1);assert.ok(!JSON.stringify(r).includes(env.SHOPIFY_ACCESS_TOKEN));});
test("identity mismatch stops all subsequent reads",async()=>{const f=fake({wrongShop:true});assert.equal((await checkShopifyReadiness(env,f.request)).code,"IDENTITY_OR_SCOPE_NOT_VERIFIED");assert.equal(f.calls.length,1);});
test("authenticated token and missing feature permissions are distinct",async()=>{const f=fake({theme:false,rollouts:false}),r=await checkShopifyReadiness(env,f.request);assert.equal(r.ok,true);assert.equal(r.mainTheme.code,"MAIN_THEME_NOT_VERIFIED");assert.equal(r.rollouts.code,"PERMISSION_DENIED");assert.equal(r.readyForThemeAndRollouts,false);assert.ok(!JSON.stringify(r).includes(env.SHOPIFY_ACCESS_TOKEN));});
