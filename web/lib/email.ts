// Email notifications via Google Apps Script (free — uses Gmail quota).
// Requires GOOGLE_APPS_SCRIPT_EMAIL_URL env var — silently skips if not set.
// Deploy scripts/send-email.gs as a Web App (Execute as: Me, Access: Anyone).

import { escapeHtml } from './safe-text'

const TO = 'website@saadaa.in'

function template(title: string, rows: { label: string; value: string }[], extra?: string): string {
  const rowsHtml = rows.map(r => `
    <tr>
      <td style="padding:8px 0;color:#666;font-size:13px;width:160px;vertical-align:top">${r.label}</td>
      <td style="padding:8px 0;color:#111;font-size:13px;font-weight:500;vertical-align:top">${r.value}</td>
    </tr>`).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f0f0f5;font-family:'Helvetica Neue',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f0f5">
  <tr><td align="center" style="padding:32px 16px">
    <table width="560" cellpadding="0" cellspacing="0" style="border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10)">
      <tr>
        <td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:24px 32px">
          <p style="margin:0;color:rgba(255,255,255,0.7);font-size:12px;letter-spacing:1px;text-transform:uppercase">Saadaa · Internal Tool</p>
          <h1 style="margin:4px 0 0;color:#fff;font-size:20px;font-weight:700">Shopify Product Lister</h1>
        </td>
      </tr>
      <tr>
        <td style="background:#fff;padding:24px 32px 0">
          <h2 style="margin:0;font-size:17px;font-weight:700;color:#111">${title}</h2>
          <div style="margin:4px 0 0;height:3px;width:40px;background:linear-gradient(90deg,#6366f1,#8b5cf6);border-radius:2px"></div>
        </td>
      </tr>
      <tr>
        <td style="background:#fff;padding:16px 32px 24px">
          <table width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table>
          ${extra ? `<div style="margin-top:16px;padding:14px;background:#f8f8ff;border-radius:10px;border:1px solid #e8e8f5;font-size:13px;color:#555">${extra}</div>` : ''}
        </td>
      </tr>
      <tr>
        <td style="background:#f8f8fb;padding:16px 32px;border-top:1px solid #eeeeef">
          <p style="margin:0;font-size:11px;color:#999">Sent automatically · ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body></html>`
}

export async function sendEmail(
  subject: string,
  title: string,
  rows: { label: string; value: string }[],
  extra?: string,
  to: string = TO,
): Promise<boolean> {
  const url = process.env.GOOGLE_APPS_SCRIPT_EMAIL_URL
  if (!url) return false

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to,
        subject: `[SPL] ${subject}`,
        html:    template(title, rows, extra),
      }),
    })
    return res.ok
  } catch { return false }
}

/** The invitation a new team member receives. They sign in with the Google account the invite
 *  went to — there is no password to hand over. Resolves false when mail is not configured or
 *  the send failed, so the caller can tell the admin instead of pretending it went. */
export async function sendInvite(opts: { to: string; name: string; role: string; invitedBy: string; loginUrl: string }): Promise<boolean> {
  const [to, loginUrl] = [escapeHtml(opts.to), escapeHtml(opts.loginUrl)]
  return sendEmail(
    `You've been added to Saadaa Lister`,
    `Welcome, ${escapeHtml(opts.name)}`,
    [
      { label: 'Signed-in as', value: to },
      { label: 'Role',         value: escapeHtml(opts.role) },
      { label: 'Invited by',   value: escapeHtml(opts.invitedBy) },
    ],
    `Open <a href="${loginUrl}" style="color:#6366f1;font-weight:600">${loginUrl}</a> and choose
     <strong>Sign in with Google</strong> using <strong>${to}</strong>. No password is needed — access is tied to that Google account.`,
    opts.to,
  )
}
