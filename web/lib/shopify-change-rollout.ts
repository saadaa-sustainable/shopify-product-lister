import { createHash } from "node:crypto";

export const ROLLOUT_STATUSES=["DRAFT","SCHEDULED","PAUSED","ACTIVE","CONCLUDED","ARCHIVED"] as const;
export const ROLLOUT_ACTIONS=["create","start","edit","traffic_change","pause","resume","end","promote","archive"] as const;
export type RolloutStatus=typeof ROLLOUT_STATUSES[number];
export type RolloutAction=typeof ROLLOUT_ACTIONS[number];
export type RolloutTreatment={id:string;split:number;changeTypes:string[]};
export type RolloutSnapshot={
  id:string;status:RolloutStatus;updatedAt:string;configuredAllocation:number;effectiveAllocation:number;
  treatments:RolloutTreatment[];
};
export type ExperimentEvidence={
  snapshot:RolloutSnapshot;action:RolloutAction;controlId:string;treatmentId:string;
};
export type RolloutInventory={complete:boolean;observedAt:string;rollouts:RolloutSnapshot[]};
const rolloutGid=/^gid:\/\/shopify\/Rollout\/[1-9]\d*$/;
const treatmentGid=/^gid:\/\/shopify\/RolloutTreatment\/[1-9]\d*$/;
const themeGid=/^gid:\/\/shopify\/OnlineStoreTheme\/[1-9]\d*$/;
const commit=/^[a-f0-9]{40}$/;
const changeType=/^Rollout[A-Za-z0-9]{1,80}Change$/;
const knownNonTheme=new Set(["RolloutDiscountActivateChange","RolloutDiscountExpireChange","RolloutCatalogActivateChange","RolloutCatalogDraftChange","RolloutCheckoutAndAccountsConfigurationPublishChange"]);
function exact(v:unknown,keys:readonly string[]):Record<string,unknown>{
  if(!v||typeof v!=="object"||Array.isArray(v))throw new Error("Invalid rollout object");
  const r=v as Record<string,unknown>;
  if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)))throw new Error("Unexpected rollout fields");
  return r;
}
const pct=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=100;
const gid=(v:unknown,p:RegExp):v is string=>typeof v==="string"&&p.test(v);
const date=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v));
export function parseRolloutSnapshot(value:unknown):RolloutSnapshot{
  const r=exact(value,["id","status","updatedAt","configuredAllocation","effectiveAllocation","treatments"]);
  if(!gid(r.id,rolloutGid)||!ROLLOUT_STATUSES.includes(r.status as RolloutStatus)||!date(r.updatedAt)||
    !pct(r.configuredAllocation)||!Number.isInteger(r.configuredAllocation)||!pct(r.effectiveAllocation)||
    !Array.isArray(r.treatments)||r.treatments.length>100)throw new Error("Invalid rollout snapshot");
  const ids=new Set<string>();let total=0;
  for(const x of r.treatments){
    const t=exact(x,["id","split","changeTypes"]);
    if(!gid(t.id,treatmentGid)||ids.has(t.id)||!pct(t.split)||!Number.isInteger(t.split)||
      !Array.isArray(t.changeTypes)||t.changeTypes.length>100||
      t.changeTypes.some(k=>typeof k!=="string"||!changeType.test(k))||new Set(t.changeTypes).size!==t.changeTypes.length)
      throw new Error("Invalid rollout treatment");
    ids.add(t.id);total+=t.split;
  }
  if((r.treatments.length>0&&total!==100)||(!r.treatments.length&&r.status!=="DRAFT"))throw new Error("Invalid treatment splits");
  return r as RolloutSnapshot;
}
export function parseExperimentEvidence(value:unknown):ExperimentEvidence{
  const r=exact(value,["snapshot","action","controlId","treatmentId"]);
  const snapshot=parseRolloutSnapshot(r.snapshot);
  if(!ROLLOUT_ACTIONS.includes(r.action as RolloutAction)||!gid(r.controlId,treatmentGid)||!gid(r.treatmentId,treatmentGid)||
    r.controlId===r.treatmentId||!snapshot.treatments.some(t=>t.id===r.controlId)||!snapshot.treatments.some(t=>t.id===r.treatmentId)||
    snapshot.treatments.some(t=>t.id!==r.controlId&&t.id!==r.treatmentId&&t.split>0))
    throw new Error("Ambiguous A/B arms");
  // The public API returns treatment IDs/splits but not the business meaning
  // of an arm. Control and treatment are bound by a trusted Shopify Admin
  // mapping; never assign them from array position or split size.
  return r as ExperimentEvidence;
}
export function rolloutEffectiveShare(evidence:ExperimentEvidence){
  const {snapshot,controlId,treatmentId}=parseExperimentEvidence(evidence);
  const split=(id:string)=>snapshot.treatments.find(t=>t.id===id)!.split;
  // Allocation-based estimates only, not actual measured traffic counts.
  return {controlPct:snapshot.effectiveAllocation*split(controlId)/100,treatmentPct:snapshot.effectiveAllocation*split(treatmentId)/100};
}
function normalizedInventory(inventory:RolloutInventory){
  if(!inventory||inventory.complete!==true||!date(inventory.observedAt)||!Array.isArray(inventory.rollouts))
    throw new Error("Incomplete rollout inventory");
  const ids=new Set<string>();
  return inventory.rollouts.map(v=>{
    const r=parseRolloutSnapshot(v);
    if(ids.has(r.id))throw new Error("Duplicate rollout");
    ids.add(r.id);
    return {id:r.id,status:r.status,updatedAt:r.updatedAt,configuredAllocation:r.configuredAllocation,effectiveAllocation:r.effectiveAllocation,
      treatments:r.treatments.map(t=>({id:t.id,split:t.split,changeTypes:[...t.changeTypes].sort()})).sort((a,b)=>a.id.localeCompare(b.id))};
  }).sort((a,b)=>a.id.localeCompare(b.id));
}
export function rolloutInventoryHash(inventory:RolloutInventory):string{
  return createHash("sha256").update(JSON.stringify(normalizedInventory(inventory))).digest("hex");
}
export type AdminRolloutReview={
  inventoryHash:string;checkedAt:string;mainThemeId:string;targetCommit:string;themeAffectedRolloutIds:string[];
};
// Conservative pre-publish check, NOT authorization and NOT wired to a live
// mutation. The Admin review must be obtained through a trusted server-side
// process. Public RolloutChange nodes do not establish that editor-only
// customizations have been inspected. Re-fetch immediately before any release.
export function mainThemePublishBlockers(inventory:RolloutInventory,review:AdminRolloutReview|null,mainThemeId:string,targetCommit:string,now=Date.now()):string[]{
  let entries:ReturnType<typeof normalizedInventory>;
  try{entries=normalizedInventory(inventory);}catch{return ["ROLLOUT_INVENTORY_INCOMPLETE"];}
  const fresh=(v:string)=>date(v)&&Date.parse(v)<=now&&now-Date.parse(v)<=5*60_000;
  const errors:string[]=[];
  if(!fresh(inventory.observedAt))errors.push("ROLLOUT_INVENTORY_STALE");
  if(!gid(mainThemeId,themeGid)||!commit.test(targetCommit))errors.push("RELEASE_TARGET_INVALID");
  const open=entries.filter(r=>r.status!=="CONCLUDED"&&r.status!=="ARCHIVED");
  if(open.some(r=>r.treatments.some(t=>t.changeTypes.includes("RolloutThemePublishChange"))))errors.push("OPEN_THEME_ROLLOUT");
  if(open.some(r=>r.treatments.some(t=>t.changeTypes.some(x=>x!=="RolloutThemePublishChange"&&!knownNonTheme.has(x)))))errors.push("UNKNOWN_ROLLOUT_CHANGE_TYPE");
  if(!review||!fresh(review.checkedAt)||Date.parse(review.checkedAt)<Date.parse(inventory.observedAt)||
    review.inventoryHash!==rolloutInventoryHash(inventory)||review.mainThemeId!==mainThemeId||review.targetCommit!==targetCommit||
    !Array.isArray(review.themeAffectedRolloutIds)||review.themeAffectedRolloutIds.some(id=>!gid(id,rolloutGid)))
    errors.push("ADMIN_THEME_ROLLOUT_REVIEW_REQUIRED");
  else if(review.themeAffectedRolloutIds.length)errors.push("OPEN_THEME_EDITOR_ROLLOUT");
  return errors;
}
