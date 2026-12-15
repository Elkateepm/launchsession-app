// Birthday messages from Home's "Birthdays this week" card. Pure rules shared by
// the card (for the preview) and api/send-form-email.js (for the real send),
// so what staff see before they press Send is what the recipient receives.
// No imports: the API route loads this file directly.
//
// A message can go to the parent or carer, or — for a young person turning
// 13 or older with their own contact details on file — directly to the young
// person. Contact details are always looked up by the server from the record;
// a request never carries an address or number.

export const NOTE_MAX = 400
// How far ahead a birthday can be wished. Matches the card's "this week".
export const SEND_WINDOW_DAYS = 7
// Direct messages go only to young people turning 13 or older. 13 is
// WhatsApp's minimum age; the same gate covers email so the choice of
// channel never changes who may be contacted directly.
export const DIRECT_MIN_AGE = 13
export const BIRTHDAY_RECIPIENTS = ['parent', 'young_person']
export const BIRTHDAY_CHANNELS = ['email', 'whatsapp']

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
const DAY_MS = 86400000
const dayNum = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS

/** Today's date in London as YYYY-MM-DD. */
export function londonToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now)
}

/**
 * The next birthday on or after `today` (both YYYY-MM-DD, London). A 29
 * February birthday falls on the 28th in other years. Null for a missing or
 * unreadable date of birth, or a date of birth in the future.
 */
export function nextBirthday(dob, today) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob || ''))
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return null
  const [by, bm, bd] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (bm < 1 || bm > 12 || bd < 1 || bd > 31) return null
  const ty = Number(today.slice(0, 4))
  for (const year of [ty, ty + 1]) {
    const d = bm === 2 && bd === 29 && !isLeap(year) ? 28 : bd
    const date = `${year}-${String(bm).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (date >= today) {
      const age = year - by
      if (age < 1) return null
      return { date, year, age, daysAway: Math.round(dayNum(date) - dayNum(today)), isToday: date === today }
    }
  }
  return null
}

/** Whether a birthday email can be sent today: the birthday is within the week. */
export function canWishNow(dob, today) {
  const b = nextBirthday(dob, today)
  return !!b && b.daysAway < SEND_WINDOW_DAYS
}

/**
 * Birthday sends are claimed independently by recipient and channel: emailing
 * the parent must not block a WhatsApp to the young person, or the other way
 * round. The database unique key mirrors this shape.
 */
export function birthdaySendKey(childId, year, channel = 'email', recipient = 'parent') {
  return `${childId}:${year}:${channel || 'email'}:${recipient || 'parent'}`
}

export function indexBirthdaySends(rows) {
  const map = {}
  for (const row of rows || []) {
    if (!row?.child_id || !row?.birthday_year) continue
    map[birthdaySendKey(row.child_id, row.birthday_year, row.channel || 'email', row.recipient || 'parent')] = row
  }
  return map
}

export function birthdaySendStates(sends, childId, year) {
  const states = {}
  for (const recipient of BIRTHDAY_RECIPIENTS) {
    states[recipient] = {}
    for (const channel of BIRTHDAY_CHANNELS) {
      states[recipient][channel] = sends?.[birthdaySendKey(childId, year, channel, recipient)] || null
    }
  }
  return states
}

/** Channel states for one recipient — the both-channels view of the map. */
export function birthdayChannelStates(sends, childId, year, recipient = 'parent') {
  return birthdaySendStates(sends, childId, year)[recipient] || { email: null, whatsapp: null }
}

/** "1st", "2nd", "11th", "17th", "22nd". */
export function ordinal(n) {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`
}

/**
 * The staff member's personal line: trimmed, control characters out (bar
 * newlines), at most three line breaks in a row, capped at NOTE_MAX.
 */
export function cleanNote(note) {
  return String(note ?? '')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, NOTE_MAX)
}

/** True when a value looks like an email address. */
export function isEmailAddress(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())
}

/** True when the parent address on file looks like an email address. */
export function hasParentEmail(person) {
  return isEmailAddress(person?.parent_email)
}

/** True when the young person's own address on file looks like an email address. */
export function hasYoungPersonEmail(person) {
  return isEmailAddress(person?.young_person_email)
}

/**
 * A phone number as WhatsApp needs it: country code then number, digits
 * only, no plus. UK mobiles (07…) gain the 44; numbers already carrying a
 * country code (+44…, 0044…, +1…) keep it. Anything else — a UK landline,
 * a short code, free text — returns null, because a WhatsApp button that
 * opens a dead chat is worse than no button.
 */
