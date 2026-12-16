import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { latestReport, reportWorkbook } from '@/lib/stock-price-drop-report'

export const runtime = 'nodejs'
export const maxDuration = 60

/** Excel of the latest clearance report (every colour, colour-coded). Read-only; same viewers as the page. */
export async function GET() {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const report = await latestReport()
    if (!report || !report.rows.length) return NextResponse.json({ error: 'No report yet. Press Rebuild now first.' }, { status: 404 })
    const file = await reportWorkbook(report.rows, report.builtAt)
    const day = new Date(new Date(report.builtAt).getTime() + 330 * 60_000).toISOString().slice(0, 10)
    return new NextResponse(new Uint8Array(file), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="stock-clearance-${day}.xlsx"`, 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[stock-price-drop] export', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Could not build the Excel file' }, { status: 500 })
  }
}
