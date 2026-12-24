import { createHash, randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { type ThemeEvidence, parseThemeEvidence, themeEvidenceMatches } from "./shopify-change-theme";
import { type ExperimentEvidence, parseExperimentEvidence } from "./shopify-change-rollout";

// Versioned, deliberately small projection. Never put tokens, raw Shopify bodies,
// customer contact details, or approval credentials in a founder-facing report.
export const DESTINATIONS = ["okr", "master_sheet", "lister"] as const;
export type Destination = typeof DESTINATIONS[number];
export const CHANGE_ID = /^SC-\d{8}-[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EXECUTIONS = ["planned", "applied", "partial", "failed", "unknown", "no_change", "observed"] as const;
export const VERIFICATIONS = ["unverified", "verified", "failed"] as const;
export type Report = {
  schemaVersion: 1; changeId: string; revision: number; taskId: string;
  category: string; title: string; occurredAt: string; approvedByProfileId: string;
  execution: typeof EXECUTIONS[number]; verification: typeof VERIFICATIONS[number];
  revertsChangeId: string | null;
  theme?: ThemeEvidence;
  rollout?: ExperimentEvidence;
};
export type Receipt = { changeId: string; revision: number; destination: Destination; reference: string; reportHash: string };
export type Plan = { store: string; taskId: string; requestedBy: string; operations: { operationId: string; action: string; target: string; payload: unknown }[] };
export type Approval = { id: string; approverId: string; planHash: string; approvedAt: string; expiresAt: string };

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (Object.keys(value).length !== value.length) throw new Error("Sparse or non-JSON array");
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const obj = value as Record<string, unknown>;
    return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + canonicalJson(obj[k])).join(",") + "}";
  }
  throw new Error("Unsupported JSON");
}
export function planHash(plan: Plan): string {
  if (!plan.store || !UUID.test(plan.taskId) || !plan.requestedBy || !Array.isArray(plan.operations) || !plan.operations.length) throw new Error("Invalid plan");
  const ids = new Set<string>();
  for (const op of plan.operations) {
    if (!op.operationId || ids.has(op.operationId) || !op.action || !op.target || !Object.hasOwn(op, "payload")) throw new Error("Invalid operation");
    ids.add(op.operationId);
  }
  return createHash("sha256").update(canonicalJson(plan)).digest("hex");
}
export function newChangeId(now = new Date(), id = randomUUID()): string {
  if (!UUID.test(id)) throw new Error("Invalid event UUID");
  const parts = new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Kolkata", year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const day = ["year","month","day"].map(k => parts.find(p => p.type === k)?.value).join("");
  return "SC-" + day + "-" + id.toUpperCase();
}
// Approval must come from a trusted server-side approval store; never deserialize
// this object from an untrusted client as proof of authorization.
export function assertApproval(plan: Plan, approval: Approval, authorizedApprovers: ReadonlySet<string>, now = Date.now()): void {
  if (!approval?.id || !authorizedApprovers.has(approval.approverId)) throw new Error("Explicit authorized approval required");
  if (approval.planHash !== planHash(plan)) throw new Error("Approval scope mismatch");
  const start = Date.parse(approval.approvedAt), end = Date.parse(approval.expiresAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > now || end <= now || end - start > 30 * 60_000) throw new Error("Approval expired or invalid");
}
const keys = ["schemaVersion","changeId","revision","taskId","category","title","occurredAt","approvedByProfileId","execution","verification","revertsChangeId"];
export function parseReport(input: unknown): Report {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid report");
  const r = input as Record<string, unknown>;
  if (Object.keys(r).length !== keys.length + (Object.hasOwn(r,"theme") ? 1 : 0) + (Object.hasOwn(r,"rollout") ? 1 : 0) || keys.some(k => !Object.hasOwn(r,k))) throw new Error("Unexpected report fields");
  const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max && v.trim() === v && !/[\x00-\x1f]/.test(v);
  if (r.schemaVersion !== 1 || typeof r.changeId !== "string" || !CHANGE_ID.test(r.changeId) ||
      typeof r.revision !== "number" || !Number.isSafeInteger(r.revision) || r.revision < 1 ||
      typeof r.taskId !== "string" || !UUID.test(r.taskId) || typeof r.approvedByProfileId !== "string" || !UUID.test(r.approvedByProfileId) ||
      !text(r.category,80) || !text(r.title,240) || typeof r.occurredAt !== "string" || !Number.isFinite(Date.parse(r.occurredAt)) ||
      !EXECUTIONS.includes(r.execution as Report["execution"]) || !VERIFICATIONS.includes(r.verification as Report["verification"]) ||
      (r.revertsChangeId !== null && (typeof r.revertsChangeId !== "string" || !CHANGE_ID.test(r.revertsChangeId) || r.revertsChangeId === r.changeId))) throw new Error("Invalid report values");
  // Observations without independently verified authority go into an exception
  // queue, not into the approved task report endpoint.
  if (r.execution === "observed" || (r.execution === "planned" && r.verification !== "unverified") ||
      (r.execution === "unknown" && r.verification === "verified")) throw new Error("Invalid report state");
  if (Object.hasOwn(r,"theme")) {
    const evidence=parseThemeEvidence(r.theme);
    if (r.verification==="verified" && !themeEvidenceMatches(evidence)) throw new Error("Theme manifest not verified");
  } else if (r.category==="theme" && r.verification==="verified") throw new Error("Verified theme requires evidence");
  if (Object.hasOwn(r,"rollout")) parseExperimentEvidence(r.rollout);
  else if (r.category==="rollout" && r.verification==="verified") throw new Error("Verified rollout requires evidence");
  return r as Report;
}
export function hashReport(report: Report): string { return createHash("sha256").update(canonicalJson(parseReport(report))).digest("hex"); }
export function verifyReceipt(report: Report, destination: Destination, receipt: Receipt): boolean {
  return receipt.changeId === report.changeId && receipt.revision === report.revision && receipt.destination === destination && receipt.reportHash === hashReport(report) && typeof receipt.reference === "string" && receipt.reference.trim().length > 0;
}
export function reportingComplete(report: Report, receipts: readonly Receipt[]): boolean {
  return DESTINATIONS.every(d => receipts.some(r => verifyReceipt(report,d,r)));
}
export function sheetDecision(rows: readonly {row: number; changeId: string; revision: number; hash: string}[], report: Report) {
  const matches = rows.filter(r => r.changeId === report.changeId);
  if (matches.length > 1) return {kind:"conflict" as const};
  if (!matches.length) return {kind:"insert" as const};
  const row = matches[0];
  if (row.revision > report.revision || !Number.isSafeInteger(row.revision) || row.revision < 1) return {kind:"conflict" as const};
  if (row.revision === report.revision) return row.hash === hashReport(report) ? {kind:"verified" as const,row:row.row} : {kind:"conflict" as const};
  return {kind:"update" as const,row:row.row};
}
export function signReport(body: string, timestamp: string, secret: string): string {
  return createHmac("sha256",secret).update(timestamp + "." + body).digest("hex");
}
export function verifySignedReport(body: string, timestamp: string, signature: string, secret: string, now=Date.now()): boolean {
  if (secret.length < 32 || !/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 5*60_000 || !/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature,"hex"), Buffer.from(signReport(body,timestamp,secret),"hex"));
}
