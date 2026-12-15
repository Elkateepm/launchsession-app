// Details checks: "Request updated details" and the yearly information check.
// Pure rules shared by the record, the bulk sheet, the public form and
// api/send-form-email.js, so they all agree. No imports: the API route loads
// this file directly.
//
// The family's answers never change a record by themselves. "Nothing has
// changed" counts as checked straight away; any change waits for staff to
// accept or dismiss it (public.apply_details_check). See the migration
// 20261211090000_details_check.sql for why.

export const LINK_DAYS = 30
export const YEAR_MS = 365 * 86400000
export const BULK_MAX = 50

/** The public form's address. The token is opaque: nothing about the person. */
export function detailsCheckUrl(token, origin = 'https://app.launchsession.co.uk') {
  return `${origin}/update-details/${encodeURIComponent(token)}`
}

/** The token from /update-details/<token>, or ''. */
export function tokenFromPath(pathname) {
  const part = String(pathname || '').split('/update-details/')[1] || ''
  const token = decodeURIComponent(part.split(/[/?#]/)[0] || '')
  return /^[A-Za-z0-9_-]{32,128}$/.test(token) ? token : ''
}

export const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim())

/** Whether this record has somewhere to send a check. */
export function canEmailCheck(child) {
  return !!child && isEmail(child.parent_email)
}

/** 18 or over on `today` (YYYY-MM-DD, London), from the date of birth. */
export function isAdult(child, today) {
  if (child?.self_registered) return true
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(child?.date_of_birth || ''))
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return false
  const [ty, tm, td] = today.split('-').map(Number)
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return ty - y - (tm < mo || (tm === mo && td < d) ? 1 : 0) >= 18
}

// What a request's status means on a record.
const DONE = ['confirmed', 'applied']
const OPEN = ['sending', 'sent']

/**
 * Where one person's checks stand, from their details_check_requests rows
 * (any order). lastChecked: when the family last confirmed their details, or
 * staff accepted the changes they sent. open: a link that is out and still
 * works. waiting: changes sent back that staff have not reviewed.
 */
export function checkState(requests, now = Date.now()) {
  const rows = [...(requests || [])].sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))
  let lastChecked = null
  for (const r of rows) {
    if (!DONE.includes(r.status)) continue
    const at = r.status === 'applied' ? (r.reviewed_at || r.submitted_at) : r.submitted_at
    if (at && (!lastChecked || Date.parse(at) > Date.parse(lastChecked))) lastChecked = at
  }
  const open = rows.find(r => OPEN.includes(r.status) && (!r.expires_at || Date.parse(r.expires_at) > now)) || null
  const waiting = rows.find(r => r.status === 'submitted') || null
  const lastSent = rows.find(r => r.sent_at)?.sent_at || null
  return { lastChecked, open, waiting, lastSent }
}

/** True when a record has not been checked in the last year. */
export function isCheckDue(state, createdAt, now = Date.now()) {
  const since = state?.lastChecked || createdAt
  if (!since) return true
  return now - Date.parse(since) >= YEAR_MS
}

const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' })
export const dayWords = iso => (iso ? DAY.format(new Date(iso)) : '')

/** One line for the record: "Checked 3 Mar 2026", "Never checked", … */
export function checkLine(state, now = Date.now()) {
  if (state?.waiting) return { tone: 'warn', text: 'Changes sent back: waiting for review' }
  if (state?.open) return { tone: 'info', text: `Link sent ${dayWords(state.open.sent_at || state.open.created_at)}: not answered yet` }
  if (!state?.lastChecked) return { tone: 'muted', text: 'Never checked by the family' }
  const old = now - Date.parse(state.lastChecked) >= YEAR_MS
  return { tone: old ? 'warn' : 'ok', text: `${old ? 'Last checked' : 'Checked'} ${dayWords(state.lastChecked)}${old ? ': due again' : ''}` }
}

// ── Fields, in the order the form and the review show them ──────────────────
// kind: text | long | date | bool | answer | email | postcode | consent.
// mask: which permission hides it on the children view (lib/sensitiveFields).
export const CHECK_SECTIONS = [
  ['about', 'About'],
  ['contact', 'Contact details'],
  ['background', 'Background'],
  ['medical', 'Medical and support'],
  ['consents', 'Permissions'],
]

