import { childRuns, latestTaskRuns, listNightlyJobs, listNightlyRuns, listerDbEnabled, type JobRunRow } from '@/lib/lister-db'
import { sortByTask, taskMeta, type TaskMeta } from '@/lib/nightly-view'

/** Server-side read of everything the Nightly jobs page and the Home Tonight panel show, from the
 *  Lister database. Never throws: a missing database or a failed read gives empty lists. */

export interface NightlyTask { key: string; meta: TaskMeta; run: JobRunRow | null }
export interface NightlyRun { run: JobRunRow; children: JobRunRow[] }
export interface NightlyData { dbOn: boolean; tasks: NightlyTask[]; runs: NightlyRun[] }

export async function loadNightly(limit = 10): Promise<NightlyData> {
  if (!listerDbEnabled()) return { dbOn: false, tasks: [], runs: [] }
  const [jobs, umbrellas] = await Promise.all([listNightlyJobs(), listNightlyRuns(limit)])
  const runs = umbrellas ?? []
  const children = (await childRuns(runs.map(r => r.id))) ?? []
  const titles = new Map((jobs ?? []).map(j => [j.key, j.title]))
  // jobs is the list of tasks; keys seen in recent runs are added in case a jobs row is missing
  const keys = sortByTask([...new Set([...titles.keys(), ...children.map(c => c.job_key)])], k => k)
  const latest = (await latestTaskRuns(keys)) ?? []
  return {
    dbOn: true,
    tasks: keys.map(key => ({ key, meta: taskMeta(key, titles.get(key)), run: latest.find(r => r.job_key === key) ?? null })),
    runs: runs.map(run => ({ run, children: children.filter(c => c.parent_run_id === run.id) })),
  }
}
