import "server-only";
import {createClient} from "@supabase/supabase-js";
import {google} from "googleapis";
import {MASTER_LAST_COLUMN,masterSheetTransport,okrTransport} from "./shopify-change-transports";
import {claimDelivery,deliveryStore,listerTransport,assertDeliveryLease,quarantineExpired} from "./shopify-change-store";
import {runWorker} from "./shopify-change-worker";

// Staging is explicit, disabled by default and forbidden on production deployments.
// Use separately provisioned fixture credentials; never inherit live app credentials.
export function governanceStagingEnabled(){
 return process.env.SHOPIFY_GOVERNANCE_STAGING==="1"&&process.env.VERCEL_ENV!=="production";
}
function required(name:string){const v=process.env[name]?.trim();if(!v)throw Error("Missing isolated staging configuration");return v;}
function origin(v:string){const u=new URL(v);if(u.protocol!=="https:"||u.origin!==v||u.username||u.password)throw Error("Invalid staging origin");return u;}
export function stagingDb(){
 if(!governanceStagingEnabled())throw Error("Governance disabled");
 const url=required("GOVERNANCE_STAGING_DB_URL"),key=required("GOVERNANCE_STAGING_DB_KEY");
 const u=origin(url);
 if(!u.hostname.endsWith(".supabase.co")||u.hostname.includes("xiriytsyufovfwfymcpz")||u.hostname.includes("qdkniactiurjiwcktbki")||url===process.env.SUPABASE_PRODUCT_LISTER_URL||key===process.env.PRODUCT_LISTER_SERVICE_ROLE_KEY)throw Error("Production database forbidden");
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
function linkTemplate(name:string,marker:string,base:URL){
 const value=required(name);
 if(value.split(marker).length!==2)throw Error("Link template requires exactly one identifier");
 return (id:string)=>{
  const u=new URL(value.replace(marker,encodeURIComponent(id)));
  if(u.origin!==base.origin||u.username||u.password)throw Error("Unexpected reporting link origin");
  return u.href;
 };
}
export async function runStagingReporting(){
 const db=stagingDb(),sheetId=required("GOVERNANCE_STAGING_SHEET_ID"),okr=origin(required("GOVERNANCE_STAGING_OKR_ORIGIN")),lister=origin(required("GOVERNANCE_STAGING_LISTER_ORIGIN"));
 if(sheetId==="1svmsaU2ixm8rL0gYO3jmZGvOqRZ5h_3pTz9NNjxwxxI"||sheetId===process.env.GOOGLE_SHEET_ID||sheetId===process.env.MASTER_CHANGELOG_SHEET_ID||okr.hostname==="okr-mgs-task-management.vercel.app")throw Error("Production reporting destination forbidden");
 if(!/^[a-zA-Z0-9_-]{20,}$/.test(sheetId))throw Error("Invalid staging sheet ID");
 const encoded=required("GOVERNANCE_STAGING_GOOGLE_CREDENTIALS");
 if(encoded===process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64)throw Error("Production Sheet credentials forbidden");
 const creds=JSON.parse(Buffer.from(encoded,"base64").toString("utf8"));
 const auth=new google.auth.GoogleAuth({credentials:creds,scopes:["https://www.googleapis.com/auth/spreadsheets"]});
 const sheets=google.sheets({version:"v4",auth});
 const tab="'Master Change Log 2.0'";
 const opts={timeout:12000,retry:false};
 const port={
  async get(){const r=await sheets.spreadsheets.values.get({spreadsheetId:sheetId,range:tab+"!A1:"+MASTER_LAST_COLUMN,valueRenderOption:"UNFORMATTED_VALUE"},opts);return r.data.values??[];},
  async append(row:string[]){await sheets.spreadsheets.values.append({spreadsheetId:sheetId,range:tab+"!A:"+MASTER_LAST_COLUMN,valueInputOption:"RAW",insertDataOption:"INSERT_ROWS",requestBody:{values:[row]}},opts);},
  async update(n:number,row:string[]){await sheets.spreadsheets.values.update({spreadsheetId:sheetId,range:tab+"!A"+n+":"+MASTER_LAST_COLUMN+n,valueInputOption:"RAW",requestBody:{values:[row]}},opts);}
 };
 const links={okrTaskLink:linkTemplate("GOVERNANCE_STAGING_OKR_TASK_LINK","{taskId}",okr),listerChangeLink:linkTemplate("GOVERNANCE_STAGING_LISTER_CHANGE_LINK","{changeId}",lister)};
 const transports={okr:okrTransport(okr.origin,required("SHOPIFY_GOVERNANCE_REPORT_SECRET")),master_sheet:masterSheetTransport(port,links),lister:listerTransport(db)};
 return runWorker({quarantineExpired:()=>quarantineExpired(db),claim:d=>claimDelivery(db,d),assertLease:c=>assertDeliveryLease(db,c),settlements:deliveryStore(db)},transports,3);
}
