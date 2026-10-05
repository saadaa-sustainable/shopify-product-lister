// Normalises the Master Change Log 2.0 dump with the Lister's own parser (the /changelog page's), so
// the backfill and the page agree on dates, labels and titles. Run with Node 24 (strips types natively).
import { readFileSync, writeFileSync } from 'node:fs'
import { normaliseRows, splitTitle } from '../../lib/website-changelog.ts'
const raw = `${process.env.BACKFILL_DIR ?? '/tmp/lister-db-backfill'}/raw`
const m = JSON.parse(readFileSync(`${raw}/master.json`, 'utf8'))
const e = normaliseRows(m.values, { time: m.time, doc: m.doc }).map(x => ({ ...x, title: splitTitle(x.description).title }))
writeFileSync(`${raw}/master_entries.json`, JSON.stringify(e))
console.log(e.length, 'master rows')
