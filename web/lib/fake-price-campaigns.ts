import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'

// Persisted to data/fake-price-campaigns.json (git-ignored)
// On Vercel: use /tmp (ephemeral) — campaigns survive restarts only within a deployment.
// For prod durability, replace with a small KV store or Supabase table.

function dataDir(): string {
  // On Vercel, /tmp is the only writable path
  if (process.env.VERCEL) return '/tmp'
  const dir = path.join(process.cwd(), '..', 'data')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

function campaignsFile(): string {
  return path.join(dataDir(), 'fake-price-campaigns.json')
}

export type CampaignStatus = 'scheduled' | 'active' | 'reverted' | 'error'

export interface CampaignProduct {
  id: string                   // Shopify GID
  title: string
  handle: string
  image: string | null
  category: 'MEN' | 'WOMEN' | 'UNISEX'
  tag: string                  // Shopify tag used for matching
  currentPricePaise: number    // real Shopify price (display only)
  currentComparePaise: number  // real Shopify compare_at (display only)
  fakePricePaise: number       // display selling price
  fakeMrpPaise: number         // display slashed MRP
}

export interface FakePriceCampaign {
  id: string
  label: string
  tag: string
  themeId: number
  themeName: string
  products: CampaignProduct[]
  startAt: string              // ISO 8601
  endAt: string                // ISO 8601
  status: CampaignStatus
  createdAt: string
  appliedAt?: string
  revertedAt?: string
  errorMsg?: string
}

function readAll(): FakePriceCampaign[] {
  try {
    const raw = fs.readFileSync(campaignsFile(), 'utf8')
    return JSON.parse(raw) as FakePriceCampaign[]
  } catch {
    return []
  }
}

function writeAll(campaigns: FakePriceCampaign[]): void {
  fs.writeFileSync(campaignsFile(), JSON.stringify(campaigns, null, 2), 'utf8')
}

export function listCampaigns(): FakePriceCampaign[] {
  return readAll().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function getCampaign(id: string): FakePriceCampaign | undefined {
  return readAll().find(c => c.id === id)
}

export function createCampaign(input: Omit<FakePriceCampaign, 'id' | 'createdAt' | 'status'>): FakePriceCampaign {
  const campaigns = readAll()
  const campaign: FakePriceCampaign = {
    ...input,
    id: randomUUID(),
    status: 'scheduled',
    createdAt: new Date().toISOString(),
  }
  campaigns.push(campaign)
  writeAll(campaigns)
  return campaign
}

export function updateCampaign(id: string, updates: Partial<FakePriceCampaign>): FakePriceCampaign | null {
  const campaigns = readAll()
  const idx = campaigns.findIndex(c => c.id === id)
  if (idx === -1) return null
  campaigns[idx] = { ...campaigns[idx], ...updates }
  writeAll(campaigns)
  return campaigns[idx]
}

export function deleteCampaign(id: string): boolean {
  const campaigns = readAll()
  const next = campaigns.filter(c => c.id !== id)
  if (next.length === campaigns.length) return false
  writeAll(next)
  return true
}

// Returns campaigns that should be activated now (startAt <= now, status = scheduled)
export function getDueCampaigns(): FakePriceCampaign[] {
  const now = new Date()
  return readAll().filter(c => c.status === 'scheduled' && new Date(c.startAt) <= now)
}

// Returns campaigns that should be reverted now (endAt <= now, status = active)
export function getExpiredCampaigns(): FakePriceCampaign[] {
  const now = new Date()
  return readAll().filter(c => c.status === 'active' && new Date(c.endAt) <= now)
}
