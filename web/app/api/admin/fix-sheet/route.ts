import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import path from 'path'
import fs from 'fs'

export const runtime = 'nodejs'

function loadCredentials(): Record<string, unknown> | null {
  try {
    const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
    if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    const filePath = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH
    if (filePath) {
      for (const p of [path.resolve(process.cwd(), filePath), path.resolve(process.cwd(), '..', filePath)])
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'))
    }
  } catch { /* fall through */ }
  return null
}

export async function POST(req: NextRequest) {
  const caller = await getSessionUser()
  if (!caller || caller.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const creds = loadCredentials()
  const sheetId = process.env.GOOGLE_SHEET_ID
  if (!creds || !sheetId) return NextResponse.json({ error: 'Sheets not configured' }, { status: 500 })

  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
  const sheets = google.sheets({ version: 'v4', auth })

  // Get all sheet metadata
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'sheets.properties' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sheetList: any[] = meta.data.sheets ?? []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getGid = (title: string) => sheetList.find((s: any) => s.properties?.title === title)?.properties?.sheetId ?? null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const titles: string[] = sheetList.map((s: any) => s.properties?.title ?? '')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const requests: any[] = []

  // 1. Rename first sheet → "Shopify product listed" (if it's still Sheet1 or similar)
  const firstSheet = sheetList[0]
  const firstTitle: string = firstSheet?.properties?.title ?? ''
  if (firstTitle && !['Shopify product listed', 'auth_users', 'user_passwords', 'Info'].includes(firstTitle)) {
    requests.push({
      updateSheetProperties: {
        properties: { sheetId: firstSheet.properties.sheetId, title: 'Shopify product listed' },
        fields: 'title',
      },
    })
  }

  // Helper to ensure a tab exists
  const needsTab = (name: string) => !titles.includes(name)

  // 2. Create auth_users tab if missing
  if (needsTab('auth_users')) {
    requests.push({ addSheet: { properties: { title: 'auth_users' } } })
  }

  // 3. Create Info tab if missing
  if (needsTab('Info')) {
    requests.push({ addSheet: { properties: { title: 'Info' } } })
  }

  if (requests.length > 0) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: sheetId, requestBody: { requests } })
  }

  // Re-fetch gids after creating tabs
  const meta2 = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'sheets.properties' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sheetList2: any[] = meta2.data.sheets ?? []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getGid2 = (title: string) => sheetList2.find((s: any) => s.properties?.title === title)?.properties?.sheetId ?? null

  // 4. Format "Shopify product listed" tab
  const uploadGid = getGid2('Shopify product listed') ?? getGid2(firstTitle)
  if (uploadGid !== null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: [
          // Freeze row 1
          { updateSheetProperties: { properties: { sheetId: uploadGid, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
          // Bold + background on header
          {
            repeatCell: {
              range: { sheetId: uploadGid, startRowIndex: 0, endRowIndex: 1 },
              cell: {
                userEnteredFormat: {
                  textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
                  backgroundColor: { red: 0.388, green: 0.4, blue: 0.945 }, // #6366f1
                  verticalAlignment: 'MIDDLE',
                  wrapStrategy: 'CLIP',
                },
              },
              fields: 'userEnteredFormat(textFormat,backgroundColor,verticalAlignment,wrapStrategy)',
            },
          },
          // Clip all data rows (prevents tall rows)
          {
            repeatCell: {
              range: { sheetId: uploadGid, startRowIndex: 1 },
              cell: { userEnteredFormat: { wrapStrategy: 'CLIP', verticalAlignment: 'TOP' } },
              fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)',
            },
          },
          // Auto-resize all columns
          { autoResizeDimensions: { dimensions: { sheetId: uploadGid, dimension: 'COLUMNS', startIndex: 0, endIndex: 30 } } },
        ],
      },
    })
  }

  // 5. Format auth_users tab header
  const authGid = getGid2('auth_users')
  if (authGid !== null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: [
          { updateSheetProperties: { properties: { sheetId: authGid, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
          {
            repeatCell: {
              range: { sheetId: authGid, startRowIndex: 0, endRowIndex: 1 },
              cell: {
                userEnteredFormat: {
                  textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
                  backgroundColor: { red: 0.388, green: 0.4, blue: 0.945 },
                  wrapStrategy: 'CLIP',
                },
              },
              fields: 'userEnteredFormat(textFormat,backgroundColor,wrapStrategy)',
            },
          },
        ],
      },
    })

    // Write headers if empty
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

  // 6. Write Info tab content
  const infoGid = getGid2('Info')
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
          ['admin', 'All pages', 'Full access: manage team, upload products, manage images'],
          ['uploader', 'Dashboard only', 'Can upload product Excel files to Shopify'],
          ['graphic', 'Images only', 'Can view and manage product images on Shopify'],
          [''],
          ['SHEET TABS'],
          ['Tab', 'Purpose'],
          ['Shopify product listed', 'Audit log of every product upload — timestamp, status, Shopify ID, errors'],
          ['auth_users', 'Team member accounts (email, name, role, password, position)'],
          ['user_passwords', 'Deprecated — password overrides now stored in auth_users'],
          ['Info', 'This documentation sheet'],
          [''],
          ['HOW IT WORKS'],
          ['Step', 'Description'],
          ['1 - Upload Excel', 'Upload a filled products_template.xlsx in the Dashboard'],
          ['2 - Validate', 'Tool checks all handles and metafields against Shopify'],
          ['3 - AI Enrichment', 'Claude AI suggests categories and tags'],
          ['4 - Upload to Shopify', 'Products created as DRAFT with metafields, taxonomy, channels'],
          ['5 - Review & Publish', 'Admin reviews products in Shopify Admin and publishes'],
          [''],
          ['NOTIFICATIONS'],
          ['Every action sends an email to website@saadaa.in — product uploads, image changes, and member management'],
        ],
      },
    })

    // Format Info tab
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

  return NextResponse.json({ ok: true, message: 'Sheet formatted successfully' })
}
