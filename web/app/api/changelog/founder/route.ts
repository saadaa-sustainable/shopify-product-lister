import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { governanceStagingEnabled, stagingDb } from "@/lib/shopify-change-runtime";
import { founderSnapshot, type RegisterRow, type DeliveryRow } from "@/lib/shopify-change-founder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const LIMIT = 200;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "private, no-store" } });

export async function GET() {
  // No production read, no fallback to existing live credentials.
  if (!governanceStagingEnabled()) return json({ code: "DISABLED" }, 404);
  const secret = process.env.AUTH_SECRET;
  const allowed = new Set((process.env.GOVERNANCE_STAGING_FOUNDER_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean));
  if (!secret || secret.length < 32 || !allowed.size) return json({ code: "ACCESS_NOT_CONFIGURED" }, 503);
  const user = await getSessionUser();
  if (!user || user.role !== "admin" || typeof user.email !== "string" || !allowed.has(user.email.toLowerCase())) return json({ code: "FORBIDDEN" }, 403);
  try {
    const db = stagingDb();
    const { data, error, count } = await db.from("shopify_changes")
      .select("change_id,task_id,revision,execution,verification,report,report_hash,created_at", { count: "exact" })
      .order("created_at", { ascending: false }).order("change_id", { ascending: false }).limit(LIMIT);
    if (error || count === null || !data || data.length !== Math.min(count, LIMIT)) throw Error("Incomplete register");
    const rows = data as RegisterRow[], deliveries: DeliveryRow[] = [];
    for (let i = 0; i < rows.length; i += 20) {
      const batch = rows.slice(i, i + 20);
      if (batch.some(r => !/^SC-\d{8}-[0-9A-F-]{36}$/.test(r.change_id) || !Number.isSafeInteger(r.revision) || r.revision < 1)) throw Error("Invalid register record");
      const filter = batch.map(r => "and(change_id.eq." + r.change_id + ",revision.eq." + r.revision + ")").join(",");
      const { data: ds, error: e, count: n } = await db.from("shopify_change_deliveries")
        .select("change_id,revision,destination,state,receipt,last_error_code,attempts", { count: "exact" }).or(filter).limit(61);
      if (e || !ds || n === null || n !== ds.length || n > 60) throw Error("Incomplete receipts");
      deliveries.push(...ds as DeliveryRow[]);
    }
    return json(founderSnapshot(rows, deliveries, count, new Date().toISOString()));
  } catch {
    return json({ code: "REGISTER_UNAVAILABLE" }, 503);
  }
}
