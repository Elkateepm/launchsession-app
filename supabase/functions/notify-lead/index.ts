import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { isServer } from '../_shared/serverCaller.mjs'

// A sign-up of interest from launchsession.co.uk, emailed to the LaunchSession
// team. Everything in it is typed by a visitor, so every value is escaped
// before it goes into the HTML and cut to a sane length (v3, 30 Nov 2026;
// v2 put the raw text into the email).

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const NOTIFY_TO = 'info@launchnexus.co.uk'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

// One line, no control characters, at most `max` characters.
export function clean(value: unknown, max = 200): string {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max)
}

const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[^\s@<>"']{2,}$/

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!await isServer(req)) return json({ error: 'Not allowed' }, 403)

  try {
    const body = await req.json().catch(() => ({}))
    const name = clean(body.name, 120)
    const email = clean(body.email, 254)
    const organisation = clean(body.organisation_name, 160)
    const interest = clean(body.interest, 60)
    const source = clean(body.source, 120)

    if (!EMAIL.test(email)) return json({ error: 'A valid email is required' }, 400)

    const interestLabels: Record<string, string> = {
      lifetime_deal_50: 'Founding Member offer (first 50, £49.99 lifetime)',
      community_and_giving: 'Charity Spotlight & Give Directly',
    }
    const interestLabel = interestLabels[interest] || interest || 'General interest'
    const subject = clean(`New lead: ${interestLabel}${name ? ` — ${name}` : ''}`, 180)

    const rows: [string, string][] = [
      ['Interest', interestLabel],
      ['Name', name || '—'],
      ['Email', email],
      ['Organisation', organisation || '—'],
      ['Source', source || 'launchsession.co.uk'],
      ['Submitted', new Date().toUTCString()],
    ]

    const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0;">
<tr><td align="center">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
<tr><td style="background:#0F172A;padding:24px 32px;border-top:4px solid #7C3AED;">
<div style="font-size:18px;font-weight:900;color:#ffffff;">New lead — LaunchSession</div>
</td></tr>
<tr><td style="padding:28px 32px;">
<h1 style="margin:0 0 20px;font-size:18px;font-weight:800;color:#0F172A;">${escapeHtml(interestLabel)}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">
${rows.map(([k, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #F1F5F9;font-size:12px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:0.4px;width:130px;vertical-align:top;">${escapeHtml(k)}</td><td style="padding:8px 0;border-bottom:1px solid #F1F5F9;font-size:14px;color:#0F172A;font-weight:600;">${escapeHtml(v)}</td></tr>`).join('')}
</table>
<p style="margin:24px 0 0;font-size:12px;color:#94A3B8;">Reply directly to this email to follow up — reply-to is set to the lead's address.</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`

    const text = `New lead — ${interestLabel}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'LaunchSession <hello@launchsession.co.uk>', to: [NOTIFY_TO], reply_to: email, subject, text, html }),
    })
    if (!res.ok) return json({ error: 'Could not send' }, 502)
    return json({ success: true })
  } catch (_error) {
    return json({ error: 'Something went wrong' }, 500)
  }
})
