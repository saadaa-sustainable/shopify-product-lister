import { sendEmail } from '@/lib/email'

/**
 * Announces a colour-launch run. Posts to SLACK_WEBHOOK_URL when one is configured and
 * always falls back to the same email path the rest of the app uses, so the run is visible
 * even before a webhook exists. Best-effort: never throws into the request.
 */
export async function notifyLaunch(opts: {
  user: string
  colors: string[]
  created: number
  failed: number
  family: string | null
  products: { title: string; image?: string | null }[]
  errors: string[]
}): Promise<void> {
  const title = `New colour launch — ${opts.colors.join(', ')}${opts.family ? ` (${opts.family})` : ''}`
  const line = `${opts.created} draft(s) created${opts.failed ? `, ${opts.failed} failed` : ''} by ${opts.user}`

  const hook = process.env.SLACK_WEBHOOK_URL
  if (hook) {
    try {
      await fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `*${title}*\n${line}\n${opts.products.slice(0, 12).map(p => `• ${p.title}`).join('\n')}${opts.errors.length ? `\n_${opts.errors.length} note(s)_` : ''}`,
        }),
      })
    } catch { /* best-effort */ }
  }

  try {
    const preview = opts.products.filter(p => p.image).slice(0, 8)
      .map(p => `<img src="${p.image}" alt="" style="max-width:120px;max-height:150px;border-radius:8px;border:1px solid #eee;object-fit:cover;margin:4px" />`).join('')
    await sendEmail(title, 'New Colour Launch', [
      { label: 'Colours', value: opts.colors.join(', ') },
      { label: 'Family', value: opts.family || '—' },
      { label: 'Created', value: String(opts.created) },
      ...(opts.failed ? [{ label: 'Failed', value: String(opts.failed) }] : []),
      { label: 'By', value: opts.user },
      { label: 'Products', value: opts.products.map(p => p.title).join(', ').slice(0, 900) || '—' },
      ...(opts.errors.length ? [{ label: 'Notes', value: opts.errors.slice(0, 5).join(' · ').slice(0, 900) }] : []),
    ], preview ? `<div style="margin-top:14px;text-align:center">${preview}</div>` : undefined)
  } catch { /* best-effort */ }
}

/** Announces a finished spreadsheet upload. Same best-effort path as a colour launch. */
export async function notifyUpload(opts: {
  user: string
  filename: string | null
  created: number
  partial: number
  failed: number
  products: { title: string; status: string }[]
  families: string[]
}): Promise<void> {
  const title = `Product upload — ${opts.created} created${opts.failed ? `, ${opts.failed} failed` : ''}`
  const line = `${opts.filename ?? 'spreadsheet'} uploaded by ${opts.user}`
  const bad = opts.products.filter(p => p.status !== 'success')

  const hook = process.env.SLACK_WEBHOOK_URL
  if (hook) {
    try {
      await fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `*${title}*\n${line}${opts.families.length ? `\nFamilies: ${opts.families.join(', ')}` : ''}${bad.length ? `\nNeeds attention:\n${bad.slice(0, 10).map(p => `• ${p.title} (${p.status})`).join('\n')}` : ''}`,
        }),
      })
    } catch { /* best-effort */ }
  }

  try {
    await sendEmail(title, 'Product Upload', [
      { label: 'File', value: opts.filename ?? '—' },
      { label: 'Created', value: String(opts.created) },
      ...(opts.partial ? [{ label: 'Partial', value: String(opts.partial) }] : []),
      ...(opts.failed ? [{ label: 'Failed', value: String(opts.failed) }] : []),
      { label: 'By', value: opts.user },
      ...(opts.families.length ? [{ label: 'Colour families', value: opts.families.join(', ') }] : []),
      ...(bad.length ? [{ label: 'Needs attention', value: bad.map(p => `${p.title} (${p.status})`).join(', ').slice(0, 900) }] : []),
    ])
  } catch { /* best-effort */ }
}
