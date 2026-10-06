// Helpers for /api/cron/nightly (kept out of route.ts: route files may only export handlers).

/** Base URL for the nightly's calls to its own task routes. */
export function taskBase(reqUrl: string, prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL): string {
  return prodHost ? `https://${prodHost}` : reqUrl
}

/** A task's JSON body — or, when it answers HTML/text (e.g. a protection page), its status + a snippet. */
export async function readBody(r: Response): Promise<Record<string, unknown>> {
  const text = await r.text()
  try {
    const body = JSON.parse(text)
    return body && typeof body === 'object' ? body : { value: body }
  } catch {
    return { error: `HTTP ${r.status}: ${text.replace(/\s+/g, ' ').slice(0, 200)}` }
  }
}