export function normaliseWhatsAppNumber(phone) {
  const raw = String(phone || '').trim()
  if (!raw) return null
  const international = raw.startsWith('+') || raw.startsWith('00')
  let digits = raw.replace(/\D/g, '')
  if (raw.startsWith('00')) digits = digits.slice(2)
  if (!international) {
    // A bare UK number: only mobiles can receive WhatsApp.
    if (!/^07\d{9}$/.test(digits)) return null
    return `44${digits.slice(1)}`
  }
  if (digits.length < 10 || digits.length > 15 || digits.startsWith('0')) return null
  // A UK number written internationally must still be a mobile.
  if (digits.startsWith('44') && !/^447\d{9}$/.test(digits)) return null
  return digits
}

/** True when the parent phone on file can receive a WhatsApp message. */
export function hasParentPhone(person) {
  return normaliseWhatsAppNumber(person?.parent_phone) !== null
}

/** True when the young person's own phone on file can receive WhatsApp. */
export function hasYoungPersonPhone(person) {
  return normaliseWhatsAppNumber(person?.young_person_phone) !== null
}

/**
 * The contact details a birthday message may use for one recipient kind,
 * resolved from the record. `email`/`whatsapp` say which channels are
 * usable; the address and number are the stored values, trimmed.
 */
export function birthdayRecipientContacts(person, recipient = 'parent') {
  if (recipient === 'young_person') {
    return {
      recipient,
      email: hasYoungPersonEmail(person),
      whatsapp: hasYoungPersonPhone(person),
      emailAddress: String(person?.young_person_email || '').trim(),
      phone: String(person?.young_person_phone || '').trim(),
    }
  }
  return {
    recipient: 'parent',
    email: hasParentEmail(person),
    whatsapp: hasParentPhone(person),
    emailAddress: String(person?.parent_email || '').trim(),
    phone: String(person?.parent_phone || '').trim(),
  }
}

/** Whether this birthday may be wished directly to the young person. */
export function canMessageYoungPersonDirectly(person, today) {
  const b = nextBirthday(person?.date_of_birth, today)
  return !!b && b.age >= DIRECT_MIN_AGE
}

/**
 * The recipient choices the card may offer for one birthday. The parent or
 * carer is always the first choice; the young person appears only when they
 * are turning 13 or older AND have their own usable contact details — a
 * direct option with nowhere to send would be a dead end.
 */
export function birthdayRecipientOptions(person, today) {
  const parent = birthdayRecipientContacts(person, 'parent')
  const options = [{ ...parent, label: 'Parent/carer', available: parent.email || parent.whatsapp }]
  if (canMessageYoungPersonDirectly(person, today)) {
    const direct = birthdayRecipientContacts(person, 'young_person')
    if (direct.email || direct.whatsapp) {
      const first = String(person?.first_name || '').trim().split(/\s+/)[0]
      options.push({ ...direct, label: first ? `${first} directly` : 'Young person directly', available: true })
    }
  }
  return options
}

/**
 * Inline errors for the young person's own contact fields on the record.
 * Both are optional; a value that is present must be usable — a mobile
 * WhatsApp can reach, an email-shaped address — so the birthday card never
 * offers a button that cannot work.
 */
export function validateYoungPersonContacts(values = {}) {
  const errors = {}
  const phone = String(values.young_person_phone || '').trim()
  const email = String(values.young_person_email || '').trim()
  if (phone && normaliseWhatsAppNumber(phone) === null) {
    errors.young_person_phone = 'Enter a mobile number WhatsApp can reach, like 07700 900123.'
  }
  if (email && !isEmailAddress(email)) {
    errors.young_person_email = 'Enter an email address like name@example.org.'
  }
  return errors
}

/** The wa.me link that opens a chat with the message already typed. */
export function whatsAppUrl(phone, text) {
  const number = normaliseWhatsAppNumber(phone)
  if (!number) return null
  return `https://wa.me/${number}?text=${encodeURIComponent(String(text || ''))}`
}

function weekdayWords(b) {
  if (!b || b.isToday) return 'today'
  if (b.daysAway === 1) return 'tomorrow'
  return `on ${new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' }).format(new Date(`${b.date}T00:00:00Z`))}`
}

/**
 * The WhatsApp birthday message: the email's words, shortened for a chat.
 * Name, age and day only — the same facts the email carries, nothing else
 * about the young person ever goes into a message.
 */
