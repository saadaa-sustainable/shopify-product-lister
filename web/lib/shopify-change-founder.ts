import {CHANGE_ID,DESTINATIONS,type Destination,type Receipt,parseReport,hashReport,verifyReceipt} from "./shopify-change-contract";
import {themeCommitUrl,themeEvidenceMatches} from "./shopify-change-theme";
import {rolloutEffectiveShare} from "./shopify-change-rollout";

export type RegisterRow={change_id:string;task_id:string|null;revision:number;execution:string;verification:string;report:unknown;report_hash:string|null;created_at:string};
export type DeliveryRow={change_id:string;revision:number;destination:string;state:string;receipt:unknown;last_error_code:string|null;attempts:number};
export type DeliveryView={destination:Destination;state:"verified"|"pending"|"leased"|"investigate"|"blocked"|"missing"|"conflict";reference:string|null;attempts:number};
export type ChangeView={
 id:string;title:string;category:string;at:string;taskId:string|null;revision:number;
 execution:string;verification:string;approvedBy:string|null;revertsChangeId:string|null;
 reportingComplete:boolean;needsReview:boolean;deliveries:DeliveryView[];
 theme:null|{commitUrl:string;commitSha:string;themeId:string;target:"preview"|"main";manifest:"matched"|"mismatch"|"unavailable"};
 rollout:null|{id:string;status:string;updatedAt:string;action:string;configured:number;effective:number;controlId:string;treatmentId:string;controlSplit:number;treatmentSplit:number;estimatedControlPct:number;estimatedTreatmentPct:number};
};
export type FounderSnapshot={fetchedAt:string;totalRegisteredRows:number;loaded:number;counts:{governed:number;complete:number;incomplete:number;observed:number;needsReview:number;reportingPct:number|null};changes:ChangeView[];rollouts:NonNullable<ChangeView["rollout"]>[]};
const states=["pending","leased","investigate","blocked"] as const;
// No direct Shopify reads. This is a bounded view of recorded evidence, not an
// inventory of every Shopify change or a live experiment analytics feed.
export function founderSnapshot(rows:readonly RegisterRow[],deliveries:readonly DeliveryRow[],total:number,fetchedAt:string):FounderSnapshot{
 if(!Number.isSafeInteger(total)||total<rows.length||!Number.isFinite(Date.parse(fetchedAt)))throw Error("Invalid snapshot boundary");
 const seen=new Set<string>();
 const changes:ChangeView[]=rows.map(row=>{
  if(!CHANGE_ID.test(row.change_id)||seen.has(row.change_id))throw Error("Invalid or duplicate register row");seen.add(row.change_id);
  let report=null;
  if(row.execution!=="observed")try{
    const r=parseReport(row.report);
    if(r.changeId===row.change_id&&r.taskId===row.task_id&&r.revision===row.revision&&r.execution===row.execution&&r.verification===row.verification&&hashReport(r)===row.report_hash)report=r;
  }catch{/* Invalid records remain exceptions, never complete. */}
  const ds:DeliveryView[]=DESTINATIONS.map(destination=>{
    const found=deliveries.filter(d=>d.change_id===row.change_id&&d.revision===row.revision&&d.destination===destination);
    const d=found[0];const base={destination,reference:null,attempts:d?.attempts??0};
    if(found.length>1)return {...base,state:"conflict"};
    if(!d)return {...base,state:"missing"};
    if(d.state==="verified"){
      const receipt=d.receipt as Receipt|null;
      if(report&&receipt&&verifyReceipt(report,destination,receipt))return {...base,state:"verified",reference:receipt.reference};
      return {...base,state:"conflict"};
    }
    const state=states.find(s=>s===d.state)??"conflict";return {...base,state};
  });
  const reportingComplete=report!==null&&ds.every(d=>d.state==="verified");
  const t=report?.theme,e=report?.rollout;
  const share=e?rolloutEffectiveShare(e):null;
  const theme:ChangeView["theme"]=t?{commitUrl:themeCommitUrl(t),commitSha:t.commitSha,themeId:t.themeId,target:t.target,manifest:t.observedManifest===null?"unavailable":themeEvidenceMatches(t)?"matched":"mismatch"}:null;
  const rollout:ChangeView["rollout"]=e&&share?{id:e.snapshot.id,status:e.snapshot.status,updatedAt:e.snapshot.updatedAt,action:e.action,configured:e.snapshot.configuredAllocation,effective:e.snapshot.effectiveAllocation,controlId:e.controlId,treatmentId:e.treatmentId,controlSplit:e.snapshot.treatments.find(t=>t.id===e.controlId)!.split,treatmentSplit:e.snapshot.treatments.find(t=>t.id===e.treatmentId)!.split,estimatedControlPct:share.controlPct,estimatedTreatmentPct:share.treatmentPct}:null;
  const needsReview=!report||["unknown","failed","partial"].includes(row.execution)||row.verification==="failed"||ds.some(d=>d.state==="investigate"||d.state==="conflict"||d.state==="blocked")||theme?.manifest==="mismatch";
  return {id:row.change_id,title:report?.title??(row.execution==="observed"?"Unverified observed change":"Invalid register evidence"),category:report?.category??"exception",at:report?.occurredAt??row.created_at,taskId:report?.taskId??null,revision:row.revision,execution:row.execution,verification:row.verification,approvedBy:report?.approvedByProfileId??null,revertsChangeId:report?.revertsChangeId??null,reportingComplete,needsReview,deliveries:ds,theme,rollout};
 });
 const observed=changes.filter(c=>c.execution==="observed").length,governed=changes.length-observed,complete=changes.filter(c=>c.reportingComplete).length;
 const latest=new Map<string,NonNullable<ChangeView["rollout"]>>();
 for(const c of changes){const r=c.rollout;if(r&&(!latest.has(r.id)||Date.parse(r.updatedAt)>Date.parse(latest.get(r.id)!.updatedAt)))latest.set(r.id,r);}
 return {fetchedAt,totalRegisteredRows:total,loaded:changes.length,counts:{governed,complete,incomplete:governed-complete,observed,needsReview:changes.filter(c=>c.needsReview).length,reportingPct:governed?Math.round(complete/governed*1000)/10:null},changes,rollouts:[...latest.values()].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))};
}
