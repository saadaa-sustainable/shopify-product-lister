import test from "node:test";
import assert from "node:assert/strict";
import { deliver, sheetTransport } from "./shopify-change-outbox.ts";
import { newChangeId,hashReport } from "./shopify-change-contract.ts";
const taskId="12345678-1234-1234-1234-123456789abc";
const report={schemaVersion:1,changeId:newChangeId(new Date("2026-12-06T00:00:00Z"),taskId),revision:1,taskId,category:"image",title:"Image correction",occurredAt:"2026-12-06T00:00:00Z",approvedByProfileId:taskId,execution:"applied",verification:"verified",revertsChangeId:null};
const claim={report,destination:"master_sheet",leaseToken:"lease",attempts:1};
function setup(){const calls=[];const store={verified:async(c,r)=>calls.push(["verified",r]),retry:async(c,at,why)=>calls.push(["retry",why]),investigate:async(c,why)=>calls.push(["investigate",why])};return {calls,store};}
test("reporting retry reads existing receipt and does not repeat write",async()=>{const {calls,store}=setup();let writes=0;const t={read:async()=>({changeId:report.changeId,revision:1,destination:"master_sheet",reference:"row:5",reportHash:hashReport(report)}),write:async()=>writes++};await deliver(claim,store,t);assert.equal(writes,0);assert.equal(calls[0][0],"verified");});
test("read failure retries without external write",async()=>{const {calls,store}=setup();await deliver(claim,store,{read:async()=>{throw Error()},write:async()=>assert.fail()});assert.deepEqual(calls,[["retry","READ_FAILED"]]);});
test("ambiguous append quarantines rather than retrying",async()=>{const {calls,store}=setup();await deliver(claim,store,{read:async()=>null,write:async()=>{throw Error("timeout")}});assert.deepEqual(calls,[["investigate","WRITE_OUTCOME_UNCERTAIN"]]);});
test("successful append verified by lookup and duplicate-safe repeat",async()=>{const {calls,store}=setup();const rows=[];const transport=sheetTransport({rows:async()=>rows,insert:async(r)=>rows.push({row:10,changeId:r.changeId,revision:r.revision,hash:hashReport(r)}),update:async()=>assert.fail()});await deliver(claim,store,transport);await deliver(claim,store,transport);assert.equal(rows.length,1);assert.deepEqual(calls.map(c=>c[0]),["verified","verified"]);});
test("missing read-back never counts as complete",async()=>{const {calls,store}=setup();await deliver(claim,store,{read:async()=>null,write:async()=>{}});assert.deepEqual(calls,[["investigate","READ_BACK_UNVERIFIED"]]);});
