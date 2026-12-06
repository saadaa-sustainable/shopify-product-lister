import {type Report,type Receipt,hashReport,parseReport,signReport,sheetDecision,verifyReceipt} from "./shopify-change-contract";
import {type Transport,DeliveryConflict} from "./shopify-change-outbox";
import {themeCommitUrl} from "./shopify-change-theme";

// A–U are verified live headers. V–AS are proposed additive fields.
// This worker never provisions columns or changes headers.
export const MASTER_HEADERS=["Issue Reported On","Issue Resolved On","Time","Page / Module","Impact Area","Change Description","Code change","Changed By","Status","Stage","Before","After","Changelog Doc","Type","Task title (plain)","Summary (plain)","Template / version","Style codes","Visibility","Made in","Notes","Change ID","OKR Task ID","OKR Task Link","Product Lister Link","Execution Status","Verification Status","Reporting Status","Approved By","Approval Time","Reverts Change ID","Revision","Report Hash","Theme Commit","Theme ID","Theme Target","Rollout ID","Control ID","Treatment ID","Configured Allocation","Effective Allocation","Control Split","Treatment Split","Rollout Status","Rollout Action"] as const;
export const MASTER_LAST_COLUMN="AS";
export type Links={okrTaskLink:(taskId:string)=>string;listerChangeLink:(changeId:string)=>string};
export type SheetPort={get():Promise<unknown[][]>;append(row:string[]):Promise<void>;update(rowNumber:number,row:string[]):Promise<void>};
const str=(v:unknown)=>v==null?"":String(v);
function secureLink(v:string){const u=new URL(v);if(u.protocol!=="https:"||u.username||u.password)throw Error("HTTPS link required");return u.href;}
export function sheetProjection(report:Report,links:Links):string[]{
 const r=parseReport(report),ist=new Date(Date.parse(r.occurredAt)+330*60000),day=ist.toISOString().slice(0,10),h=ist.getUTCHours(),time=(h%12||12)+":"+String(ist.getUTCMinutes()).padStart(2,"0")+" "+(h<12?"AM":"PM");
 const t=r.theme,e=r.rollout,arms=e?.snapshot.treatments,code=t?themeCommitUrl(t):"";
 return [day,r.execution==="applied"||r.execution==="no_change"?day:"",time,r.category,"Shopify governance",r.title,code,"",r.execution,"Governed","","","","",r.title,r.title,"","",t?.target==="preview"?"Preview only":"","Governed change","See register for evidence",r.changeId,r.taskId,secureLink(links.okrTaskLink(r.taskId)),secureLink(links.listerChangeLink(r.changeId)),r.execution,r.verification,"See register",r.approvedByProfileId,"",r.revertsChangeId??"",String(r.revision),hashReport(r),code,t?.themeId??"",t?.target??"",e?.snapshot.id??"",e?.controlId??"",e?.treatmentId??"",str(e?.snapshot.configuredAllocation),str(e?.snapshot.effectiveAllocation),str(arms?.find(x=>x.id===e?.controlId)?.split),str(arms?.find(x=>x.id===e?.treatmentId)?.split),e?.snapshot.status??"",e?.action??""];
}
const same=(a:readonly unknown[],b:readonly string[])=>b.every((v,i)=>str(a[i])===v);
export function masterSheetTransport(port:SheetPort,links:Links):Transport{
 async function inspect(r:Report){
  const grid=await port.get();
  if(!grid.length||!same(grid[0],MASTER_HEADERS))throw new DeliveryConflict("SHEET_HEADERS_MISMATCH");
  const rows=grid.slice(1).map((x,i)=>({row:i+2,changeId:str(x[21]),revision:Number(x[31]),hash:str(x[32])})).filter(x=>x.changeId===r.changeId);
  const d=sheetDecision(rows,r);
  if(d.kind==="conflict")throw new DeliveryConflict("SHEET_ID_OR_REVISION_CONFLICT");
  if(d.kind==="verified"&&!same(grid[d.row-1],sheetProjection(r,links)))throw new DeliveryConflict("SHEET_CONTENT_MISMATCH");
  return d;
 }
 return {async read(r){const d=await inspect(r);return d.kind==="verified"?{changeId:r.changeId,revision:r.revision,destination:"master_sheet",reference:"row:"+d.row,reportHash:hashReport(r)}:null;},
 async write(r){const d=await inspect(r);if(d.kind==="insert")await port.append(sheetProjection(r,links));if(d.kind==="update")await port.update(d.row,sheetProjection(r,links));}};
}
function receipt(v:unknown):Receipt{
 if(!v||typeof v!=="object")throw new DeliveryConflict("INVALID_RECEIPT");
 const r=v as Receipt;
 if(typeof r.changeId!=="string"||!Number.isSafeInteger(r.revision)||r.revision<1||typeof r.reference!=="string"||typeof r.reportHash!=="string"||!/^[a-f0-9]{64}$/.test(r.reportHash)||r.destination!=="okr")throw new DeliveryConflict("INVALID_OKR_RECEIPT");
 return r;
}
export function okrTransport(base:string,secret:string,request:typeof fetch=fetch):Transport{
 const u=new URL(base);if(u.protocol!=="https:"||u.origin!==base||secret.length<32)throw Error("Invalid OKR configuration");
 async function send(r:Report,mode:"read"|"write"){
  const body=JSON.stringify({mode,report:parseReport(r)}),timestamp=String(Date.now());
  return request(base+"/api/integrations/shopify-changes",{method:"POST",headers:{"content-type":"application/json","x-change-timestamp":timestamp,"x-change-signature":signReport(body,timestamp,secret)},body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
 }
 return {async read(r){const res=await send(r,"read"),v=await res.json();if(res.status===404&&v?.code==="REPORT_NOT_FOUND")return null;if(res.status===409)throw new DeliveryConflict("OKR_CONFLICT");if(!res.ok)throw Error("OKR_READ_UNAVAILABLE");const x=receipt(v);if(x.changeId!==r.changeId||x.revision>r.revision||(x.revision===r.revision&&!verifyReceipt(r,"okr",x)))throw new DeliveryConflict("OKR_RECEIPT_CONFLICT");return x;},
 async write(r){const res=await send(r,"write");if(!res.ok||!verifyReceipt(r,"okr",receipt(await res.json())))throw Error("OKR_WRITE_UNCONFIRMED");}};
}
