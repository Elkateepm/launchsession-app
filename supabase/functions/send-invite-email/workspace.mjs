// Existing members only. This email never needs a password token or a redirect.
const APP = 'https://app.launchsession.co.uk'
const FONT = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
const TABLE = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ')
const esc = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

function nextStep(role) {
  switch (role) {
    case 'volunteer': return 'Sign in with your usual LaunchSession details to check upcoming sessions and update your availability.'
    case 'staff': return 'Sign in with your usual LaunchSession details to see your schedule and plan your next session.'
    case 'admin': return 'Sign in with your usual LaunchSession details to manage your team and workspace settings.'
    default: return 'Sign in with your usual LaunchSession details to open your new workspace.'
  }
}

function detail(label, value) {
  return `<p style="margin:0 0 5px;font-size:12px;line-height:17px;color:#596885">${label}</p>
    <p style="margin:0;font-size:15px;line-height:21px;font-weight:700;color:#111933;word-break:break-all;overflow-wrap:anywhere">${esc(value)}</p>`
}

export function renderWorkspaceEmail({ full_name, org_name, org_slug, email, role }) {
  const first = clean(full_name).split(' ')[0]
  const greeting = first ? `Welcome, ${first}!` : 'Welcome to the team!'
  const org = clean(org_name) || 'Your organisation'
  const slug = clean(org_slug)
  const url = slug ? `${APP}/?org=${encodeURIComponent(slug)}` : `${APP}/org-search`
  const address = clean(email)
  const key = clean(role).toLowerCase()
  const label = key ? key[0].toUpperCase() + key.slice(1) : 'Member'
  const subject = `You've been added to ${org} on LaunchSession`
  const guidance = nextStep(key)
  const text = `${greeting}

${org} added you to their team.
${guidance}

Account · ${address}
Role · ${label}

Open workspace
${url}

If you weren’t expecting this email, contact support@launchsession.co.uk.

LaunchSession · Empowering youth. Every session.`

  // Keep all essential content in live text. Gradients and Orbit are optional.
  const html = `<!doctype html>
<html lang="en-GB" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,address=no,email=no,date=no">
<title>${esc(subject)}</title>
<style>
  body, table, td { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-spacing:0; mso-table-lspace:0pt; mso-table-rspace:0pt; }
  a[x-apple-data-detectors] { color:inherit !important; text-decoration:none !important; }
  @media only screen and (max-width:520px) {
    .page { padding:16px 10px !important; }
    .hero { padding:24px 21px 27px !important; }
    .content { padding:24px 21px 28px !important; }
    .name { font-size:29px !important; line-height:35px !important; }
    .orbit { width:86px !important; height:auto !important; }
    .art { width:86px !important; padding-left:8px !important; }
    .intro { font-size:15px !important; line-height:22px !important; }
    .account, .role { display:block !important; width:auto !important; }
    .account { padding:15px 16px 11px !important; }
    .role { border-left:0 !important; border-top:1px solid #e0e6f2 !important; padding:11px 16px 15px !important; }
    .fine { font-size:13px !important; }
  }
  @media only screen and (max-width:359px) {
    .art { display:none !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#eff3fa;font-family:${FONT};color:#111933">
<div style="display:none;font-size:1px;color:#eff3fa;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">Your workspace is ready. Sign in with your existing LaunchSession account.</div>
<table ${TABLE} bgcolor="#eff3fa">
<tr><td class="page" align="center" style="padding:36px 14px 28px">
<!--[if mso]><table role="presentation" width="580" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table ${TABLE} style="max-width:580px;table-layout:fixed">
  <tr><td style="background-color:#ffffff;border-radius:24px;box-shadow:0 12px 42px #10235810">
    <table ${TABLE} style="table-layout:fixed">
      <tr><td class="hero" bgcolor="#0b102c" style="padding:30px 36px 34px;border-radius:24px 24px 0 0;background-color:#0b102c;background-image:radial-gradient(ellipse at 90% 90%,#4b42b4 0%,#1b2763 33%,#10173a 53%,#06091a 89%)">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr><td valign="middle"><img src="${APP}/logo.png" alt="" width="36" height="35" style="display:block;border:0"></td>
          <td valign="middle" style="padding-left:9px;font:800 21px/28px ${FONT};letter-spacing:-.8px;color:#ffffff">Launch<span style="color:#60a5fa">Session</span></td></tr>
        </table>
        <table ${TABLE} style="table-layout:fixed">
          <tr><td valign="middle" style="padding-top:29px;font-family:${FONT};overflow-wrap:anywhere;word-wrap:break-word">
            <p style="margin:0 0 9px;font-size:11px;line-height:16px;letter-spacing:1.8px;font-weight:800;color:#65e6c8">NEW WORKSPACE</p>
            <h1 class="name" style="margin:0 0 10px;font-size:38px;line-height:44px;letter-spacing:-1.3px;font-weight:800;color:#ffffff">${esc(greeting)}</h1>
            <p class="intro" style="margin:0;font-size:17px;line-height:25px;color:#e2e9ff"><strong style="color:#ffffff">${esc(org)}</strong> added you to their team.</p>
          </td>
          <!--[if !mso]><!-->
          <td class="art" width="27%" align="right" valign="middle" style="width:27%;padding:10px 0 0 12px">
            <img class="orbit" src="${APP}/orbit/onboarding.webp" alt="" width="138" style="display:block;width:100%;max-width:138px;height:auto;border:0">
          </td>
          <!--<![endif]-->
          </tr>
        </table>
      </td></tr>
      <tr><td class="content" bgcolor="#ffffff" style="padding:30px 36px 34px;border-radius:0 0 24px 24px;font-family:${FONT}">
        <p style="margin:0 0 20px;font-size:16px;line-height:25px;color:#344263">${guidance}</p>
        <table ${TABLE} bgcolor="#f5f7fd" style="table-layout:fixed;border:1px solid #e0e6f2;border-radius:14px">
          <tr>
            <td class="account" valign="top" style="padding:16px 12px 16px 16px;font-family:${FONT}">${detail('Sign-in email', address)}</td>
            <td class="role" width="30%" valign="top" style="padding:16px 12px 16px 16px;border-left:1px solid #e0e6f2;font-family:${FONT}">${detail('Your role', label)}</td>
          </tr>
        </table>
        <table ${TABLE}>
          <tr><td align="center" style="padding-top:22px">
            <!--[if mso]>
            <v:roundrect href="${esc(url)}" style="height:54px;v-text-anchor:middle;width:506px" arcsize="22%" stroked="f" fillcolor="#304ec8">
              <w:anchorlock/><center style="font-family:Arial,sans-serif;color:#ffffff;font-size:16px;font-weight:bold">Open workspace &#8594;</center>
            </v:roundrect>
            <![endif]-->
            <!--[if !mso]><!-->
            <a href="${esc(url)}" style="display:block;background-color:#304ec8;background-image:linear-gradient(115deg,#1e5cd1,#5145cd);border-radius:12px;padding:16px 12px;color:#ffffff;font:700 16px/22px ${FONT};text-decoration:none;text-align:center">Open workspace &nbsp;&#8594;</a>
            <!--<![endif]-->
          </td></tr>
        </table>
      </td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:23px 10px 0;font:14px/22px ${FONT};color:#506181">
    <p class="fine" style="margin:0 0 12px">Weren’t expecting this email? <a href="mailto:support@launchsession.co.uk" style="color:#284bbb;font-weight:600;text-decoration:underline">Contact support</a></p>
    <p style="margin:0;font-size:12px">© ${new Date().getFullYear()} LaunchSession &nbsp; · &nbsp; <a href="https://www.launchsession.co.uk/privacy" style="color:#506181;text-decoration:underline">Privacy</a> &nbsp; · &nbsp; <a href="https://www.launchsession.co.uk/terms" style="color:#506181;text-decoration:underline">Terms</a></p>
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`
  return { subject, html, text }
}