export const CHECK_FIELDS = [
  { key: 'first_name', label: 'First name', section: 'about', kind: 'text' },
  { key: 'last_name', label: 'Last name', section: 'about', kind: 'text' },
  { key: 'date_of_birth', label: 'Date of birth', section: 'about', kind: 'date' },
  { key: 'school', label: 'School or college', section: 'about', kind: 'text' },
  { key: 'year_group', label: 'School year', section: 'about', kind: 'text' },
  { key: 'parent_name', label: 'Parent or carer name', adultLabel: 'Name of the main contact', section: 'contact', kind: 'text' },
  { key: 'parent_phone', label: 'Phone', section: 'contact', kind: 'text' },
  { key: 'parent_email', label: 'Email', section: 'contact', kind: 'email' },
  { key: 'address', label: 'Address', section: 'contact', kind: 'text' },
  { key: 'postcode', label: 'Postcode', section: 'contact', kind: 'postcode' },
  { key: 'emergency_contact_name', label: 'Emergency contact name', section: 'contact', kind: 'text' },
  { key: 'emergency_contact_phone', label: 'Emergency contact phone', section: 'contact', kind: 'text' },
  { key: 'gender', label: 'Gender', section: 'background', kind: 'text' },
  { key: 'pronouns', label: 'Pronouns', section: 'background', kind: 'text' },
  { key: 'ethnicity', label: 'Ethnicity', section: 'background', kind: 'text' },
  { key: 'first_language', label: 'First language', section: 'background', kind: 'text' },
  { key: 'religion', label: 'Religion', section: 'background', kind: 'text' },
  { key: 'disability', label: 'Disability or long-term condition', section: 'background', kind: 'answer' },
  { key: 'free_school_meals', label: 'Gets free school meals', section: 'background', kind: 'answer' },
  { key: 'young_carer', label: 'Young carer', section: 'background', kind: 'answer' },
  { key: 'looked_after', label: 'In care / looked-after', section: 'background', kind: 'answer' },
  { key: 'allergies', label: 'Allergies', section: 'medical', kind: 'long' },
  { key: 'medical_notes', label: 'Medical conditions or notes', section: 'medical', kind: 'long' },
  { key: 'has_asthma', label: 'Asthma', section: 'medical', kind: 'bool' },
  { key: 'has_diabetes', label: 'Diabetes', section: 'medical', kind: 'bool' },
  { key: 'has_epipen', label: 'Carries an EpiPen', section: 'medical', kind: 'bool' },
  { key: 'takes_medication', label: 'Takes medication', section: 'medical', kind: 'bool' },
  { key: 'medication_details', label: 'Medication details', section: 'medical', kind: 'long' },
  { key: 'sen', label: 'Special educational needs (SEND)', section: 'medical', kind: 'long' },
  { key: 'has_behaviour_plan', label: 'Has a support plan', section: 'medical', kind: 'bool' },
  { key: 'behaviour_plan_notes', label: 'Support plan notes', section: 'medical', kind: 'long' },
  { key: 'travel_consent', label: 'Can travel home on their own', section: 'consents', kind: 'bool', childOnly: true },
  { key: 'consent:photo_internal', label: 'Photos — internal use (displays, reports)', section: 'consents', kind: 'consent' },
  { key: 'consent:photo_public', label: 'Photos — public use (website, social media)', section: 'consents', kind: 'consent' },
  { key: 'consent:trip', label: 'Trips off site', section: 'consents', kind: 'consent' },
  { key: 'consent:medical', label: 'Emergency first aid', section: 'consents', kind: 'consent' },
  { key: 'consent:data_sharing', label: 'Sharing with partners', section: 'consents', kind: 'consent' },
]

const ANSWER_WORDS = { yes: 'Yes', no: 'No', not_sure: 'Not sure' }

export function fieldFor(key) {
  return CHECK_FIELDS.find(f => f.key === key) || { key, label: key.replace(/_/g, ' '), kind: 'text' }
}

