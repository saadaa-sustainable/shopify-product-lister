import { AsyncLocalStorage } from "node:async_hooks";
import { canonicalJson } from "./shopify-change-contract";
import { executeRegisteredOperation, type ExecutionStore, type Operation, type Result } from "./shopify-change-executor";

type Env = Record<string,string|undefined>;
type RequestScope = { url:string; method:string; body:string|null };
type Permit = { scope:RequestScope; used:boolean; active:boolean };
const permit = new AsyncLocalStorage<Permit>();
export const governedStaging = (env:Env=process.env) => env.SHOPIFY_GOVERNANCE_STAGING === "1";

export function isolatedShopifyConfig(env:Env=process.env) {
  const store=env.GOVERNANCE_STAGING_SHOPIFY_STORE?.trim().toLowerCase(), token=env.GOVERNANCE_STAGING_SHOPIFY_ACCESS_TOKEN?.trim(), version=env.GOVERNANCE_STAGING_SHOPIFY_API_VERSION?.trim();
  if(!governedStaging(env)||env.VERCEL_ENV==="production"||!store||!token||!version||
    !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(store)||store==="saadaa-design.myshopify.com"||store===env.SHOPIFY_STORE?.trim().toLowerCase()||token===env.SHOPIFY_ACCESS_TOKEN?.trim()||
    !/^\d{4}-(01|04|07|10)$/.test(version))throw Error("ISOLATED_SHOPIFY_CONFIGURATION_REQUIRED");
  return {store,token,version};
}
function scopeOf(url:string,init?:RequestInit):RequestScope{
  if(init?.body!=null&&typeof init.body!=="string")throw Error("Unsupported governed request body");
  const u=new URL(url);
  return {url:u.href,method:(init?.method??"GET").toUpperCase(),body:(init?.body as string|null|undefined)??null};
}
// Conservative read-only classification. The client never supplies an operation
// name for a different operation. Ambiguous GraphQL is denied, not guessed.
export function isReadOnly(scope:RequestScope):boolean{
  if(scope.method==="GET"||scope.method==="HEAD")return scope.body===null&&!new URL(scope.url).pathname.endsWith("/graphql.json");
  if(scope.method!=="POST"||!new URL(scope.url).pathname.endsWith("/graphql.json")||scope.body===null)return false;
  try{
    const v=JSON.parse(scope.body);
    return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).every(k=>k==="query"||k==="variables")&&
      typeof v.query==="string"&&/^\s*(?:query\b|\{)/.test(v.query)&&!/\b(?:mutation|subscription)\b/i.test(v.query);
  }catch{return false}
}
function validate(scope:RequestScope,init:RequestInit|undefined,env:Env){
  const {store,token,version}=isolatedShopifyConfig(env),u=new URL(scope.url),headers=new Headers(init?.headers);
  if([...headers.keys()].some(k=>!["x-shopify-access-token","content-type","accept"].includes(k)))throw Error("SHOPIFY_HEADER_BLOCKED");
  if(u.origin!=="https://"+store||u.username||u.password||u.hash||!u.pathname.startsWith("/admin/api/"+version+"/")||
    headers.get("x-shopify-access-token")!==token)throw Error("SHOPIFY_STAGING_TARGET_BLOCKED");
  if(!["GET","HEAD","POST","PUT","PATCH","DELETE"].includes(scope.method))throw Error("SHOPIFY_METHOD_BLOCKED");
  if(scope.body!==null&&headers.get("content-type")?.trim().toLowerCase()!=="application/json")throw Error("SHOPIFY_CONTENT_TYPE_BLOCKED");
}
export function adminOperation(operationId:string,url:string,init:RequestInit):Operation{
  const s=scopeOf(url,init);
  return {operationId,action:"shopify_admin_request",target:s.url,payload:{method:s.method,body:s.body}};
}
export async function guardedShopifyFetch(url:string,init?:RequestInit,request:typeof fetch=fetch,env:Env=process.env):Promise<Response>{
  if(!governedStaging(env))return request(url,init);
  const s=scopeOf(url,init);validate(s,init,env);
  if(isReadOnly(s))return request(s.url,{...init,redirect:"error"});
  const p=permit.getStore();
  if(!p||p.used||!p.active||canonicalJson(p.scope)!==canonicalJson(s))throw Error("SHOPIFY_GOVERNANCE_APPROVAL_REQUIRED");
  // One send only, even if the provider returns 429 or the caller catches an error.
  p.used=true;
  return request(s.url,{...init,redirect:"error"});
}
// Trusted server adapter: a persistent claim must succeed before the permit
// is created. The permit is private, one-shot, exact-request and revoked when
// the callback exits. No ambient user-header or boolean can grant it.
export async function executeGuardedAdminRequest(db:ExecutionStore,input:{
  changeId:string;operationId:string;requesterId:string;url:string;init:RequestInit;
},readBack:(response:Response)=>Promise<Result>,request:typeof fetch=fetch,env:Env=process.env):Promise<Result>{
  const s=scopeOf(input.url,input.init);validate(s,input.init,env);
  if(isReadOnly(s))throw Error("Expected governed mutation");
  const op=adminOperation(input.operationId,s.url,input.init);
  const headers=new Headers(input.init.headers);
  const exact:RequestInit={method:s.method,body:s.body,headers,redirect:"error"};
  const {store}=isolatedShopifyConfig(env);
  return executeRegisteredOperation(db,{changeId:input.changeId,operation:op,requesterId:input.requesterId,store},async()=>{
    const p:Permit={scope:s,used:false,active:true};
    try{return await permit.run(p,()=>guardedShopifyFetch(s.url,exact,request,env));}
    finally{p.active=false}
  },async(_operation,response)=>readBack(response as Response));
}
