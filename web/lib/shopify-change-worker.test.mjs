import test from "node:test";import assert from "node:assert/strict";
import {runWorker,recoverReceipt} from "./shopify-change-worker.ts";
import {newChangeId,hashReport} from "./shopify-change-contract.ts";
const id="12345678-1234-1234-1234-123456789abc",at="2026-12-06T00:00:00Z";
const report={schemaVersion:1,changeId:newChangeId(new Date(at),id),revision:1,taskId:id,category:"discount",title:"Fixture",occurredAt:at,approvedByProfileId:id,execution:"planned",verification:"unverified",revertsChangeId:null};
const receipt=d=>({changeId:report.changeId,revision:1,destination:d,reference:d,reportHash:hashReport(report)});
function setup(){
 const seen=[],claims=new Set(),saved=new Set();
 const queue={quarantineExpired:async()=>seen.push("quarantine"),claim:async d=>{if(claims.has(d))return null;claims.add(d);return {destination:d,report,leaseToken:"lease",attempts:1}},assertLease:async c=>seen.push("lease:"+c.destination),settlements:{verified:async c=>seen.push("verified:"+c.destination),retry:async c=>seen.push("retry:"+c.destination),investigate:async c=>seen.push("investigate:"+c.destination)}};
 const transports=Object.fromEntries(["okr","master_sheet","lister"].map(d=>[d,{read:async()=>saved.has(d)?receipt(d):null,write:async()=>{seen.push("write:"+d);saved.add(d)}}]));
 return {seen,queue,transports,saved};
}
test("worker checks leases before reporting writes and records independent receipts",async()=>{const {seen,queue,transports,saved}=setup();saved.add("lister");assert.deepEqual(await runWorker(queue,transports),{attempted:3,errors:[]});assert.equal(seen[0],"quarantine");for(const d of ["okr","master_sheet"]){assert.ok(seen.indexOf("lease:"+d)<seen.indexOf("write:"+d));assert.ok(seen.includes("verified:"+d));}assert.ok(!seen.includes("write:lister"));});
test("lost lease cannot issue external write",async()=>{const {seen,queue,transports}=setup();queue.assertLease=async()=>{throw Error("lease lost")};await runWorker(queue,transports);assert.ok(seen.includes("investigate:okr"));assert.ok(!seen.some(x=>x.startsWith("write:")));});
test("recovery never writes, wrong receipt remains unresolved",async()=>{const t={read:async()=>receipt("okr"),write:async()=>assert.fail()};assert.equal(await recoverReceipt(report,"master_sheet",t),null);assert.deepEqual(await recoverReceipt(report,"okr",t),receipt("okr"));});
