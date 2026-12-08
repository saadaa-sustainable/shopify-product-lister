import { createHash } from "node:crypto";

// A manifest contains only file paths and SHA-256 of exact raw bytes (including
// binary assets). No source text, theme settings, tokens or customer data.
export type ThemeFileDigest = { path: string; sha256: string };
export type ThemeInventory = { complete: boolean; files: readonly ThemeFileDigest[] };
const SHA256 = /^[a-f0-9]{64}$/;
const COMMIT = /^[a-f0-9]{40}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const THEME_ID = /^gid:\/\/shopify\/OnlineStoreTheme\/[1-9]\d*$/;
const FOLDER = /^(assets|blocks|config|layout|locales|sections|snippets|templates)\//;
export type ThemeEvidence = {
  repository: string; commitSha: string; themeId: string; target: "preview" | "main";
  expectedManifest: string; observedManifest: string | null;
};
function index(inventory: ThemeInventory): Map<string,string> {
  if (inventory.complete !== true || !inventory.files.length) throw new Error("Incomplete theme inventory");
  const result = new Map<string,string>();
  for (const f of inventory.files) {
    if (typeof f.path !== "string" || !FOLDER.test(f.path) || f.path.includes("\\") ||
        /[\x00-\x1f]/.test(f.path) || f.path.split("/").some(p=>!p||p==="."||p==="..") ||
        !SHA256.test(f.sha256) || result.has(f.path)) throw new Error("Invalid or duplicate theme path/digest");
    result.set(f.path,f.sha256);
  }
  return result;
}
export function themeManifest(inventory: ThemeInventory): string {
  const sorted = [...index(inventory).entries()].sort(([a],[b])=>a<b?-1:a>b?1:0);
  return createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}
export function themeDrift(expected:ThemeInventory,actual:ThemeInventory) {
  const e=index(expected),a=index(actual);
  const missing=[...e.keys()].filter(p=>!a.has(p)).sort();
  const unexpected=[...a.keys()].filter(p=>!e.has(p)).sort();
  const changed=[...e.keys()].filter(p=>a.has(p)&&e.get(p)!==a.get(p)).sort();
  return {missing,unexpected,changed,matches:!missing.length&&!unexpected.length&&!changed.length};
}
export function parseThemeEvidence(input:unknown):ThemeEvidence {
  if(!input||typeof input!=="object"||Array.isArray(input)) throw new Error("Invalid theme evidence");
  const r=input as Record<string,unknown>;
  const keys=["repository","commitSha","themeId","target","expectedManifest","observedManifest"];
  if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))||
      typeof r.repository!=="string"||!REPO.test(r.repository)||r.repository.includes("..")||
      typeof r.commitSha!=="string"||!COMMIT.test(r.commitSha)||
      typeof r.themeId!=="string"||!THEME_ID.test(r.themeId)||
      (r.target!=="preview"&&r.target!=="main")||
      typeof r.expectedManifest!=="string"||!SHA256.test(r.expectedManifest)||
      (r.observedManifest!==null&&(typeof r.observedManifest!=="string"||!SHA256.test(r.observedManifest)))) throw new Error("Invalid theme evidence");
  return r as ThemeEvidence;
}
export function themeEvidenceMatches(evidence:ThemeEvidence):boolean {
  const e=parseThemeEvidence(evidence);
  return e.observedManifest!==null&&e.expectedManifest===e.observedManifest;
}
// This validates provenance, NOT release authorization. All inputs describing
// the actual published theme must come from authenticated server-side reads.
export function verifiedLiveTheme(evidence:ThemeEvidence,configuredRepository:string,approvedCommit:string,actualMainThemeId:string):boolean {
  const e=parseThemeEvidence(evidence);
  return e.target==="main"&&e.repository===configuredRepository&&e.commitSha===approvedCommit&&
    e.themeId===actualMainThemeId&&themeEvidenceMatches(e);
}
export function themeCommitUrl(evidence:ThemeEvidence):string {
  const e=parseThemeEvidence(evidence);
  return "https://github.com/"+e.repository+"/commit/"+e.commitSha;
}
