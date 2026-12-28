import { parseRolloutSnapshot, rolloutInventoryHash, type RolloutInventory, type RolloutSnapshot } from "./shopify-change-rollout";

// Inject a read-only client using the explicitly verified 2026-10 API and
// read_rollouts scope. These queries read only IDs, statuses, allocations and
// change typenames; no write client or resource body is passed to this module.
export type RolloutRead=(query:string,variables:Record<string,unknown>)=>Promise<unknown>;
export const ROLLOUT_LIST_QUERY="query GovernanceRollouts($after: String) { rollouts(first: 50, after: $after) { nodes { id status updatedAt trafficAllocation effectiveTrafficAllocation treatments { id split } } pageInfo { hasNextPage endCursor } } }";
export const TREATMENT_CHANGES_QUERY="query GovernanceTreatmentChanges($id: ID!, $after: String) { node(id: $id) { ... on RolloutTreatment { id changes(first: 50, after: $after) { nodes { id __typename } pageInfo { hasNextPage endCursor } } } } }";
function obj(x:unknown):Record<string,unknown>{
  if(!x||typeof x!=="object"||Array.isArray(x))throw new Error("Incomplete rollout response");
  return x as Record<string,unknown>;
}
function page(x:unknown){
  const c=obj(x),info=obj(c.pageInfo);
  if(!Array.isArray(c.nodes)||typeof info.hasNextPage!=="boolean")throw new Error("Incomplete rollout page");
  if(info.hasNextPage&&(typeof info.endCursor!=="string"||!info.endCursor))throw new Error("Missing rollout cursor");
  return {nodes:c.nodes,next:info.hasNextPage?info.endCursor as string:null};
}
async function collect(get:(after:string|null)=>Promise<unknown>):Promise<unknown[]>{
  const nodes:unknown[]=[],seen=new Set<string>();let after:string|null=null;
  for(let i=0;i<100;i++){
    const p=page(await get(after));nodes.push(...p.nodes);
    if(!p.next)return nodes;
    if(seen.has(p.next))throw new Error("Repeated rollout cursor");
    seen.add(p.next);after=p.next;
  }
  throw new Error("Rollout page limit reached; inventory incomplete");
}
export async function readRolloutInventory(read:RolloutRead,apiVersion:string,now=()=>new Date()):Promise<RolloutInventory>{
  // API introduced on 2026-10; deliberately do not upgrade a live client here.
  if(apiVersion!=="2026-10")throw new Error("Rollouts API version must be verified before use");
  const started=now().toISOString();
  const rows=await collect(async after=>obj(await read(ROLLOUT_LIST_QUERY,{after})).rollouts);
  const rollouts:RolloutSnapshot[]=[];
  for(const value of rows){
    const r=obj(value);
    if(!Array.isArray(r.treatments))throw new Error("Missing treatments");
    const treatments=[];
    for(const v of r.treatments){
      const t=obj(v);
      if(typeof t.id!=="string")throw new Error("Missing treatment ID");
      const id=t.id;
      const changes=await collect(async after=>{
        const n=obj(obj(await read(TREATMENT_CHANGES_QUERY,{id,after})).node);
        if(n.id!==id)throw new Error("Wrong rollout treatment");
        return n.changes;
      });
      const changeTypes=new Set<string>(),changeIds=new Set<string>();
      for(const change of changes){
        const c=obj(change);
        if(typeof c.id!=="string"||!c.id||changeIds.has(c.id)||typeof c.__typename!=="string")throw new Error("Incomplete or duplicate rollout change");
        changeIds.add(c.id);changeTypes.add(c.__typename);
      }
      treatments.push({id,split:t.split,changeTypes:[...changeTypes].sort()});
    }
    rollouts.push(parseRolloutSnapshot({id:r.id,status:r.status,updatedAt:r.updatedAt,configuredAllocation:r.trafficAllocation,effectiveAllocation:r.effectiveTrafficAllocation,treatments}));
  }
  const inventory={complete:true,observedAt:started,rollouts};
  rolloutInventoryHash(inventory);
  return inventory;
}