export function birthdayWhatsApp({ child, orgName, today, recipient = 'parent' }) {
  const name = firstWord(child?.first_name) || 'your young person'
  const org = String(orgName || '').trim() || 'us'
  const b = nextBirthday(child?.date_of_birth, today)
  if (recipient === 'young_person') {
    const ageWords = b ? `${ordinal(b.age)} ` : ''
    const day = weekdayWords(b)
    const when = b && !b.isToday ? ` for ${day === 'tomorrow' ? 'tomorrow' : day.replace(/^on /, '')}` : ''
    return `Hi ${name}! 🎂 Happy ${ageWords}birthday${when} from all of us at ${org} — we hope you have a brilliant day!`
  }
  const parent = firstWord(child?.parent_name)
  const hello = parent ? `Hi ${parent}, it's ${org} 🎂` : `Hello! It's ${org} 🎂`
  const when = weekdayWords(b)
  const turns = b ? `${name} turns ${b.age} ${when}` : `${name} has a birthday ${when}`
  const wish = b && !b.isToday
    ? `sending a very happy birthday ahead of the big day from all of us!`
    : `wishing ${name} a very happy birthday from all of us!`
  return `${hello} ${turns} — ${wish} Please pass on our best wishes. We hope ${name} has a brilliant day.`
}

export function esc(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const isHex = (v) => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v)
const firstWord = (v) => String(v || '').trim().split(/\s+/)[0] || ''

function whenWords(b) {
  if (!b || b.isToday) return 'today'
  if (b.daysAway === 1) return 'tomorrow'
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${b.date}T00:00:00Z`))
  return `on ${day}`
}

/**
 * Subject and body for one birthday email. `child` needs first_name,
 * date_of_birth and, optionally, parent_name. The body is the inner HTML that
 * the send-volunteer-broadcast edge function wraps in the organisation's
 * header (logo, colour) and footer.
 */
export function birthdayEmail({ child, orgName, primaryColor, senderName, note, today, recipient = 'parent' }) {
  const name = firstWord(child?.first_name) || 'your young person'
  const org = String(orgName || '').trim() || 'us'
  const b = nextBirthday(child?.date_of_birth, today)
  const ageWords = b ? `${ordinal(b.age)} ` : ''
  const when = whenWords(b)
  const parent = firstWord(child?.parent_name)
  const accent = isHex(primaryColor) ? primaryColor : '#1B9AAA'
  const line = cleanNote(note)
  const sender = String(senderName || '').trim()
  const direct = recipient === 'young_person'

  const subject = `Happy birthday, ${name}! 🎂`
  const greeting = direct ? `Hi ${name},` : parent ? `Hi ${parent},` : 'Hello,'
  const lead = direct
    ? (b && !b.isToday
      ? `Happy ${ageWords}birthday for ${when.replace(/^on /, '')} from all of us at ${org} — we hope you have a brilliant day!`
      : `Happy ${ageWords}birthday from all of us at ${org} — we hope you have a brilliant day!`)
    : b && !b.isToday
      ? `${name} turns ${b.age} ${when}, and everyone at ${org} wanted to send a very happy birthday ahead of the big day.`
      : `${name} turns ${b ? b.age : 'a year older'} today, and everyone at ${org} wanted to wish them a very happy birthday.`
  const close = direct
    ? 'We look forward to seeing you soon.'
    : `Please pass on our best wishes. We hope ${name} has a brilliant day, and we look forward to seeing them soon.`

  const html = [
    `<div style="text-align:center;margin:0 0 22px;">`,
    `<div style="font-size:46px;line-height:1;margin:0 0 12px;">🎂</div>`,
    `<h1 style="margin:0;font-size:24px;font-weight:900;color:#0F172A;letter-spacing:-0.3px;">Happy ${esc(ageWords)}birthday, ${esc(name)}!</h1>`,
    `<div style="width:56px;height:4px;border-radius:4px;background:${accent};margin:14px auto 0;"></div>`,
    `</div>`,
    `<p style="margin:0 0 14px;">${esc(greeting)}</p>`,
    `<p style="margin:0 0 14px;">${esc(lead)}</p>`,
    line
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;"><tr><td style="background:#F8FAFC;border-left:4px solid ${accent};border-radius:8px;padding:14px 16px;font-size:15px;color:#334155;line-height:1.6;">${esc(line).replace(/\n/g, '<br />')}${sender ? `<div style="margin-top:8px;font-size:13px;font-weight:700;color:#64748B;">— ${esc(sender)}</div>` : ''}</td></tr></table>`
      : '',
    `<p style="margin:0 0 14px;">${esc(close)}</p>`,
    `<p style="margin:0;">With best wishes,<br /><strong>Everyone at ${esc(org)}</strong></p>`,
  ].join('')

  return { subject, html, birthday: b }
}
