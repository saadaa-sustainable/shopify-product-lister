import { type Report, type Destination, type Receipt, parseReport, verifyReceipt, sheetDecision, hashReport } from "./shopify-change-contract";

// Adapter contract: the durable repository must CAS every settlement on the
// claimed lease token + revision. Never expose a Shopify mutation to this worker.
export type Claim = { report: Report; destination: Destination; leaseToken: string; attempts: number };
export type DeliveryStore = {
  verified(claim: Claim, receipt: Receipt): Promise<void>;
  retry(claim: Claim, dueAt: string, reason: string): Promise<void>;
  investigate(claim: Claim, reason: string): Promise<void>;
};
export type Transport = { read(report: Report): Promise<Receipt | null>; write(report: Report): Promise<void> };
export class DeliveryConflict extends Error {}
const RETRY_MINUTES = [1,5,15,30,60];
export function retryAt(attempts: number, now=Date.now()): string {
  return new Date(now+RETRY_MINUTES[Math.min(Math.max(attempts-1,0),RETRY_MINUTES.length-1)]*60_000).toISOString();
}
export async function deliver(claim: Claim, store: DeliveryStore, transport: Transport, now=Date.now()): Promise<void> {
  const report = parseReport(claim.report);
  // Any ambiguous write is quarantined, even if a later read fails. Ordinary
  // pre-write read failures may retry; a later worker must always read first.
  let old: Receipt | null;
  try { old = await transport.read(report); }
  catch(e) { if(e instanceof DeliveryConflict) await store.investigate(claim,"READ_CONFLICT"); else await store.retry(claim,retryAt(claim.attempts,now),"READ_FAILED"); return; }
  if (old && verifyReceipt(report,claim.destination,old)) { await store.verified(claim,old); return; }
  if (old && (old.changeId !== report.changeId || old.destination !== claim.destination || old.revision >= report.revision)) {
    await store.investigate(claim,"RECEIPT_CONFLICT"); return;
  }
  let receipt: Receipt | null;
  try { await transport.write(report); receipt = await transport.read(report); }
  catch { await store.investigate(claim,"WRITE_OUTCOME_UNCERTAIN"); return; }
  if (!receipt || !verifyReceipt(report,claim.destination,receipt)) {
    await store.investigate(claim,"READ_BACK_UNVERIFIED"); return;
  }
  await store.verified(claim,receipt);
}
export type SheetRecord = {row:number;changeId:string;revision:number;hash:string};
export type SheetAdapter = {
  // Implement using ONE serialized writer and full-column ID lookup, including
  // duplicate detection. An expired lease is not permission to re-append.
  rows(changeId:string):Promise<SheetRecord[]>;
  insert(report:Report):Promise<void>;
  update(row:number,report:Report):Promise<void>;
};
export function sheetTransport(sheet:SheetAdapter): Transport {
  return {
    async read(report) {
      const decision=sheetDecision(await sheet.rows(report.changeId),report);
      if(decision.kind==="conflict") throw new DeliveryConflict("Sheet conflict");
      return decision.kind==="verified" ? {changeId:report.changeId,revision:report.revision,destination:"master_sheet",reference:"row:"+decision.row,reportHash:hashReport(report)} : null;
    },
    async write(report) {
      const decision=sheetDecision(await sheet.rows(report.changeId),report);
      if(decision.kind==="conflict") throw new DeliveryConflict("Sheet conflict");
      if(decision.kind==="insert") await sheet.insert(report);
      if(decision.kind==="update") await sheet.update(decision.row,report);
    },
  };
}
