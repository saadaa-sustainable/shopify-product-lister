// Read-only connection check. Uses the existing server/local environment; no secrets in stdout.
// No Shopify writes, redirects, deployments or environment-variable changes.
import {pathToFileURL} from "node:url";

const STORE="saadaa-design.myshopify.com";
const queries={
 identity:"query ReadinessIdentity { shop { name myshopifyDomain } currentAppInstallation { accessScopes { handle } } }",
 theme:"query ReadinessTheme { themes(first: 2, roles: [MAIN]) { nodes { id name role } pageInfo { hasNextPage } } }",
 rollouts:"query ReadinessRollouts { rollouts(first: 1) { nodes { id status } pageInfo { hasNextPage } } }",
};
const errorCode=(response)=>response.status===401?"TOKEN_REJECTED":response.status===403?"PERMISSION_DENIED":response.status===429?"THROTTLED":"HTTP_ERROR";
const safeVersion=v=>typeof v==="string"&&/^\d{4}-(01|04|07|10)$/.test(v)?v:null;
export async function checkShopifyReadiness(env=process.env,request=fetch){
 const store=env.SHOPIFY_STORE?.trim().toLowerCase(),token=env.SHOPIFY_ACCESS_TOKEN?.trim();
 const requestedVersion=safeVersion(env.SHOPIFY_READ_API_VERSION??env.SHOPIFY_API_VERSION??"2026-10");
 if(store!==STORE||!token||!requestedVersion)return {ok:false,code:"EXPECTED_STORE_TOKEN_OR_VERSION_MISSING"};
 const endpoint="https://"+STORE+"/admin/api/"+requestedVersion+"/graphql.json";
 async function query(name){
  try{
   const r=await request(endpoint,{method:"POST",headers:{"X-Shopify-Access-Token":token,"Content-Type":"application/json"},body:JSON.stringify({query:queries[name]}),redirect:"error",signal:AbortSignal.timeout(15000),cache:"no-store"});
   const version=safeVersion(r.headers.get("x-shopify-api-version"));
   if(!r.ok)return {ok:false,code:errorCode(r),httpStatus:r.status,version};
   const body=await r.json();
   if(!body?.data||body?.errors?.length){
    const denied=body?.errors?.some?.(e=>e?.extensions?.code==="ACCESS_DENIED");
    return {ok:false,code:denied?"PERMISSION_DENIED":"GRAPHQL_UNAVAILABLE",version};
   }
   return {ok:true,data:body.data,version};
  }catch{return {ok:false,code:"REQUEST_FAILED"};}
 }
 const identity=await query("identity");
 if(!identity.ok)return identity;
 const shop=identity.data.shop,scopes=identity.data.currentAppInstallation?.accessScopes;
 if(shop?.myshopifyDomain!==STORE||!Array.isArray(scopes)||!scopes.every(s=>typeof s?.handle==="string"&&/^[a-z][a-z0-9_]{0,100}$/.test(s.handle)))return {ok:false,code:"IDENTITY_OR_SCOPE_NOT_VERIFIED"};
 const grants=[...new Set(scopes.map(s=>s.handle))].sort();
 const theme=await query("theme"),rollouts=await query("rollouts");
 const main=theme.ok?theme.data.themes:null;
 const mainNodes=main?.nodes;
 const validTheme=Array.isArray(mainNodes)&&mainNodes.length===1&&main.pageInfo?.hasNextPage===false&&/^gid:\/\/shopify\/OnlineStoreTheme\/[1-9]\d*$/.test(mainNodes[0]?.id??"")&&mainNodes[0]?.role==="MAIN";
 const sample=rollouts.ok?rollouts.data.rollouts:null;
 const validRollout=Array.isArray(sample?.nodes)&&sample.nodes.length<=1&&typeof sample.pageInfo?.hasNextPage==="boolean";
 // Explicitly project safe fields; never return raw responses, headers, or credentials.
 const result={ok:true,shop:STORE,requestedVersion,servedVersion:identity.version,grantedScopes:grants,
 mainTheme:theme.ok?validTheme?{ok:true,id:mainNodes[0].id}:{ok:false,code:"MAIN_THEME_NOT_VERIFIED"}:theme,
 rollouts:rollouts.ok?validRollout?{ok:true,hasAny:sample.nodes.length>0,more:sample.pageInfo.hasNextPage}:{ok:false,code:"ROLLOUT_RESPONSE_NOT_VERIFIED"}:rollouts};
 return {...result,readyForThemeAndRollouts:result.mainTheme.ok&&result.rollouts.ok};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await checkShopifyReadiness();
 console.log(JSON.stringify(result,null,2));
 if(!result.ok||!result.readyForThemeAndRollouts)process.exitCode=1;
}
