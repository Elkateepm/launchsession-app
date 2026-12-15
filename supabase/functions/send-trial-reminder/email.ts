// The words and layout of the trial reminder emails, kept apart from the
// sending so they can be previewed without Supabase or Resend.
//
// Prices are never written here. They come from plan_entitlements -- the same
// rows Settings → Billing shows and Stripe charges -- because the first version
// of this email said "Plans start at £29 a month" for weeks after the plans
// became £49.99, £59.99 and £69.99. A price typed into an email goes stale the
// day pricing changes; a price read at send time cannot.

export type Plan = { label: string; monthlyPence: number; annualPence: number | null; childLimit: number | null }

// src/lib/charityDiscount.js and api/create-checkout-session.js hold the same
// figure. Change all three together.
export const CHARITY_DISCOUNT_PERCENT = 20

export const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// £49.99, and £29 rather than £29.00.
export const pounds = (pence: number) => `£${(pence / 100).toFixed(2).replace(/\.00$/, '')}`

// "15 January 2027", in London time.
export const longDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : ''

// Closed workspaces are archived after 5 days and deleted 30 days after they
// closed (Terms 5.3 and 10.3, version 2026-12-16, in force 15 January 2027).
// deleteOn is null when LaunchSession has chosen to keep the workspace.
export function copyFor(kind: string, orgName: string, days: number, deleteOn: string | null = null) {
  const deleteLine = deleteOn
    ? `If no plan is chosen, ${orgName} and everything in it will be permanently deleted on ${longDate(deleteOn)}.`
    : ''
  if (kind === 'ended') {
    return {
      subject: 'Your LaunchSession trial has ended',
      heading: 'Your free trial has ended',
      // "Open", not "open and export": export exists for cases, HR and
      // reports only, so promising it for everything would be untrue.
      body: `${orgName} is now read-only. Every register, concern, risk assessment and record is exactly where you left it, and you can still open and read all of it. Choose a plan to start making changes again. Read-only workspaces are kept for 30 days after they close, then deleted.`,
      cta: 'Choose a plan',
    }
  }
  if (kind === 'archived') {
    return {
      subject: `${orgName} has been archived`,
      heading: 'Your workspace has been archived',
      body: `${orgName} has been read-only for more than 5 days without a plan, so we have archived it. You can still sign in and read your records. ${deleteLine ? `${deleteLine} Choose a plan before then and everything carries on as it was.` : 'Choose a plan and everything carries on as it was.'}`,
      cta: 'Choose a plan',
    }
  }
  if (kind === 'deletion_warning') {
    return {
      subject: `${orgName} will be deleted on ${longDate(deleteOn)}`,
      heading: `Your workspace will be deleted in 7 days`,
      body: `${deleteLine} Registers, young people's records, concerns, risk assessments and every login will go, and cannot be recovered. Sign in now to save anything you need, or choose a plan to keep it. If you think this is a mistake, email info@launchnexus.co.uk.`,
      cta: 'Choose a plan',
    }
  }
  const when = days === 1 ? 'tomorrow' : `in ${days} days`
  return {
    subject: `Your LaunchSession trial ends ${when}`,
    heading: `Your free trial ends ${when}`,
    body: `${orgName} has full access until then. If you choose a plan before it runs out, nothing changes — you keep working and your remaining trial days are not charged for. If the trial does run out, your workspace goes read-only for 30 days, then it is deleted.`,
    cta: 'Choose a plan',
  }
}

// Same promise as send-charity-verified-email: the coupon lasts as long as
// the subscription does.
const charityLine = `Registered charity? Add your charity number in Billing and every plan is ${CHARITY_DISCOUNT_PERCENT}% off, for as long as you subscribe.`

// The same look as every other email LaunchSession sends about an account
// (send-password-reset-email, send-invite-email): the dark page, the violet
// "L" mark, a gradient card and the "Empowering youth. Every session." footer.
// Change them together.
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const PAGE = '#070B16'
const ACCENT = '#3B82F6'
const ACCENT_LIGHT = '#6BA4FF'
const ACCENT_DARK = '#0A2D79'

