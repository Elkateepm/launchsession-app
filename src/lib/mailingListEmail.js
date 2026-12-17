// The two emails a mailing-list sign-up can send, built on the server by
// api/send-form-email. The send-volunteer-broadcast edge function wraps them in
// the organisation's header (logo, colour) and footer.
//
//   confirm  the double opt-in link: nobody is on the list until they click it
//   already  the address is already on the list, so there is nothing to click
//
// Neither has an unsubscribe line: there is nothing yet to unsubscribe from.
import { esc, safeUrl, normHex, readableOn, inkOf } from './newsletterRender.js'

const FONT = 'Arial,Helvetica,sans-serif'

// How long the emailed link works. confirm_mailing_list() holds the same
// number (token_expires_at = now() + 7 days).
export const LINK_DAYS = 7

const firstWord = (v) => String(v || '').trim().split(/\s+/)[0] || ''

function button(url, label, bg) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr><td align="center"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${bg}" style="background:${bg};border-radius:99px;"><a href="${url}" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:800;color:${readableOn(bg)};text-decoration:none;font-family:${FONT};">${esc(label)}</a></td></tr></table></td></tr></table>`
}

export function mailingListEmail({ kind, orgName, firstName, primaryColor, confirmUrl }) {
  const org = String(orgName || '').trim() || 'us'
  const name = firstWord(firstName)
  const accent = normHex(primaryColor, '#1B9AAA')
  const greeting = `<p style="margin:0 0 14px;">${name ? `Hi ${esc(name)},` : 'Hello,'}</p>`
  const title = (text) => [
    `<div style="text-align:center;margin:0 0 22px;">`,
    `<h1 style="margin:0;font-size:24px;font-weight:900;color:#0F172A;letter-spacing:-0.3px;">${esc(text)}</h1>`,
    `<div style="width:56px;height:4px;border-radius:4px;background:${accent};margin:14px auto 0;"></div>`,
    `</div>`,
  ].join('')
  const signOff = `<p style="margin:0;">Thank you,<br /><strong>Everyone at ${esc(org)}</strong></p>`
  const small = (html) => `<p style="margin:0 0 14px;font-size:13px;color:#64748B;line-height:1.6;">${html}</p>`

  if (kind === 'already') {
    return {
      subject: `You're already on ${org}'s mailing list`,
      preheader: 'Nothing more to do: you already get our news.',
      html: [
        title("You're already on the list"),
        greeting,
        `<p style="margin:0 0 14px;">Someone, hopefully you, asked for news from ${esc(org)} to be sent to this address. You already get it, so there's nothing more to do.</p>`,
        `<p style="margin:0 0 14px;">If our emails have stopped arriving, have a look in your spam or junk folder.</p>`,
        signOff,
      ].join(''),
    }
  }

  const url = safeUrl(confirmUrl)
  if (!url) throw new Error('A confirmation email needs its link')
  return {
    subject: `Confirm you'd like news from ${org}`,
    preheader: `One tap and you're on ${org}'s mailing list.`,
    html: [
      title('Confirm your email'),
      greeting,
      `<p style="margin:0 0 20px;">Thanks for signing up to hear from ${esc(org)}. Tap the button to confirm this is your email address, and we'll send you our news and updates.</p>`,
      button(url, 'Yes, add me to the list', accent),
      small(`The link works for ${LINK_DAYS} days. If you didn't sign up, you can ignore this email and you won't be added to the list.`),
      small(`Button not working? Copy this link into your browser:<br /><a href="${url}" style="color:${inkOf(accent)};word-break:break-all;">${url}</a>`),
      signOff,
    ].join(''),
  }
}
