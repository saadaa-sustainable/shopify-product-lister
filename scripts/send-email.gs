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
