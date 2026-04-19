/**
 * Shopify Product Lister — Team Guide Generator
 *
 * HOW TO RUN (one-time):
 * 1. Go to https://script.google.com → New project
 * 2. Paste this entire file, save (Ctrl+S)
 * 3. Click Run → createTeamDoc
 * 4. Authorise when prompted (Google Docs + Drive permission)
 * 5. A link to the new doc appears in the Execution log
 *
 * The script creates a fully formatted Google Doc in your Drive root.
 * Share it with your team via the normal Google Docs share button.
 */

// ─── Colour palette ───────────────────────────────────────────────────────────
const C = {
  indigo:     '#4f46e5',
  indigoBg:   '#eef2ff',
  green:      '#16a34a',
  greenBg:    '#f0fdf4',
  amber:      '#d97706',
  amberBg:    '#fffbeb',
  red:        '#dc2626',
  redBg:      '#fef2f2',
  slate:      '#475569',
  slateBg:    '#f8fafc',
  headerBg:   '#f1f5f9',
  border:     '#e2e8f0',
  text:       '#1e293b',
  muted:      '#64748b',
  white:      '#ffffff',
}

// ─── Entry point ──────────────────────────────────────────────────────────────
function createTeamDoc() {
  const doc  = DocumentApp.create('📦 Shopify Product Lister — Team Guide')
  const body = doc.getBody()
  body.clear()
  body.setMarginTop(56).setMarginBottom(56).setMarginLeft(72).setMarginRight(72)

  // ── Cover ──────────────────────────────────────────────────────────────────
  addTitle(body, '📦 Shopify Product Lister')
  addSubtitle(body, 'Team Guide · Saadaa Design · April 2026 · Internal use only')
  addDivider(body)

  // ── Table of Contents ──────────────────────────────────────────────────────
  addH1(body, '📋 Contents')
  const tocItems = [
    '1. What is this tool?',
    '2. Team Roles & Access',
    '3. How to Log In',
    '4. Uploader Guide — Adding Products',
    '5. Graphic Guide — Managing Images',
    '6. Admin Guide — Managing the Team',
    '7. The Google Sheet (Audit Log)',
    '8. Email Notifications',
    '9. FAQ & Troubleshooting',
    '10. Technical Reference',
  ]
  tocItems.forEach(t => addBullet(body, t))
  addDivider(body)

  // ── 1. What is this tool? ─────────────────────────────────────────────────
  addH1(body, '1. What is this tool?')
  addBody(body,
    'The Shopify Product Lister is a private web app that lets the Saadaa team upload products to your Shopify store in bulk — without touching the Shopify admin UI directly.'
  )
  addBody(body,
    'You fill an Excel sheet, drop it into the tool, review it, click upload, and the products appear in Shopify as drafts. Nothing goes live until you manually publish in Shopify. The tool also lets the graphic team manage product images, and gives admins full control over who can access the tool.'
  )
  addCallout(body, '🔒 All products are created as DRAFT — nothing goes live automatically.', C.indigoBg, C.indigo)
  addDivider(body)

  // ── 2. Roles ───────────────────────────────────────────────────────────────
  addH1(body, '2. Team Roles & Access')
  addBody(body, 'Three roles exist. Each person sees only what they need. Roles are assigned from the Admin Panel.')

  const roleTable = [
    ['Role', 'Pages they see', 'What they can do'],
    ['Admin',    'Dashboard + Image Manager + Admin Panel', 'Upload products, manage images, add/remove team members, change passwords, view all logs'],
    ['Uploader', 'Dashboard only',                         'Upload products in bulk via the Excel template'],
    ['Graphic',  'Image Manager only',                     'Upload, reorder, and delete product images'],
  ]
  addTable(body, roleTable, [80, 160, 260])
  addBody(body, 'If you cannot see a page you expect, ask an Admin to check your role.')
  addDivider(body)

  // ── 3. Log In ──────────────────────────────────────────────────────────────
  addH1(body, '3. How to Log In')
  addNumbered(body, 'Go to the tool URL in your browser — works on mobile and desktop.')
  addNumbered(body, 'Enter your email address and password.')
  addNumbered(body, 'Click Sign In.')
  addNumbered(body, 'You are taken directly to the page for your role.')
  addBody(body, '')
  addCallout(body, '⏱ Sessions stay active for 7 days. Log out via the top navigation. Forgot your password? Ask an Admin — they can reveal and change it from the Admin Panel.', C.slateBg, C.slate)
  addDivider(body)

  // ── 4. Uploader Guide ─────────────────────────────────────────────────────
  addH1(body, '4. Uploader Guide — Adding Products')
  addBody(body, 'This is the main workflow for the product team. It has five steps.')

  addH2(body, 'Step 1 — Fill the Excel Template')
  addNumbered(body, 'On the Dashboard, click Download Template to get the latest Excel file.')
  addNumbered(body, 'Fill it in — one row per product. Key columns:')
  const colTable = [
    ['Column', 'Description', 'Required?'],
    ['title',               'Product name shown in Shopify',              '✅ Yes'],
    ['product_name',        'Display name for the team',                  ''],
    ['description',         'Plain text — formatted to HTML automatically',''],
    ['base_price',          'Selling price in INR',                       '✅ Yes'],
    ['compare_at_price',    'Crossed-out "was" price',                    ''],
    ['sku',                 'Stock keeping unit code',                    ''],
    ['variant_weights',     'Weight in grams (e.g. 140)',                 ''],
    ['option_name_1',       'Variant type (e.g. Size)',                   ''],
    ['option_values_1',     'Variant values (e.g. S,M,L,XL,XXL)',        ''],
    ['metafield_custom.fabric', 'Fabric type metafield (and others like it)', ''],
  ]
  addTable(body, colTable, [140, 230, 80])
  addNumbered(body, 'Save the file as .xlsx.')
  addBody(body, '')
  addCallout(body, '💡 Tips: Look at the Example sheet in the template for a filled sample row. Leave cells blank rather than typing "N/A". For multiple variants at different prices use the format S:299,M:349,L:399', C.slateBg, C.slate)

  addH2(body, 'Step 2 — Upload the File')
  addNumbered(body, 'Go to the Dashboard.')
  addNumbered(body, 'Drag your .xlsx file onto the upload zone, or click Browse to pick it.')
  addNumbered(body, 'The tool reads the file instantly in your browser — no waiting.')
  addNumbered(body, 'You\'ll see a preview table of all the rows found.')
  addNumbered(body, 'Click Next: Validate.')

  addH2(body, 'Step 3 — Validation')
  addBody(body, 'Before anything is sent to Shopify, the tool checks every row for problems. This step does NOT write anything to Shopify.')
  addBullet(body, 'Required fields are filled')
  addBullet(body, 'Metafield references point to real Shopify objects')
  addBullet(body, 'Handles are valid (no duplicates in store)')
  addBullet(body, 'Price and weight values are numbers')
  addBody(body, 'Fix the Excel and re-upload if there are errors. When all rows show green, click Next: Upload to Shopify.')

  addH2(body, 'Step 4 — Upload to Shopify')
  addNumbered(body, 'A confirmation dialog shows how many products will be created and the first few names.')
  addNumbered(body, 'Review, then click Yes, Upload.')
  addNumbered(body, 'A live progress bar shows each product being created in real-time.')
  addNumbered(body, 'Each product goes through 4 internal phases automatically:')
  addBody(body, '')
  const phaseTable = [
    ['Phase', 'What happens'],
    ['1 — REST',    'Creates the product: title, price, description, variants, tags. Status = Draft.'],
    ['2 — GraphQL', 'Attaches typed metafields (fabric, care, colour, etc.)'],
    ['3 — GraphQL', 'Sets the Shopify Standard Product Taxonomy category using AI.'],
    ['4 — GraphQL', 'Publishes the product to all sales channels.'],
  ]
  addTable(body, phaseTable, [120, 380])
  addBody(body, '')
  addCallout(body, '⚠️ Phases 2–4 failures are non-fatal. If a phase fails, the product is still created — it will show as "partial" status. Check the errors column for details.', C.amberBg, C.amber)
  addNumbered(body, 'When done, confetti 🎉 and the Results screen appears.')

  addH2(body, 'Step 5 — Results')
  addBody(body, 'The results screen shows every product with:')
  addBullet(body, 'Status: success / partial / error')
  addBullet(body, 'Shopify link: click to open the product in Shopify admin directly')
  addBullet(body, 'Errors: details if anything failed in any phase')
  addBody(body, 'You can download the results as Excel. The upload is automatically logged to the Google Sheet.')

  addH2(body, 'Status meanings')
  const statusTable = [
    ['Status',  'Meaning'],
    ['✅ success',  'All 4 phases completed. Product is in Shopify with metafields, category, and channels set.'],
    ['⚠️ partial',  'Product was created but one or more of phases 2–4 had an issue. Check the errors column.'],
    ['❌ error',    'Product was not created at all. Check the errors column for the reason.'],
  ]
  addTable(body, statusTable, [90, 410])
  addDivider(body)

  // ── 5. Graphic Guide ──────────────────────────────────────────────────────
  addH1(body, '5. Graphic Guide — Managing Images')
  addBody(body, 'The Image Manager lets you manage product photos without needing Shopify admin access.')

  addH2(body, 'Finding a product')
  addNumbered(body, 'Go to the Image Manager page.')
  addNumbered(body, 'Enter the Shopify Product ID in the search box. Get this from the uploader, or from the Shopify URL: admin/products/1234567890')
  addNumbered(body, 'Click Load — the product\'s current images appear as a gallery.')

  addH2(body, 'Uploading an image')
  addNumbered(body, 'Click Upload Image or drag a file onto the upload area.')
  addNumbered(body, 'Supported formats: JPG, PNG, WebP, GIF.')
  addNumbered(body, 'The image uploads directly to Shopify and appears in the gallery immediately.')
  addNumbered(body, 'An email notification is sent automatically.')

  addH2(body, 'Reordering images')
  addBody(body, 'Drag images left/right in the gallery to change their display order. The first image becomes the product\'s main (featured) image in Shopify. Changes save automatically.')

  addH2(body, 'Deleting an image')
  addNumbered(body, 'Hover over the image and click the ✕ button.')
  addNumbered(body, 'A confirmation dialog appears — confirm to delete permanently.')
  addCallout(body, '🚫 Deletion cannot be undone. The confirmation dialog is there to protect you.', C.redBg, C.red)
  addDivider(body)

  // ── 6. Admin Guide ────────────────────────────────────────────────────────
  addH1(body, '6. Admin Guide — Managing the Team')

  addH2(body, 'Adding a new team member')
  addNumbered(body, 'Go to the Admin Panel.')
  addNumbered(body, 'In the Team Members card, click Add Member.')
  addNumbered(body, 'Enter their name, email address, role (Admin / Uploader / Graphic), and a password.')
  addNumbered(body, 'Click Add — they can log in immediately.')

  addH2(body, 'Changing a password')
  addNumbered(body, 'In the Login Credentials card, find the user.')
  addNumbered(body, 'Click the 👁 icon to reveal their current password.')
  addNumbered(body, 'Click Change, type the new password, press Enter or click Save.')
  addNumbered(body, 'The new password works on their next login.')

  addH2(body, 'Removing a team member')
  addNumbered(body, 'In the Team Members card, find the user.')
  addNumbered(body, 'Click Remove next to their name.')
  addNumbered(body, 'Their account is deleted and they can no longer log in.')

  addH2(body, 'Changing a role')
  addNumbered(body, 'In the Team Members card, use the role dropdown next to the user\'s name.')
  addNumbered(body, 'The change takes effect on their next page load.')

  addH2(body, 'Quick Links')
  addBullet(body, '🛍️ Shopify Admin — go to the products list')
  addBullet(body, '📊 Google Sheet — open the upload audit log')
  addBullet(body, '📦 Product Upload — go to the Dashboard')
  addBullet(body, '🖼️ Image Upload — go to the Image Manager')
  addDivider(body)

  // ── 7. Google Sheet ───────────────────────────────────────────────────────
  addH1(body, '7. The Google Sheet (Audit Log)')
  addBody(body, 'Every action in the tool is logged automatically to a shared Google Sheet. Admins can open it via Quick Links in the Admin Panel.')

  const sheetTable = [
    ['Tab', 'Colour', 'What it contains'],
    ['Shopify product listed', 'Indigo', 'Every product upload — timestamp, status, Shopify ID, handle, admin URL, metafield summary, channels published, errors, and all original input columns'],
    ['auth_users',  'Green', 'Team member accounts (email, name, role, password). Managed by the Admin Panel.'],
    ['change_log',  'Amber', 'Every significant action: who did what, when. Product uploads, image changes, user management, password changes.'],
    ['Info',        'Slate', 'Sheet setup notes and creation date.'],
  ]
  addTable(body, sheetTable, [130, 60, 310])
  addCallout(body, '⚠️ Do not manually edit the auth_users tab — use the Admin Panel instead. Manual edits may be overwritten by the tool.', C.amberBg, C.amber)
  addDivider(body)

  // ── 8. Emails ─────────────────────────────────────────────────────────────
  addH1(body, '8. Email Notifications')
  addBody(body, 'Automatic emails are sent to website@saadaa.in for every significant action. Subject lines are prefixed [SPL] for easy Gmail filtering.')

  const emailTable = [
    ['Event', 'Email content'],
    ['Product batch uploaded',      'Summary with success/fail counts, uploader name, and timestamp'],
    ['Image added to a product',    'Product name, filename, uploaded-by, timestamp, image thumbnail'],
    ['Image deleted from a product','Product name, deleted-by, timestamp, thumbnail of the deleted image'],
  ]
  addTable(body, emailTable, [180, 320])
  addDivider(body)

  // ── 9. FAQ ────────────────────────────────────────────────────────────────
  addH1(body, '9. FAQ & Troubleshooting')

  const faqs = [
    ['The file won\'t upload — nothing happens when I drop it',
     'Make sure the file is saved as .xlsx (not .xls or .csv). Only Excel format is supported. Try the Browse button if drag-and-drop is not working on your device.'],
    ['Validation shows "handle not found" errors',
     'A metafield column references a Shopify handle (product or metaobject) that does not exist in the store. Check the spelling — handles are lowercase with hyphens, e.g. black-v-neck-tshirt.'],
    ['A product shows "partial" status',
     'The product was created in Shopify but one of the later steps (metafields, category, or channels) had an error. Click the Shopify link to see the product and manually add the missing data, or check the errors column.'],
    ['I uploaded a product but can\'t find it in Shopify',
     'All products are created as Drafts. In Shopify admin, go to Products → filter by Status = Draft.'],
    ['The image I deleted is still showing',
     'Try refreshing the product in the Image Manager — re-enter the product ID and click Load. The deletion is immediate on Shopify\'s side.'],
    ['I can\'t log in',
     'Check you are using the correct email (not a nickname/alias). Passwords are case-sensitive. Ask an Admin to reveal and confirm your password from the Admin Panel.'],
    ['I\'m being redirected away from a page I should see',
     'Your role may have changed. Log out and log back in to refresh your session. If it persists, contact an Admin to check your role in the Admin Panel.'],
    ['The Google Sheet is showing wrong column headers',
     'This can happen if the sheet was set up with an older version of the tool. Do one more product upload — the headers are automatically corrected on every upload.'],
  ]
  faqs.forEach(([q, a]) => {
    addH2(body, q)
    addBody(body, a)
  })
  addDivider(body)

  // ── 10. Technical Reference ───────────────────────────────────────────────
  addH1(body, '10. Technical Reference')
  addBody(body, 'For developers and admins managing the deployment.')

  addH2(body, 'Tech Stack')
  const stackTable = [
    ['Layer', 'Technology'],
    ['Framework',      'Next.js 16 (App Router, TypeScript)'],
    ['Hosting',        'Vercel — auto-deploy on git push to master'],
    ['Styling',        'Tailwind CSS v4'],
    ['Auth',           'JWT (jose) + HttpOnly cookies, 7-day expiry'],
    ['Shopify',        'REST + GraphQL Admin API'],
    ['Google Sheets',  'googleapis npm (service account auth)'],
    ['AI enrichment',  'Claude Haiku 4.5 (claude-haiku-4-5-20251001) — optional'],
    ['Email',          'Google Apps Script → GmailApp (free, no third-party)'],
    ['Excel parsing',  'SheetJS (xlsx) — runs in browser, no server upload'],
  ]
  addTable(body, stackTable, [130, 370])

  addH2(body, 'Environment Variables (set in Vercel)')
  const envTable = [
    ['Variable', 'Required', 'Description'],
    ['SHOPIFY_STORE',                        '✅', 'Store domain, e.g. saadaa-design.myshopify.com'],
    ['SHOPIFY_ACCESS_TOKEN',                 '✅', 'Custom app Admin API token'],
    ['SHOPIFY_API_VERSION',                  '✅', 'e.g. 2025-10'],
    ['NEXT_PUBLIC_SHOPIFY_STORE',            '✅', 'Same store domain — exposed to browser for admin links'],
    ['AUTH_SECRET',                          '✅', 'Random string (min 32 chars) for JWT signing'],
    ['GOOGLE_SHEET_ID',                      '✅', 'ID from the Google Sheet URL'],
    ['GOOGLE_SERVICE_ACCOUNT_JSON_BASE64',   '✅', 'base64(service_account.json)'],
    ['ANTHROPIC_API_KEY',                    '☑ optional', 'Enables Claude AI enrichment for categories/tags'],
    ['GOOGLE_APPS_SCRIPT_EMAIL_URL',         '☑ optional', 'Apps Script web app URL for email notifications'],
  ]
  addTable(body, envTable, [200, 70, 230])

  addH2(body, 'Required Shopify API Scopes')
  addBullet(body, 'read_products')
  addBullet(body, 'write_products')
  addBullet(body, 'read_metaobjects')
  addBullet(body, 'read_publications')
  addBullet(body, 'write_publications')
  addCallout(body, '⚠️ Without read_publications + write_publications, Phase 4 (channel publishing) will fail for every product.', C.amberBg, C.amber)

  addH2(body, 'Local Development')
  addBody(body, 'cd web\nnpm install\n# create web/.env.local with the env vars above\nnpm run dev   →  http://localhost:3000')

  addH2(body, 'Google Apps Script Email Setup')
  addNumbered(body, 'Go to script.google.com → New project.')
  addNumbered(body, 'Paste the contents of scripts/send-email.gs.')
  addNumbered(body, 'Deploy → Web App → Execute as: Me → Access: Anyone.')
  addNumbered(body, 'Copy the Web App URL.')
  addNumbered(body, 'Add to Vercel as: GOOGLE_APPS_SCRIPT_EMAIL_URL=<URL>')

  // ── Footer ─────────────────────────────────────────────────────────────────
  addDivider(body)
  const footer = body.appendParagraph('Shopify Product Lister · Saadaa Design · Confidential · April 2026')
  footer.setAlignment(DocumentApp.HorizontalAlignment.CENTER)
  footer.editAsText().setFontSize(9).setForegroundColor(C.muted)

  doc.saveAndClose()

  const url = 'https://docs.google.com/document/d/' + doc.getId() + '/edit'
  Logger.log('✅ Doc created: ' + url)
  console.log('✅ Doc created: ' + url)

  // Also try to show a UI alert if running from editor
  try {
    SpreadsheetApp.getUi().alert('Doc created!\n' + url)
  } catch(e) { /* running headless */ }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function addTitle(body, text) {
  const p = body.appendParagraph(text)
  p.setHeading(DocumentApp.ParagraphHeading.TITLE)
  p.editAsText().setForegroundColor(C.indigo).setBold(true)
  return p
}

function addSubtitle(body, text) {
  const p = body.appendParagraph(text)
  p.setHeading(DocumentApp.ParagraphHeading.SUBTITLE)
  p.editAsText().setForegroundColor(C.muted)
  return p
}

function addH1(body, text) {
  const p = body.appendParagraph(text)
  p.setHeading(DocumentApp.ParagraphHeading.HEADING1)
  p.editAsText().setForegroundColor(C.indigo)
  return p
}

function addH2(body, text) {
  const p = body.appendParagraph(text)
  p.setHeading(DocumentApp.ParagraphHeading.HEADING2)
  p.editAsText().setForegroundColor(C.text)
  return p
}

function addBody(body, text) {
  const p = body.appendParagraph(text)
  p.setHeading(DocumentApp.ParagraphHeading.NORMAL)
  p.editAsText().setFontSize(11).setForegroundColor(C.text)
  return p
}

function addBullet(body, text) {
  const item = body.appendListItem(text)
  item.setGlyphType(DocumentApp.GlyphType.BULLET)
  item.setNestingLevel(0)
  item.editAsText().setFontSize(11).setForegroundColor(C.text)
  return item
}

function addNumbered(body, text) {
  const item = body.appendListItem(text)
  item.setGlyphType(DocumentApp.GlyphType.DECIMAL)
  item.setNestingLevel(0)
  item.editAsText().setFontSize(11).setForegroundColor(C.text)
  return item
}

function addDivider(body) {
  body.appendHorizontalRule()
}

function addCallout(body, text, bgColor, borderColor) {
  const p = body.appendParagraph(text)
  p.setHeading(DocumentApp.ParagraphHeading.NORMAL)
  p.setIndentStart(12).setIndentEnd(12)
  p.setSpacingBefore(8).setSpacingAfter(8)
  p.editAsText().setFontSize(11).setForegroundColor(borderColor).setBold(false)
  // Note: background colour on paragraphs requires the Docs REST API;
  // Apps Script cannot set paragraph background colour directly.
  // The text colour + indent gives a clear visual callout instead.
  return p
}

function addTable(body, data, colWidths) {
  // Pad all rows to same column count
  const cols = data[0].length
  const paddedData = data.map(row => {
    while (row.length < cols) row.push('')
    return row
  })

  const table = body.appendTable(paddedData)
  table.setBorderColor(C.border)
  table.setBorderWidth(1)

  // Set column widths if provided
  if (colWidths) {
    for (let r = 0; r < table.getNumRows(); r++) {
      const row = table.getRow(r)
      for (let c = 0; c < row.getNumCells() && c < colWidths.length; c++) {
        row.getCell(c).setWidth(colWidths[c])
      }
    }
  }

  // Style header row
  const header = table.getRow(0)
  for (let c = 0; c < header.getNumCells(); c++) {
    const cell = header.getCell(c)
    cell.setBackgroundColor(C.headerBg)
    cell.editAsText()
      .setFontSize(11)
      .setBold(true)
      .setForegroundColor(C.text)
  }

  // Style data rows
  for (let r = 1; r < table.getNumRows(); r++) {
    const row = table.getRow(r)
    const bg = r % 2 === 0 ? C.slateBg : C.white
    for (let c = 0; c < row.getNumCells(); c++) {
      const cell = row.getCell(c)
      cell.setBackgroundColor(bg)
      cell.editAsText()
        .setFontSize(10.5)
        .setBold(false)
        .setForegroundColor(C.text)
    }
  }

  return table
}
