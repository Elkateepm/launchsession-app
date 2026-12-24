import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { databaseKey } from '../_shared/serverCaller.mjs'

// Sends the double opt-in link for a volunteer application.
//
// Deliberately takes ONLY an application id. The recipient address and the
// token are read here with the service key, never accepted from the caller --
// otherwise this endpoint would post a valid token to any address supplied,
// which is the exact problem verification exists to solve.
//
// Resends are throttled to one per five minutes per application by
// mark_volunteer_verification_sent, so this cannot be used to bomb an inbox.

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SERVICE_KEY = databaseKey()
const FALLBACK_LOGO = 'https://ssahcqeqrxawmwtjpwvh.supabase.co/storage/v1/object/public/org-logos/email-assets/launchsession-fallback-badge.png'

function esc(str: unknown) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function isHex(v: unknown) { return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) }
function hexToRgb(hex: string) { const h = hex.replace('#', ''); return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) } }
function rgba(hex: string, alpha: number) { const { r, g, b } = hexToRgb(hex); return `rgba(${r},${g},${b},${alpha})` }
function isLight(hex: string) { const { r, g, b } = hexToRgb(hex); return (r * 299 + g * 587 + b * 114) / 1000 > 170 }
function fromHeader(displayName: string) {
  const safeName = String(displayName ?? '').replace(/["\r\n]/g, '').trim() || 'LaunchSession'
  return `${safeName} via LaunchSession <hello@launchsession.co.uk>`
}

serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    if (!SUPABASE_URL || !SERVICE_KEY || !RESEND_API_KEY) {
      console.error('send-volunteer-verification: missing environment')
      return new Response(JSON.stringify({ error: 'Server misconfiguration' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const { application_id } = await req.json()
    if (!application_id || typeof application_id !== 'string') {
      return new Response(JSON.stringify({ error: 'Missing application_id' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY)

    const { data: rows, error: payloadErr } = await admin
      .rpc('get_volunteer_verification_payload', { p_application_id: application_id })

    if (payloadErr) {
      console.error('send-volunteer-verification: payload lookup failed', payloadErr.message)
      return new Response(JSON.stringify({ error: 'Could not process that request' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const app = Array.isArray(rows) ? rows[0] : rows

    // No row means already verified, no token, or no such application. Answer
    // the same either way so this cannot be used to probe which ids exist.
    if (!app || !app.email || !app.verification_token) {
      return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const { data: maySend } = await admin
      .rpc('mark_volunteer_verification_sent', { p_application_id: application_id })
    if (maySend === false) {
      return new Response(JSON.stringify({ success: true, throttled: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const primary = isHex(app.org_primary_color) ? app.org_primary_color : '#1B9AAA'
    const secondary = isHex(app.org_secondary_color) && app.org_secondary_color.toLowerCase() !== primary.toLowerCase() ? app.org_secondary_color : '#123B30'
    const headerTextColor = isLight(primary) && isLight(secondary) ? '#0F172A' : '#ffffff'
    const headerSubTextColor = headerTextColor === '#ffffff' ? 'rgba(255,255,255,0.75)' : 'rgba(15,23,42,0.65)'
    const ctaTextColor = headerTextColor
    const orgName = app.org_name || 'the organisation'
    const greetingName = app.first_name ? esc(app.first_name) : 'there'
    const subject = `Confirm your volunteer application to ${orgName}`

    const verifyUrl = `https://launchsession.co.uk/verify-volunteer?token=${encodeURIComponent(app.verification_token)}`

    const hasOrgLogo = !!app.org_logo_url
    const logoBlock = hasOrgLogo
      ? `<img src="${esc(app.org_logo_url)}" alt="${esc(orgName)}" style="max-height:64px;max-width:220px;object-fit:contain;display:block;margin:0 auto 14px;" />`
      : `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 12px;"><tr><td width="56" height="56" align="center" valign="middle" style="background:#ffffff;border-radius:16px;box-shadow:0 6px 18px rgba(0,0,0,0.18);"><img src="${FALLBACK_LOGO}" width="56" height="56" alt="LaunchSession" style="display:block;width:56px;height:56px;object-fit:contain;border-radius:16px;" /></td></tr></table>`

    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#EEF2F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F7;padding:40px 0;">
  <tr><td align="center">
    <table role="presentation" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 12px 32px rgba(15,23,42,0.12);">
      <tr><td style="background:${primary};background-image:linear-gradient(135deg, ${primary} 0%, ${secondary} 100%);padding:38px 32px 32px;text-align:center;">
        ${logoBlock}
        <div style="font-size:22px;font-weight:900;color:${headerTextColor};letter-spacing:-0.4px;">${esc(orgName)}</div>
        <div style="margin-top:10px;display:inline-block;padding:5px 14px;border-radius:99px;background:${headerTextColor === '#ffffff' ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.08)'};font-size:10.5px;font-weight:800;letter-spacing:0.8px;text-transform:uppercase;color:${headerSubTextColor};">${hasOrgLogo ? 'Powered by LaunchSession' : 'Sent via LaunchSession'}</div>
      </td></tr>
      <tr><td style="padding:40px 32px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 18px;">
          <tr><td width="56" height="56" align="center" valign="middle" style="background:${primary};background-image:linear-gradient(135deg, ${primary}, ${secondary});border-radius:16px;font-size:26px;box-shadow:0 8px 20px ${rgba(primary, 0.35)};">✉️</td></tr>
        </table>
        <h1 style="margin:0 0 12px;font-size:25px;font-weight:900;color:#0F172A;text-align:center;letter-spacing:-0.4px;">One quick confirmation</h1>
        <p style="margin:0 0 26px;font-size:15px;color:#475569;line-height:1.7;text-align:center;">
          Hi ${greetingName} — thanks for applying to volunteer with <strong style="color:#0F172A;">${esc(orgName)}</strong>. Just confirm this is your email address and your application goes straight to their team.
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 26px;">
          <tr><td align="center">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td style="background:${primary};background-image:linear-gradient(135deg, ${primary}, ${secondary});border-radius:12px;text-align:center;box-shadow:0 10px 24px ${rgba(primary, 0.35)};">
                <a href="${verifyUrl}" style="display:inline-block;padding:16px 40px;font-size:15.5px;font-weight:800;color:${ctaTextColor};text-decoration:none;border-radius:12px;mso-padding-alt:16px 40px;">Confirm my application →</a>
              </td>
            </tr></table>
          </td></tr>
        </table>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:24px;">
          <tr><td style="background:${rgba(primary, 0.04)};border-radius:10px;padding:14px 18px;">
            <p style="margin:0 0 4px;font-size:11.5px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:0.6px;">What happens next</p>
            <p style="margin:0;font-size:13px;color:#475569;line-height:1.6;">Once confirmed, ${esc(orgName)} will review your application and be in touch if it's a good fit.</p>
          </td></tr>
        </table>
        <p style="margin:0 0 6px;font-size:12px;color:#94A3B8;text-align:center;">Or copy this link into your browser:</p>
        <p style="margin:0;font-size:11px;color:${primary};word-break:break-all;text-align:center;"><a href="${verifyUrl}" style="color:${primary};font-weight:600;">${verifyUrl}</a></p>
      </td></tr>
      <tr><td style="padding:0 32px;"><div style="border-top:1px solid #E2E8F0;"></div></td></tr>
      <tr><td style="padding:20px 32px 32px;text-align:center;">
        <p style="margin:0 0 8px;font-size:13px;font-weight:800;color:#0F172A;">Launch<span style="color:${primary};">Session</span></p>
        <p style="margin:0;font-size:12px;color:#94A3B8;line-height:1.6;">Organisation OS for charities &amp; youth organisations<br>If you didn't apply to volunteer, you can safely ignore this email — nothing will happen without this confirmation.</p>
      </td></tr>
    </table>
    <table role="presentation" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;margin-top:20px;">
      <tr><td style="text-align:center;font-size:11px;color:#94A3B8;">© ${new Date().getFullYear()} LaunchSession · <a href="https://www.launchsession.co.uk" style="color:#94A3B8;">launchsession.co.uk</a></td></tr>
    </table>
  </td></tr>
</table>
</body></html>`

    const text = `Confirm your volunteer application to ${orgName}\n\nHi ${app.first_name || 'there'} — thanks for applying to volunteer with ${orgName}. Confirm this is your email address and your application goes to their team:\n\n${verifyUrl}\n\nIf you didn't apply to volunteer, you can safely ignore this email — nothing will happen without this confirmation.\n\n---\nLaunchSession · Organisation OS for charities`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: fromHeader(orgName),
        to: [app.email],
        subject,
        headers: {
          'List-Unsubscribe': '<mailto:hello@launchsession.co.uk?subject=unsubscribe>',
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          'X-Entity-Ref-ID': crypto.randomUUID(),
        },
        text,
        html,
      }),
    })

    if (!res.ok) {
      console.error('send-volunteer-verification: Resend rejected the send', res.status)
      return new Response(JSON.stringify({ error: 'Could not send the confirmation email' }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  } catch (error) {
    console.error('send-volunteer-verification:', error instanceof Error ? error.message : error)
    return new Response(JSON.stringify({ error: 'Could not process that request' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})
