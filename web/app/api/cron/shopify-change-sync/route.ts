import {timingSafeEqual} from "node:crypto";
import {NextResponse} from "next/server";
import {governanceStagingEnabled,runStagingReporting} from "@/lib/shopify-change-runtime";
export const runtime="nodejs";
export const maxDuration=180;
// No schedule is configured. Manual invocation only after isolated staging approval.
export async function GET(request:Request){
 if(!governanceStagingEnabled())return NextResponse.json({code:"DISABLED"},{status:404});
 const secret=process.env.CRON_SECRET,actual=request.headers.get("authorization")??"",expected="Bearer "+(secret??"");
 if(!secret||secret.length<32||Buffer.byteLength(actual)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))return NextResponse.json({code:"UNAUTHORIZED"},{status:401});
 try{const result=await runStagingReporting();return NextResponse.json(result,{status:result.errors.length?503:200});}catch{return NextResponse.json({code:"WORKER_FAILED"},{status:503});}
}
