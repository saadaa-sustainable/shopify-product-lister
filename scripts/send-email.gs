/**
 * Shopify Product Lister — Email sender via Google Apps Script
 *
 * SETUP (one-time):
 * 1. Go to https://script.google.com → New project
 * 2. Paste this entire file, save (Ctrl+S)
 * 3. Click Deploy → New deployment
 *    - Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Authorise when prompted (Gmail send permission)
 * 5. Copy the Web app URL
 * 6. Add it to Vercel as: GOOGLE_APPS_SCRIPT_EMAIL_URL=<paste URL>
 *
 * Gmail free quota: 100 emails/day (personal) or 1500/day (Workspace).
 */

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var to      = data.to      || 'website@saadaa.in';
    var subject = data.subject || '(no subject)';
    var html    = data.html    || '';

    GmailApp.sendEmail(to, subject, '', { htmlBody: html, name: 'Shopify Product Lister' });

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/** Quick test — run this manually from the editor to verify Gmail works */
function testSend() {
  GmailApp.sendEmail(
    'website@saadaa.in',
    '[SPL] Test email',
    '',
    { htmlBody: '<h2>Test from Apps Script</h2><p>Email is working.</p>', name: 'Shopify Product Lister' }
  );
  Logger.log('Test email sent.');
}

/**
 * Send the full project knowledge base email to Devesh.
 * Run this ONCE manually from the Apps Script editor (click Run → sendKnowledgeBaseEmail).
 */
