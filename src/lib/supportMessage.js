// A message to LaunchSession from the help centre: a question, an idea or a
// problem. Shared by the form and api/send-form-email.js, which sends it.
// No imports: the API route loads this file directly.

export const MESSAGE_MAX = 4000

export const SUPPORT_KINDS = {
  question: { subject: 'Question', label: 'Ask us a question' },
  idea: { subject: 'Idea', label: 'Suggest an idea' },
  problem: { subject: 'Problem', label: 'Report a problem' },
}

// Where messages go. launchsession.co.uk only sends email: it has no mail
// records (checked 3 Dec 2026), so nothing sent to hello@ or support@ there
// arrives. SUPPORT_INBOX on the server overrides this.
export const DEFAULT_SUPPORT_INBOX = 'info@launchnexus.co.uk'

// eslint-disable-next-line no-control-regex
const tidy = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim().slice(0, max)
const line = (v, max) => tidy(v, max * 2).replace(/\s+/g, ' ').slice(0, max)
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** The parts of a request worth keeping, or { error } to show the person. */
export function cleanSupportMessage(body = {}) {
  const kind = Object.prototype.hasOwnProperty.call(SUPPORT_KINDS, body.kind) ? body.kind : null
  const message = tidy(body.message, MESSAGE_MAX)
  if (!kind) return { error: 'Choose what your message is about.' }
  if (message.length < 3) return { error: 'Write your message first.' }
  return { kind, message, page: line(body.page, 80), article: line(body.article, 120), device: line(body.device, 300) }
}

/** Subject and inner HTML. Who sent it comes from the server, never the form. */
export function supportEmail({ kind, message, page, article, device }, { name, email, orgName, role }) {
  const first = line(message, 70)
  const rows = [
    ['From', [name, email].filter(Boolean).join(', ')], ['Organisation', orgName], ['Role', role],
    ['Was on', page], ['Was reading', article], ['Device', device],
  ].filter(([, v]) => v)
  return {
    subject: line(`${SUPPORT_KINDS[kind].subject} from ${orgName || 'LaunchSession'}: ${first}`, 150),
    html: `<p style="margin:0 0 20px;white-space:pre-wrap;">${esc(message).replace(/\n/g, '<br />')}</p>`
      + `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:13px;color:#64748B;">${rows.map(([k, v]) => `<tr><td style="padding:3px 14px 3px 0;vertical-align:top;">${k}</td><td style="padding:3px 0;color:#0F172A;">${esc(v)}</td></tr>`).join('')}</table>`,
  }
}
