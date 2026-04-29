// Persisted to data/fake-price-campaigns.json (git-ignored)
// On Vercel: use /tmp (ephemeral) — campaigns survive restarts only within a deployment.
// For prod durability, replace with a small KV store or Supabase table.

// NOTE: fs/path/crypto are imported dynamically inside functions so that this module
// is safe for Next.js static bundle analysis. Top-level Node imports contaminate the
// middleware Edge bundle and cause `__dirname is not defined` at runtime.

async function dataDir(): Promise<string> {
  const { default: fs } = await import('fs')
  const { default: path } = await import('path')
  // On Vercel, /tmp is the only writable path
  if (process.env.VERCEL) return '/tmp'
  const dir = path.join(process.cwd(), '..', 'data')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

async function campaignsFile(): Promise<string> {
  const { default: path } = await import('path')
  return path.join(await dataDir(), 'fake-price-campaigns.json')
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

async function readAll(): Promise<FakePriceCampaign[]> {
  try {
    const { default: fs } = await import('fs')
    const raw = fs.readFileSync(await campaignsFile(), 'utf8')
    return JSON.parse(raw) as FakePriceCampaign[]
  } catch {
    return []
  }
}

async function writeAll(campaigns: FakePriceCampaign[]): Promise<void> {
  const { default: fs } = await import('fs')
  fs.writeFileSync(await campaignsFile(), JSON.stringify(campaigns, null, 2), 'utf8')
}

export async function listCampaigns(): Promise<FakePriceCampaign[]> {
  return (await readAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function getCampaign(id: string): Promise<FakePriceCampaign | undefined> {
  return (await readAll()).find(c => c.id === id)
}

export async function createCampaign(input: Omit<FakePriceCampaign, 'id' | 'createdAt' | 'status'>): Promise<FakePriceCampaign> {
  const { randomUUID } = await import('crypto')
  const campaigns = await readAll()
  const campaign: FakePriceCampaign = {
    ...input,
    id: randomUUID(),
    status: 'scheduled',
    createdAt: new Date().toISOString(),
  }
  campaigns.push(campaign)
  await writeAll(campaigns)
  return campaign
}

export async function updateCampaign(id: string, updates: Partial<FakePriceCampaign>): Promise<FakePriceCampaign | null> {
  const campaigns = await readAll()
  const idx = campaigns.findIndex(c => c.id === id)
  if (idx === -1) return null
  campaigns[idx] = { ...campaigns[idx], ...updates }
  await writeAll(campaigns)
  return campaigns[idx]
}

export async function deleteCampaign(id: string): Promise<boolean> {
  const campaigns = await readAll()
  const next = campaigns.filter(c => c.id !== id)
  if (next.length === campaigns.length) return false
  await writeAll(next)
  return true
}

// Returns campaigns that should be activated now (startAt <= now, status = scheduled)
export async function getDueCampaigns(): Promise<FakePriceCampaign[]> {
  const now = new Date()
  return (await readAll()).filter(c => c.status === 'scheduled' && new Date(c.startAt) <= now)
}

// Returns campaigns that should be reverted now (endAt <= now, status = active)
export async function getExpiredCampaigns(): Promise<FakePriceCampaign[]> {
  const now = new Date()
  return (await readAll()).filter(c => c.status === 'active' && new Date(c.endAt) <= now)
}
