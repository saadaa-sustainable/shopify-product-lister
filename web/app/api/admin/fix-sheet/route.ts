import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import path from 'path'
import fs from 'fs'

export const runtime = 'nodejs'

function loadCredentials(): Record<string, unknown> | null {
  try {
    const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
    if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    const fp = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH
    if (fp) {
      for (const p of [path.resolve(process.cwd(), fp), path.resolve(process.cwd(), '..', fp)])
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'))
    }
  } catch { /* */ }
  return null
}

// Tab color palette (RGB 0–1)
const COLORS = {
  indigo: { red: 0.388, green: 0.4,   blue: 0.945 }, // #6366f1 — upload log
  green:  { red: 0.066, green: 0.729, blue: 0.506 }, // #11BA81 — auth_users
  amber:  { red: 0.957, green: 0.62,  blue: 0.043 }, // #F49E0B — change_log
  slate:  { red: 0.392, green: 0.455, blue: 0.545 }, // #6474AB — Info
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function headerFmt(bg: typeof COLORS.indigo): any {
  return {
    repeatCell: {
      range: { startRowIndex: 0, endRowIndex: 1 },
      cell: {
        userEnteredFormat: {
          textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
          backgroundColor: bg,
          verticalAlignment: 'MIDDLE',
          wrapStrategy: 'CLIP',
        },
      },
      fields: 'userEnteredFormat(textFormat,backgroundColor,verticalAlignment,wrapStrategy)',
    },
  }
}

export async function POST(req: NextRequest) {
  const caller = await getSessionUser()
  if (!caller || caller.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const creds   = loadCredentials()
  const sheetId = process.env.GOOGLE_SHEET_ID
  if (!creds || !sheetId) return NextResponse.json({ error: 'Sheets not configured' }, { status: 500 })

  const { google } = await import('googleapis')
  const auth   = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
  const sheets = google.sheets({ version: 'v4', auth })

  // ── Step 1: rename first tab + create missing tabs ───────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let meta: any = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'sheets.properties' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let sheetList: any[] = meta.data.sheets ?? []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const titles = () => sheetList.map((s: any) => s.properties?.title ?? '')
  const firstSheet = sheetList[0]
  const firstTitle: string = firstSheet?.properties?.title ?? ''

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupRequests: any[] = []

  // Rename first tab if it's still a default name
  const NAMED_TABS = ['Shopify product listed', 'auth_users', 'user_passwords', 'change_log', 'Info']
  if (firstTitle && !NAMED_TABS.includes(firstTitle)) {
    setupRequests.push({
      updateSheetProperties: {
        properties: { sheetId: firstSheet.properties.sheetId, title: 'Shopify product listed' },
        fields: 'title',
      },
    })
  }

  for (const name of ['auth_users', 'change_log', 'Info']) {
    if (!titles().includes(name)) {
      setupRequests.push({ addSheet: { properties: { title: name } } })
    }
  }

  if (setupRequests.length > 0) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: sheetId, requestBody: { requests: setupRequests } })
    // Re-fetch after tab creation
    meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'sheets.properties' })
    sheetList = meta.data.sheets ?? []
  }

  // ── Step 2: resolve GIDs ─────────────────────────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gid = (title: string): number | null =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sheetList.find((s: any) => s.properties?.title === title)?.properties?.sheetId ?? null

  const uploadGid     = gid('Shopify product listed') ?? gid(firstTitle)
  const authGid       = gid('auth_users')
  const changeLogGid  = gid('change_log')
  const infoGid       = gid('Info')

  // ── Step 3: set tab colors ───────────────────────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const colorRequests: any[] = []
  const tabColors: [number | null, typeof COLORS.indigo][] = [
    [uploadGid,    COLORS.indigo],
    [authGid,      COLORS.green ],
    [changeLogGid, COLORS.amber ],
    [infoGid,      COLORS.slate ],
  ]
  for (const [tabGid, color] of tabColors) {
    if (tabGid !== null) {
      colorRequests.push({
        updateSheetProperties: {
          properties: { sheetId: tabGid, tabColorStyle: { rgbColor: color } },
          fields: 'tabColorStyle',
        },
      })
    }
  }
  if (colorRequests.length) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: sheetId, requestBody: { requests: colorRequests } })
  }

  // ── Step 4: format "Shopify product listed" ──────────────────────────────────
  if (uploadGid !== null) {
    const hdr = headerFmt(COLORS.indigo)
    hdr.repeatCell.range.sheetId = uploadGid
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: [
          // Freeze row 1
          { updateSheetProperties: { properties: { sheetId: uploadGid, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
          // Bold indigo header
          hdr,
          // Clip + top-align all data rows
          {
            repeatCell: {
              range: { sheetId: uploadGid, startRowIndex: 1 },
              cell: { userEnteredFormat: { wrapStrategy: 'CLIP', verticalAlignment: 'TOP' } },
              fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)',
            },
          },
          // Force row height to 21px (prevents giant rows from pre-existing WRAP content)
          {
            updateDimensionProperties: {
              range: { sheetId: uploadGid, dimension: 'ROWS', startIndex: 1, endIndex: 2000 },
              properties: { pixelSize: 21 },
              fields: 'pixelSize',
            },
          },
          // Auto-resize columns 0–30
          { autoResizeDimensions: { dimensions: { sheetId: uploadGid, dimension: 'COLUMNS', startIndex: 0, endIndex: 30 } } },
        ],
      },
    })
  }

  // ── Step 5: format auth_users ────────────────────────────────────────────────
  if (authGid !== null) {
    const hdr = headerFmt(COLORS.green)
    hdr.repeatCell.range.sheetId = authGid
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: [
          { updateSheetProperties: { properties: { sheetId: authGid, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
          hdr,
          {
            repeatCell: {
              range: { sheetId: authGid, startRowIndex: 1 },
              cell: { userEnteredFormat: { wrapStrategy: 'CLIP', verticalAlignment: 'TOP' } },
              fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)',
            },
          },
          {
            updateDimensionProperties: {
              range: { sheetId: authGid, dimension: 'ROWS', startIndex: 1, endIndex: 200 },
              properties: { pixelSize: 21 },
              fields: 'pixelSize',
            },
          },
          { autoResizeDimensions: { dimensions: { sheetId: authGid, dimension: 'COLUMNS', startIndex: 0, endIndex: 8 } } },
        ],
      },
    })

    // Write headers if tab was just created / empty
    const authVals = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: 'auth_users!A1' })
    if (!authVals.data.values?.length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: 'auth_users!A1:F1',
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [['email', 'name', 'role', 'password', 'position', 'added_at']] },
      })
    }
  }

  // ── Step 6: format change_log ────────────────────────────────────────────────
  if (changeLogGid !== null) {
    const hdr = headerFmt(COLORS.amber)
    hdr.repeatCell.range.sheetId = changeLogGid
    // Amber tab: use dark text instead of white for better contrast
    hdr.repeatCell.cell.userEnteredFormat.textFormat.foregroundColor = { red: 0.2, green: 0.1, blue: 0 }
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: [
          { updateSheetProperties: { properties: { sheetId: changeLogGid, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
          hdr,
          {
            repeatCell: {
              range: { sheetId: changeLogGid, startRowIndex: 1 },
              cell: { userEnteredFormat: { wrapStrategy: 'CLIP', verticalAlignment: 'TOP' } },
              fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)',
            },
          },
          {
            updateDimensionProperties: {
              range: { sheetId: changeLogGid, dimension: 'ROWS', startIndex: 1, endIndex: 5000 },
              properties: { pixelSize: 21 },
              fields: 'pixelSize',
            },
          },
          { autoResizeDimensions: { dimensions: { sheetId: changeLogGid, dimension: 'COLUMNS', startIndex: 0, endIndex: 6 } } },
        ],
      },
    })

    const clVals = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: 'change_log!A1' })
    if (!clVals.data.values?.length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: 'change_log!A1:F1',
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [['timestamp', 'user', 'role', 'action', 'details', 'type']] },
      })
    } else {
      // Existing tab: backfill the `type` header (column F) if it's missing.
      const fHdr = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: 'change_log!F1' })
      if (!fHdr.data.values?.length) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: sheetId,
          range: 'change_log!F1',
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [['type']] },
        })
      }
    }
  }

  // ── Step 7: write Info tab ───────────────────────────────────────────────────
  if (infoGid !== null) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range: 'Info!A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [
          ['Saadaa Shopify Product Lister — System Information'],
          [''],
          ['ROLES'],
          ['Role', 'Access', 'Description'],
          ['admin',    'All pages (Dashboard + Images + Admin)', 'Full access — manage team, upload products, manage images'],
          ['uploader', 'Dashboard only',                         'Can upload product Excel files to Shopify'],
          ['graphic',  'Images only',                            'Can view and manage product images on Shopify'],
          [''],
          ['SHEET TABS'],
          ['Tab', 'Color', 'Purpose'],
          ['Shopify product listed', 'Indigo', 'Audit log of every product upload — timestamp, status, Shopify ID, errors'],
          ['auth_users',  'Green', 'Team member accounts (email, name, role, password, position)'],
          ['change_log',  'Amber', 'Full action audit trail — who did what and when'],
          ['Info',        'Slate', 'This documentation sheet'],
          [''],
          ['HOW IT WORKS'],
          ['Step', 'Description'],
          ['1 - Upload Excel',    'Upload a filled products_template.xlsx in the Dashboard'],
          ['2 - Validate',        'Tool checks all handles and metafields against Shopify'],
          ['3 - AI Enrichment',   'Claude AI suggests categories and tags'],
          ['4 - Upload to Shopify','Products created as DRAFT with metafields, taxonomy, channels'],
          ['5 - Review & Publish','Admin reviews products in Shopify Admin and publishes'],
          [''],
          ['NOTIFICATIONS'],
          ['Every action sends an email to website@saadaa.in — product uploads, image changes, and member management'],
          ['Every action is also logged to the change_log tab above'],
        ],
      },
    })

    const infoHdr = headerFmt(COLORS.slate)
    infoHdr.repeatCell.range.sheetId = infoGid
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: [
          {
            repeatCell: {
              range: { sheetId: infoGid, startRowIndex: 0, endRowIndex: 1 },
              cell: {
                userEnteredFormat: {
                  textFormat: { bold: true, fontSize: 13, foregroundColor: { red: 0.388, green: 0.4, blue: 0.945 } },
                },
              },
              fields: 'userEnteredFormat(textFormat)',
            },
          },
          { autoResizeDimensions: { dimensions: { sheetId: infoGid, dimension: 'COLUMNS', startIndex: 0, endIndex: 5 } } },
        ],
      },
    })
  }

  return NextResponse.json({ ok: true, message: 'Sheet structure fixed and formatted' })
}