function sendKnowledgeBaseEmail() {
  var to      = 'deveshbhargava1702@gmail.com';
  var subject = '[Saadaa] Shopify Product Lister — Full Project Knowledge Base';

  var html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f0f0f5;font-family:'Helvetica Neue',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f0f5">
<tr><td align="center" style="padding:32px 16px">
<table width="600" cellpadding="0" cellspacing="0" style="border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10)">

  <!-- Header -->
  <tr>
    <td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:28px 36px">
      <p style="margin:0;color:rgba(255,255,255,0.7);font-size:11px;letter-spacing:1.5px;text-transform:uppercase">Saadaa · Internal Tool</p>
      <h1 style="margin:6px 0 0;color:#fff;font-size:22px;font-weight:700">Shopify Product Lister</h1>
      <p style="margin:6px 0 0;color:rgba(255,255,255,0.8);font-size:13px">Complete Project Knowledge Base — April 2026</p>
    </td>
  </tr>

  <!-- Intro -->
  <tr>
    <td style="background:#fff;padding:28px 36px 0">
      <p style="margin:0;font-size:15px;color:#111;font-weight:600">Hi Devesh,</p>
      <p style="margin:10px 0 0;font-size:14px;color:#444;line-height:1.7">
        We are happy to announce that we have successfully built and deployed our own internal tool — the <strong>Shopify Product Lister</strong>. This tool was built entirely in-house and is now live for the team. Below is the complete project knowledge base — everything you need to understand, use, and maintain it.
      </p>
    </td>
  </tr>

  <!-- What it does -->
  <tr>
    <td style="background:#fff;padding:20px 36px 0">
      <h2 style="margin:0;font-size:15px;font-weight:700;color:#6366f1;border-left:3px solid #6366f1;padding-left:10px">What This Tool Does</h2>
      <p style="margin:10px 0 0;font-size:13px;color:#444;line-height:1.8">
        The Shopify Product Lister is a private web app that lets the Saadaa team upload products to our Shopify store in bulk — without touching the Shopify admin UI. Fill an Excel sheet, drop it in, validate, confirm, and products appear in Shopify as drafts. It also includes an Image Manager for the design team and an Admin panel for managing team access.
      </p>
      <ul style="margin:10px 0 0;padding-left:18px;font-size:13px;color:#444;line-height:2">
        <li>Bulk product upload via Excel (one row = one product)</li>
        <li>Pre-flight validation against live Shopify store before any writes</li>
        <li>AI-powered category and tag suggestions (Claude Haiku)</li>
        <li>4-phase upload: product creation → metafields → taxonomy → channel publishing</li>
        <li>Product image manager — upload, reorder, delete (auto WebP conversion under 300KB)</li>
        <li>Full audit log in Google Sheets — every action by every user</li>
        <li>Email notifications on every upload and image change</li>
        <li>All products created as DRAFT — nothing goes live without manual review</li>
      </ul>
    </td>
  </tr>

  <!-- Team Access -->
  <tr>
    <td style="background:#fff;padding:20px 36px 0">
      <h2 style="margin:0;font-size:15px;font-weight:700;color:#6366f1;border-left:3px solid #6366f1;padding-left:10px">Team Access &amp; Roles</h2>
      <p style="margin:10px 0 0;font-size:13px;color:#444;line-height:1.7">The tool has three roles. Each person logs in with their own credentials and sees only what their role allows.</p>

      <div style="margin:14px 0 0;padding:14px 18px;background:#f8f8ff;border-radius:10px;border:1px solid #e0e0f5">
        <p style="margin:0;font-size:13px;font-weight:700;color:#6366f1">Admin — Full Access</p>
        <p style="margin:4px 0 0;font-size:12px;color:#555">Dashboard + Image Manager + Admin Panel (manage team, upload products, manage images)</p>
        <p style="margin:8px 0 0;font-size:12px;color:#333">
          Devesh Bhargava (devesh@saadaa.in)<br>
          Mahesh Tekwani (mahesh@saadaa.in)<br>
          Akshay Shivpuri (akshay@saadaa.in)<br>
          Prakash Motish (prakash@saadaa.in)
        </p>
      </div>

      <div style="margin:10px 0 0;padding:14px 18px;background:#f0fdf4;border-radius:10px;border:1px solid #bbf7d0">
        <p style="margin:0;font-size:13px;font-weight:700;color:#059669">Uploader — Dashboard Only</p>
        <p style="margin:4px 0 0;font-size:12px;color:#555">Upload Excel → Validate → AI Enrichment → Publish to Shopify → Download results</p>
        <p style="margin:8px 0 0;font-size:12px;color:#333">
          Website Team (website@saadaa.in)<br>
          Mukesh Kumar Sharma (mukesh@saadaa.in)
        </p>
      </div>

      <div style="margin:10px 0 0;padding:14px 18px;background:#fffbeb;border-radius:10px;border:1px solid #fde68a">
        <p style="margin:0;font-size:13px;font-weight:700;color:#b45309">Graphic — Image Manager Only</p>
        <p style="margin:4px 0 0;font-size:12px;color:#555">Search products, view/reorder/upload/delete images — no product creation access</p>
        <p style="margin:8px 0 0;font-size:12px;color:#333">
          Komal Untwal (komal@saadaa.in)<br>
          Riya Nandwani (riya@saadaa.in)
        </p>
      </div>

      <p style="margin:12px 0 0;font-size:12px;color:#666">Access is managed by any Admin directly from the Admin panel inside the tool.</p>
    </td>
  </tr>

  <!-- Tech Stack -->
  <tr>
    <td style="background:#fff;padding:20px 36px 0">
      <h2 style="margin:0;font-size:15px;font-weight:700;color:#6366f1;border-left:3px solid #6366f1;padding-left:10px">Tech Stack</h2>
      <ul style="margin:10px 0 0;padding-left:18px;font-size:13px;color:#444;line-height:2">
        <li><strong>Framework:</strong> Next.js 16 (App Router, TypeScript) — hosted on Vercel</li>
        <li><strong>Styling:</strong> Tailwind CSS v4 — mobile-first, works on phone</li>
        <li><strong>Auth:</strong> JWT via jose + HttpOnly cookies — role-based access</li>
        <li><strong>Shopify:</strong> REST API (product create) + GraphQL (metafields, taxonomy, channels)</li>
        <li><strong>Google Sheets:</strong> googleapis npm — audit log, user store, change log</li>
        <li><strong>AI:</strong> Claude Haiku 4.5 — category and tag enrichment</li>
        <li><strong>Email:</strong> Google Apps Script (GmailApp) — free, no third-party SaaS</li>
        <li><strong>Image conversion:</strong> Canvas API client-side — all uploads auto-converted to WebP under 300KB</li>
      </ul>
    </td>
  </tr>

  <!-- Google Sheets -->
  <tr>
    <td style="background:#fff;padding:20px 36px 0">
      <h2 style="margin:0;font-size:15px;font-weight:700;color:#6366f1;border-left:3px solid #6366f1;padding-left:10px">Google Sheets Audit Log</h2>
      <p style="margin:10px 0 0;font-size:13px;color:#444;line-height:1.8">
        Every action is logged automatically to our Google Sheet with 4 tabs:
      </p>
      <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;color:#444;line-height:2">
        <li><strong>Shopify product listed</strong> (indigo) — full upload audit log with Shopify IDs and outcomes</li>
        <li><strong>auth_users</strong> (green) — team member accounts, roles, and passwords</li>
        <li><strong>change_log</strong> (amber) — every action by every user with timestamp</li>
        <li><strong>Info</strong> (slate) — documentation and role reference</li>
      </ul>
    </td>
  </tr>

  <!-- Key Links -->
  <tr>
    <td style="background:#fff;padding:20px 36px 0">
      <h2 style="margin:0;font-size:15px;font-weight:700;color:#6366f1;border-left:3px solid #6366f1;padding-left:10px">Key Links</h2>
      <ul style="margin:10px 0 0;padding-left:18px;font-size:13px;color:#444;line-height:2.2">
        <li><strong>GitHub Repository:</strong> <a href="https://github.com/saadaa-sustainable/shopify-product-lister" style="color:#6366f1">github.com/saadaa-sustainable/shopify-product-lister</a></li>
        <li><strong>Download Source Code ZIP:</strong> <a href="https://github.com/saadaa-sustainable/shopify-product-lister/archive/refs/heads/master.zip" style="color:#6366f1">Download master.zip</a></li>
        <li><strong>Full Project Documentation (Google Doc):</strong> <a href="https://docs.google.com/document/d/1pu-PYXhc3vJ85j5CuGu9aKY55h4gLd9MIMCNkSr_hQ8/edit" style="color:#6366f1">View Documentation</a></li>
        <li><strong>Google Sheets Audit Log:</strong> <a href="https://docs.google.com/spreadsheets/d/1iTvfPRQkQdcMzBJ6QkpVO2FVy6GAwZ7IdaS86eqcUYA" style="color:#6366f1">View Sheet</a></li>
        <li><strong>Shopify Admin:</strong> <a href="https://saadaa-design.myshopify.com/admin" style="color:#6366f1">saadaa-design.myshopify.com/admin</a></li>
      </ul>
    </td>
  </tr>

  <!-- Important Notes -->
  <tr>
    <td style="background:#fff;padding:20px 36px 0">
      <h2 style="margin:0;font-size:15px;font-weight:700;color:#dc2626;border-left:3px solid #dc2626;padding-left:10px">Important Notes</h2>
      <ul style="margin:10px 0 0;padding-left:18px;font-size:13px;color:#444;line-height:2">
        <li>Products are <strong>always created as DRAFT</strong> — must be manually published in Shopify Admin</li>
        <li>Never share login credentials externally — all access is managed via the Admin panel</li>
        <li>The tool writes to the live production Shopify store — always validate before uploading</li>
        <li>Google Sheet passwords are visible to all Admins — treat them as internal credentials</li>
        <li>GitHub repo is private — only team members with access can view or download the code</li>
      </ul>
    </td>
  </tr>

  <!-- Getting Started -->
  <tr>
    <td style="background:#fff;padding:20px 36px 28px">
      <h2 style="margin:0;font-size:15px;font-weight:700;color:#6366f1;border-left:3px solid #6366f1;padding-left:10px">Getting Started</h2>
      <p style="margin:10px 0 0;font-size:13px;color:#444;line-height:1.8">
        Log in with the credentials that have been set up for you. The tool will automatically take you to the screen your role allows. Uploaders — always download the Excel template fresh from Step 1. Graphic team — search for the product by name and manage images directly.
      </p>
      <p style="margin:12px 0 0;font-size:13px;color:#444">Questions or access requests — reach out to any Admin.</p>
      <p style="margin:16px 0 0;font-size:13px;color:#333;font-weight:600">— Saadaa Team</p>
    </td>
  </tr>

  <!-- Footer -->
  <tr>
    <td style="background:#f8f8fb;padding:16px 36px;border-top:1px solid #eeeeef">
      <p style="margin:0;font-size:11px;color:#999">Sent by Shopify Product Lister · Saadaa Internal Tool · ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body></html>`;

  GmailApp.sendEmail(to, subject, '', { htmlBody: html, name: 'Saadaa · Shopify Product Lister' });
  Logger.log('Knowledge base email sent to ' + to);
}
