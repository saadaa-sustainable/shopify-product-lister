import {createHash} from "node:crypto";
import {type Plan,type Report,type Approval,assertApproval,canonicalJson,hashReport,parseReport,planHash} from "./shopify-change-contract";
export type Operation=Plan["operations"][number];
export type Outcome="applied"|"no_change"|"failed"|"unknown";
export type Result={outcome:Outcome;evidenceHash:string|null};
export type ExecutionStore={
 register(input:{store:string;requesterId:string;requestKey:string;approvalId:string;planHash:string;report:Report;reportHash:string;operations:{operationId:string;scopeHash:string}[]}):Promise<Report>;
 claim(changeId:string,operationId:string,scopeHash:string,requesterId:string,store:string):Promise<string|null>;
 settle(changeId:string,operationId:string,token:string,result:Result):Promise<void>;
};
export const operationHash=(op:Operation)=>createHash("sha256").update(canonicalJson(op)).digest("hex");
// The caller must load approval and authorized approvers from trusted server
// records. The database independently checks the persisted approval scope.
export async function registerApprovedPlan(db:ExecutionStore,input:{plan:Plan;approval:Approval;requestKey:string;report:Report;authorizedApprovers:ReadonlySet<string>},now=Date.now()):Promise<Report>{
 const {plan,approval,requestKey,authorizedApprovers}=input,r=parseReport(input.report);
 assertApproval(plan,approval,authorizedApprovers,now);
 if(!requestKey||requestKey.length>200||r.taskId!==plan.taskId||r.approvedByProfileId!==approval.approverId||r.revision!==1||r.execution!=="planned"||r.verification!=="unverified")throw Error("Registration scope invalid");
 const saved=parseReport(await db.register({store:plan.store,requesterId:plan.requestedBy,requestKey,approvalId:approval.id,planHash:planHash(plan),report:r,reportHash:hashReport(r),operations:plan.operations.map(op=>({operationId:op.operationId,scopeHash:operationHash(op)}))}));
 if(saved.taskId!==r.taskId||saved.approvedByProfileId!==r.approvedByProfileId||saved.revision!==1||saved.execution!=="planned"||saved.verification!=="unverified")throw Error("Stored registration scope mismatch");
 return saved;
}
// This wrapper is not wired to an existing Shopify route. A future route
// must supply a trusted, store-bound adapter and independent read-back.
export async function executeRegisteredOperation(db:ExecutionStore,input:{changeId:string;operation:Operation;requesterId:string;store:string},perform:(operation:Operation)=>Promise<unknown>,readBack:(operation:Operation,response:unknown)=>Promise<Result>):Promise<Result>{
 const {changeId,requesterId,store}=input;
 // Freeze the exact JSON snapshot sent for execution; do not let a caller
 // mutate the operation after hashing it while the lease is being acquired.
 const op=JSON.parse(canonicalJson(input.operation)) as Operation;
 const token=await db.claim(changeId,op.operationId,operationHash(op),requesterId,store);
 if(!token)throw Error("Operation not authorized, already claimed or reporting preflight incomplete");
 let result:Result;
 try{
  const response=await perform(JSON.parse(canonicalJson(op)) as Operation);
  result=await readBack(op,response);
  if(!["applied","no_change","failed","unknown"].includes(result.outcome)||
    (result.outcome!=="unknown"&&(typeof result.evidenceHash!=="string"||!/^[a-f0-9]{64}$/.test(result.evidenceHash))))throw Error("Unverified outcome");
  if(result.outcome==="unknown")result={outcome:"unknown",evidenceHash:null};
 }catch{result={outcome:"unknown",evidenceHash:null};}
 // A failed settlement is an unresolved executing operation. Never replay it.
 await db.settle(changeId,op.operationId,token,result);
 return result;
}