function logoMark(size: 'lg' | 'sm') {
  const box = size === 'lg' ? 40 : 28
  const font = size === 'lg' ? 20 : 15
  const radius = size === 'lg' ? 12 : 9
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;"><tr>
<td width="${box}" height="${box}" align="center" valign="middle" bgcolor="#8B5CF6" style="background:linear-gradient(135deg,#8B5CF6,#A855F7);border-radius:${radius}px;font-family:${FONT};font-size:${Math.round(box * 0.55)}px;font-weight:800;color:#ffffff;line-height:${box}px;">L</td>
<td style="padding-left:10px;font-family:${FONT};font-size:${font}px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">LaunchSession</td>
</tr></table>`
}

export function renderEmail(opts: { kind: string; orgName: string; days: number; link: string; plans: Plan[]; deleteOn?: string | null }) {
  const { kind, orgName, days, link, plans, deleteOn = null } = opts
  const { subject, heading, body, cta } = copyFor(kind, orgName, days, deleteOn)
  const warning = kind === 'deletion_warning'

  // "Unlimited young people" is said only while it is true of every plan on sale.
  const noCap = plans.length > 0 && plans.every(p => p.childLimit == null)
  const rule = 'border-top:1px solid rgba(255,255,255,0.09);'
  const planRows = plans.map((p, i) => `<tr>
<td style="padding:14px 14px 14px 0;${i ? rule : ''}font-family:${FONT};font-size:14px;font-weight:600;color:#ffffff;">${esc(p.label)}</td>
<td align="right" style="padding:14px 0;${i ? rule : ''}white-space:nowrap;font-family:${FONT};">
<div style="font-size:15px;font-weight:700;color:#ffffff;">${pounds(p.monthlyPence)}<span style="font-size:12px;font-weight:500;color:rgba(255,255,255,0.5);"> a month</span></div>
${p.annualPence ? `<div style="font-size:12px;color:rgba(255,255,255,0.45);margin-top:2px;">or ${pounds(p.annualPence)} a month, paid yearly</div>` : ''}
</td></tr>`).join('\n')

  // No plans means the price lookup failed. The email still goes, without a
  // price list, rather than with a guessed one.
  const plansBlock = plans.length ? `<tr><td class="px-mobile" style="padding:28px 12px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.09);border-radius:20px;">
<tr><td style="padding:8px 26px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${planRows}
</table>
${noCap ? `<p style="margin:4px 0 10px;font-family:${FONT};font-size:12.5px;line-height:20px;color:rgba(255,255,255,0.5);">Every plan includes unlimited young people.</p>` : ''}
</td></tr>
</table>
</td></tr>` : ''

  const charity = `<tr><td class="px-mobile" style="padding:16px 12px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.09);border-radius:20px;">
<tr><td style="padding:18px 26px;font-family:${FONT};font-size:13px;line-height:21px;color:rgba(255,255,255,0.6);"><strong style="color:#ffffff;font-weight:600;">${esc(charityLine.split('?')[0])}?</strong>${esc(charityLine.slice(charityLine.indexOf('?') + 1))}</td></tr>
</table>
</td></tr>`

  const safeLink = esc(link)
  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="dark light">
<meta name="supported-color-schemes" content="dark light">
<title>${esc(subject)}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>table {border-collapse: collapse;} td, th, div, p, a, h1 {font-family: Arial, Helvetica, sans-serif;}</style>
<![endif]-->
<style>
  html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: ${PAGE}; }
  * { -ms-text-size-adjust: 100%; -webkit-text-size-adjust: 100%; }
  table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
  a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; }
  p { margin: 0; }
  @media only screen and (max-width: 600px) {
    .email-container { width: 100% !important; }
    .px-mobile { padding-left: 20px !important; padding-right: 20px !important; }
    .h1-mobile { font-size: 24px !important; line-height: 32px !important; }
  }
  @media (prefers-color-scheme: dark) { .bg-body { background-color: ${PAGE} !important; } }
  [data-ogsc] .bg-body { background-color: ${PAGE} !important; }
  [data-ogsc] .force-white { color: #ffffff !important; }
</style>
</head>
<body class="bg-body" style="margin:0;padding:0;background-color:${PAGE};width:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${PAGE};">${esc(body.slice(0, 140))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg-body" style="background-color:${PAGE};">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="email-container" style="width:600px;max-width:600px;">

<tr><td align="center" class="px-mobile" style="padding:8px 24px 20px;">${logoMark('lg')}</td></tr>

<tr><td class="px-mobile" style="padding:0 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${ACCENT}" style="background-color:${ACCENT};background-image:linear-gradient(150deg, ${ACCENT_DARK} 0%, ${ACCENT_DARK} 32%, ${ACCENT} 68%, ${ACCENT_LIGHT} 100%);border-radius:24px;overflow:hidden;">
<tr><td align="center" style="padding:44px 32px 40px;">
<div style="width:64px;height:64px;margin:0 auto 20px;border-radius:50%;background:rgba(255,255,255,0.12);font-size:28px;line-height:64px;text-align:center;">${warning ? '⚠️' : '🗂️'}</div>
<h1 class="h1-mobile force-white" style="margin:0 0 12px;font-family:${FONT};font-size:26px;line-height:34px;font-weight:700;color:#ffffff;letter-spacing:-0.5px;">${esc(heading)}</h1>
<p style="margin:0 auto;max-width:440px;font-family:${FONT};font-size:15px;line-height:24px;color:rgba(255,255,255,0.8);">${esc(body)}</p>
</td></tr>
</table>
</td></tr>

<tr><td align="center" class="px-mobile" style="padding:32px 24px 8px;">
<!--[if mso]>
<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeLink}" style="height:54px;v-text-anchor:middle;width:280px;" arcsize="26%" strokecolor="${ACCENT}" fillcolor="${ACCENT}">
<w:anchorlock/>
<center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${esc(cta)}</center>
</v:roundrect>
<![endif]-->
<!--[if !mso]><!-->
<a href="${safeLink}" target="_blank" style="background:${ACCENT};background-image:linear-gradient(135deg, ${ACCENT}, ${ACCENT_LIGHT});border-radius:14px;color:#ffffff;display:inline-block;font-family:${FONT};font-size:16px;font-weight:700;line-height:54px;text-align:center;text-decoration:none;width:280px;-webkit-text-size-adjust:none;box-shadow:0 0 20px ${ACCENT}59;">${esc(cta)}</a>
<!--<![endif]-->
</td></tr>

${plansBlock}
${charity}

<tr><td align="center" class="px-mobile" style="padding:40px 24px 12px;">
<div style="margin:0 auto 14px;">${logoMark('sm')}</div>
<p style="margin:0 0 18px;font-family:${FONT};font-size:12px;color:rgba(255,255,255,0.4);">Empowering youth. Every session.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 18px;"><tr>
<td style="padding:0 10px;font-family:${FONT};font-size:12px;"><a href="https://www.launchsession.co.uk" style="color:rgba(255,255,255,0.5);text-decoration:none;">Website</a></td>
<td style="color:rgba(255,255,255,0.2);font-size:12px;">·</td>
<td style="padding:0 10px;font-family:${FONT};font-size:12px;"><a href="https://www.launchsession.co.uk/privacy" style="color:rgba(255,255,255,0.5);text-decoration:none;">Privacy policy</a></td>
<td style="color:rgba(255,255,255,0.2);font-size:12px;">·</td>
<td style="padding:0 10px;font-family:${FONT};font-size:12px;"><a href="https://www.launchsession.co.uk/terms" style="color:rgba(255,255,255,0.5);text-decoration:none;">Terms</a></td>
</tr></table>
<p style="margin:0 0 6px;font-family:${FONT};font-size:11px;color:rgba(255,255,255,0.35);">You are receiving this because you administer ${esc(orgName)} on LaunchSession.</p>
<p style="margin:0;font-family:${FONT};font-size:11px;color:rgba(255,255,255,0.3);">© ${new Date().getFullYear()} LaunchSession. All rights reserved.</p>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`

  const planText = plans.map(p => `- ${p.label}: ${pounds(p.monthlyPence)} a month${p.annualPence ? ` (or ${pounds(p.annualPence)} a month, paid yearly)` : ''}`).join('\n')
  const text = [
    heading, body, `${cta}: ${link}`,
    plans.length ? `Plans\n${planText}${noCap ? '\nEvery plan includes unlimited young people.' : ''}` : '',
    charityLine,
    '---\nLaunchSession · Empowering youth. Every session.',
  ].filter(Boolean).join('\n\n')

  return { subject, html, text }
}