/** A stored value as words, for the review: "Yes", "12 Mar 2014", "(blank)". */
export function valueWords(key, value) {
  const f = fieldFor(key)
  if (f.kind === 'bool' || f.kind === 'consent') return value === true ? 'Yes' : 'No'
  if (value === null || value === undefined || value === '') return '(blank)'
  if (f.kind === 'answer') return ANSWER_WORDS[value] || String(value)
  if (f.kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00Z`))
  }
  return String(value)
}

/** The changes a family sent, in form order, ready to show: [{ key, label, from, to }]. */
export function changeRows(changes) {
  const keys = Object.keys(changes || {})
  const order = k => { const i = CHECK_FIELDS.findIndex(f => f.key === k); return i < 0 ? 999 : i }
  return keys.sort((a, b) => order(a) - order(b)).map(key => ({
    key, label: fieldFor(key).label, section: fieldFor(key).section,
    from: valueWords(key, changes[key]?.from), to: valueWords(key, changes[key]?.to),
  }))
}

// ── The email ───────────────────────────────────────────────────────────────
export function esc(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}
const isHex = v => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v)
const firstWord = v => String(v || '').trim().split(/\s+/)[0] || ''

/**
 * Subject and inner HTML for one check email. The send-volunteer-broadcast
 * edge function wraps it in the organisation's header and footer. `adult`:
 * the email speaks to the person themselves rather than to a parent.
 */
export function detailsCheckEmail({ child, orgName, primaryColor, senderName, url, adult = false, yearly = false }) {
  const org = String(orgName || '').trim() || 'us'
  const name = firstWord(child?.first_name) || (adult ? 'you' : 'your young person')
  const greetingName = firstWord(child?.parent_name)
  const accent = isHex(primaryColor) ? primaryColor : '#1B9AAA'
  const whose = adult ? 'your' : `${name}'s`
  const subject = yearly
    ? `Your yearly details check for ${org}`
    : `Please check ${adult ? 'your' : `${name}'s`} details for ${org}`
  const lead = yearly
    ? `Once a year we ask everyone to check the details we hold, so that we can keep ${adult ? 'you' : name} safe and get in touch quickly if we need to.`
    : `${String(senderName || '').trim() ? `${String(senderName).trim()} at ${org}` : org} has asked you to check the details we hold for ${adult ? 'you' : name}.`
  const html = [
    `<div style="text-align:center;margin:0 0 22px;">`,
    `<div style="font-size:42px;line-height:1;margin:0 0 12px;">📋</div>`,
    `<h1 style="margin:0;font-size:23px;font-weight:900;color:#0F172A;letter-spacing:-0.3px;">Are ${adult ? 'your' : `${esc(name)}'s`} details still right?</h1>`,
    `<div style="width:56px;height:4px;border-radius:4px;background:${accent};margin:14px auto 0;"></div>`,
    `</div>`,
    `<p style="margin:0 0 14px;">${esc(greetingName ? `Hi ${greetingName},` : 'Hello,')}</p>`,
    `<p style="margin:0 0 14px;">${esc(lead)}</p>`,
    `<p style="margin:0 0 18px;">The form already has ${esc(whose)} details filled in. Change anything that is out of date, such as a phone number, an address, an emergency contact or medical needs, then press Send. If nothing has changed, just press <strong>Everything is correct</strong>. It takes about two minutes.</p>`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 20px;"><tr><td style="background:${accent};border-radius:12px;text-align:center;">`,
    `<a href="${esc(url)}" style="display:inline-block;padding:15px 34px;font-size:15.5px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:12px;">Check the details</a>`,
    `</td></tr></table>`,
    `<p style="margin:0 0 14px;font-size:13px;color:#64748B;">Any changes go to ${esc(org)} to look over before they are saved. The link works for ${LINK_DAYS} days and can be used once. Please don't forward this email: the link opens ${esc(whose)} details.</p>`,
    `<p style="margin:0 0 6px;font-size:12px;color:#94A3B8;">Or copy this link into your browser:</p>`,
    `<p style="margin:0 0 14px;font-size:11.5px;word-break:break-all;"><a href="${esc(url)}" style="color:${accent};">${esc(url)}</a></p>`,
    `<p style="margin:0;">Thank you,<br /><strong>Everyone at ${esc(org)}</strong></p>`,
  ].join('')
  return { subject, html }
}
