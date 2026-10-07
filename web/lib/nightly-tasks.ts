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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The nightly's child run id (header x-run-id), so a task's change_events / snapshots rows point at
 *  their job_runs row. Only from a CRON_SECRET caller, and only a well-formed uuid: a bad id would
 *  fail the FK and lose the change row. */
export function runIdFrom(req: Request): string | null {
  const secret = process.env.CRON_SECRET
  const h = req.headers
  if (!secret || (h.get('x-cron-key') !== secret && h.get('authorization') !== `Bearer ${secret}`)) return null
  const id = h.get('x-run-id')
  return id && UUID.test(id) ? id : null
}
