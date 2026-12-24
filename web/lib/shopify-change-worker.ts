import {DESTINATIONS,type Destination,type Report,type Receipt,verifyReceipt} from "./shopify-change-contract";
import {deliver,type Claim,type DeliveryStore,type Transport} from "./shopify-change-outbox";
export type QueuePort={
 quarantineExpired():Promise<void>;
 claim(destination:Destination):Promise<Claim|null>;
 assertLease(claim:Claim):Promise<void>;
 settlements:DeliveryStore;
};
// Reporting only. No Shopify mutation dependency. Each external write is
// preceded by a lease check; ambiguous writes are quarantined by deliver().
export async function runWorker(queue:QueuePort,transports:Record<Destination,Transport>,limit=3){
 if(!Number.isSafeInteger(limit)||limit<1||limit>12)throw Error("Invalid worker limit");
 await queue.quarantineExpired();
 let attempted=0;const errors:Destination[]=[];
 for(let round=0;round<limit;round++){
  let found=false;
  for(const destination of DESTINATIONS){
   if(attempted>=limit)break;
   try{
    const c=await queue.claim(destination);if(!c)continue;
    found=true;attempted++;
    const t=transports[destination];
    await deliver(c,queue.settlements,{read:r=>t.read(r),write:async r=>{await queue.assertLease(c);await t.write(r);}});
   }catch{errors.push(destination);}
  }
  if(!found||attempted>=limit)break;
 }
 return {attempted,errors};
}
// Can be used by an explicit reconciliation command. Never calls write.
export async function recoverReceipt(report:Report,destination:Destination,transport:Transport):Promise<Receipt|null>{
 const r=await transport.read(report);return r&&verifyReceipt(report,destination,r)?r:null;
}
