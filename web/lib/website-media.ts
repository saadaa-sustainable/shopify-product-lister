import { taxonomyClient } from '@/lib/product-taxonomy'

// Product media (owner, 1 Nov 2026): every product photo on saadaa.in, read from the DAM tables
// website_media / website_media_runs (the DAM owns the daily 06:30 check and the Drive copies;
// see DAM apps/web/lib/websiteMedia/sync.ts). Uses the DAM service client Master Hub already has.

export interface WebsiteMediaRow {
  url: string; product_title: string; handle: string; gender: string; style: string; style_type: string
  code: string; colour: string; slot: number; shot_type: string; file_name: string; current_name: string | null
  model_spec: string | null; also_in: string[]; drive_file_id: string | null; drive_path: string | null
}
export interface WebsiteMediaRun {
  id: number; started_at: string; trigger: string; mode: string; run_by: string | null
  added: number; moved: number; removed: number; failed: number; status: string; notes: string | null
}
export type WebsiteMediaMode = 'automatic' | 'ask'
export interface WebsiteMediaData { rows: WebsiteMediaRow[]; runs: WebsiteMediaRun[]; mode: WebsiteMediaMode }

export const MODE_SETTING_KEY = 'website_media_mode'
export const SHOT_TYPES = ['Full body', 'Upper body', 'Lower body', 'Close-up', 'Lifestyle', 'Couple', 'Flat lay', 'Infographic', 'Model spec', 'Banner', 'Unsorted'] as const
export const GENDERS = ['Women', 'Men', 'Unisex', 'Combos & bundles'] as const
export const driveLink = (id: string | null | undefined) => (id ? `https://drive.google.com/file/d/${id}/view` : '')
export const cdnThumb = (url: string, width = 360) => `${url}${url.includes('?') ? '&' : '?'}width=${width}`

const COLS = 'url,product_title,handle,gender,style,style_type,code,colour,slot,shot_type,file_name,current_name,model_spec,also_in,drive_file_id,drive_path'

export async function readWebsiteMedia(): Promise<WebsiteMediaData> {
  const db = taxonomyClient()
  const rows: WebsiteMediaRow[] = []
  for (let from = 0; from < 200_000; from += 1000) {
    const { data, error } = await db.from('website_media').select(COLS).is('removed_at', null).order('url').range(from, from + 999)
    if (error) throw new Error(`website_media: ${error.message}`)
    rows.push(...((data ?? []) as WebsiteMediaRow[]))
    if (!data || data.length < 1000) break
  }
  const [runs, mode] = await Promise.all([
    db.from('website_media_runs').select('*').order('started_at', { ascending: false }).limit(40),
    db.from('app_settings').select('value').eq('key', MODE_SETTING_KEY).maybeSingle(),
  ])
  if (runs.error) throw new Error(`website_media_runs: ${runs.error.message}`)
  return { rows, runs: (runs.data ?? []) as WebsiteMediaRun[], mode: mode.data?.value === 'automatic' ? 'automatic' : 'ask' }
}

export async function writeWebsiteMediaMode(mode: WebsiteMediaMode, by: string): Promise<void> {
  const { error } = await taxonomyClient().from('app_settings').upsert(
    { key: MODE_SETTING_KEY, value: mode, updated_at: new Date().toISOString(), updated_by: by },
    { onConflict: 'key' },
  )
  if (error) throw new Error(error.message)
}

/** Run the DAM's daily check now (it owns Drive + the table). Needs DAM_URL + WEBSITE_MEDIA_RUN_SECRET (same value on the DAM). */
export async function runDamCheck(): Promise<Record<string, unknown>> {
  const base = process.env.DAM_URL, secret = process.env.WEBSITE_MEDIA_RUN_SECRET
  if (!base || !secret) throw new Error('Run now is not set up on the Lister yet (DAM_URL and WEBSITE_MEDIA_RUN_SECRET)')
  const r = await fetch(`${base.replace(/\/$/, '')}/api/cron/website-media?trigger=run_now`, { headers: { Authorization: `Bearer ${secret}` }, cache: 'no-store' })
  const d = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok || d.ok === false) throw new Error(String(d.error ?? `DAM check failed (${r.status})`))
  return d
}
