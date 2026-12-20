// The Website page: an organisation's own website, run from LaunchSession.
// An add-on, switched on by LaunchSession on request. See
// supabase/migrations/20261215000000_website_tab.sql for the rules the
// database enforces; this file holds the pure parts the page shares.

// Sold as "LaunchSession Connect" (from 20 Dec 2026): we design, connect and
// host the organisation's website.
export const WEBSITE_ADDON_NAME = 'LaunchSession Connect'
export const WEBSITE_ADDON_MONTHLY = '29.99' // pounds a month, on top of the plan

export const WEBSITE_ADDON_FEATURES = [
  { icon: 'calendar', title: 'Live timetable', text: 'Sessions you plan here appear on your website, or write the timetable yourself. Hide anything you\'d rather not publish.' },
  { icon: 'megaphone', title: 'Site notice', text: 'Put a banner across your website for closures, holidays or news, with start and end dates.' },
  { icon: 'mail', title: 'Website enquiries', text: 'Messages from your contact and partner forms arrive here, with who\'s dealing with each one.' },
  { icon: 'lock', title: 'Sign in from your website', text: 'A Sign in button on your website takes staff and volunteers straight to your branded LaunchSession sign-in.' },
  { icon: 'messaging', title: 'Mailing list', text: 'A sign-up form on your website. People confirm by email, then they\'re on the list your newsletters go to.' },
]

// Session types the public timetable lists (public_timetable() in the database).
export const PUBLIC_SESSION_TYPES = ['activity', 'sports', 'workshop', 'celebration', 'community']

// How far ahead the website's timetable looks: today and the six days after
// it. public_timetable() never returns more than this.
export const PUBLIC_TIMETABLE_DAYS = 7

export const ENQUIRY_STATUSES = [
  { key: 'new', label: 'New' },
  { key: 'in_progress', label: 'Replying' },
  { key: 'done', label: 'Done' },
]

export function enquiryStatusLabel(status) {
  return (ENQUIRY_STATUSES.find(s => s.key === status) || ENQUIRY_STATUSES[0]).label
}

export function filterEnquiries(list, view) {
  const rows = list || []
  if (view === 'done') return rows.filter(e => e.status === 'done')
  if (view === 'all') return rows
  return rows.filter(e => e.status !== 'done')
}

// Today in the UK, as YYYY-MM-DD, whatever the device's own time zone.
export function ukToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = t => parts.find(p => p.type === t).value
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// 'live' | 'scheduled' | 'ended' for a notice on a given day.
export function noticeState(notice, today) {
  if (!notice) return null
  if (notice.ends_on && notice.ends_on < today) return 'ended'
  if (notice.starts_on > today) return 'scheduled'
  return 'live'
}

// Which notice the website shows today: the latest to start among those live
// (mirrors public_site_notice()).
export function currentNotice(notices, today) {
  return (notices || [])
    .filter(n => noticeState(n, today) === 'live')
    .sort((a, b) => (b.starts_on || '').localeCompare(a.starts_on || '') || (b.created_at || '').localeCompare(a.created_at || ''))[0] || null
}

const LINK = /^(https?:\/\/|\/)[^\s<>"]*$/

// Returns an error message, or '' when the notice can be saved.
export function validateNotice({ message, link_url, link_label, starts_on, ends_on }) {
  const text = (message || '').trim()
  if (!text) return 'Write the message your visitors will see.'
  if (text.length > 240) return 'Keep the message to 240 characters.'
  const link = (link_url || '').trim()
  if (link && (!LINK.test(link) || link.length > 500)) return 'Links start with https:// or with / for a page on your own site.'
  if ((link_label || '').trim().length > 40) return 'Keep the link text to 40 characters.'
  if (!starts_on) return 'Choose the day it starts.'
  if (ends_on && ends_on < starts_on) return 'The end date is before the start date.'
  return ''
}

export function ukDate(iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return ''
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso)
  return d.toLocaleDateString('en-GB', { ...opts, timeZone: 'Europe/London' })
}

export function shortTime(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || '')
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''
}

// A reply that opens the member's own mail app, addressed and titled.
export function replyLink(enquiry, orgName) {
  const subject = enquiry.topic ? `Re: ${enquiry.topic}` : `Your message to ${orgName || 'us'}`
  const first = (enquiry.name || '').trim().split(/\s+/)[0]
  const body = `Hi ${first || 'there'},\n\nThanks for getting in touch.\n\n`
  return `mailto:${encodeURIComponent(enquiry.email).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

// A volunteering enquiry from the website's short "Volunteer here" form is
// only a first hello. When the team like the sound of someone, LaunchSession
// emails them the organisation's full volunteer application (the sign-up that
// makes their volunteer account): src/server/volunteerApplication.js.
export const isVolunteerEnquiry = (enquiry) => enquiry?.topic === 'Volunteering'

export function volunteerApplicationUrl(slug, origin = 'https://app.launchsession.co.uk') {
  return `${origin}/register-volunteer/${encodeURIComponent(slug || '')}`
}

export function volunteerApplicationEmail(enquiry, org, origin) {
  const name = org?.name || 'us'
  const firstName = (enquiry?.name || '').trim().split(/\s+/)[0] || ''
  return {
    firstName,
    subject: `Your volunteer application for ${name}`,
    url: volunteerApplicationUrl(org?.slug, origin),
    text: `Hi ${firstName || 'there'},\n\nThanks so much for saying hello and wanting to volunteer with ${name}. We'd love to take things further.\n\n` +
      `The next step is our full volunteer application. It takes about ten minutes, and once it's in we'll be in touch about the checks and your first session.`,
  }
}

// ── Custom timetable ───────────────────────────────────────────────────────
// What the website's timetable lists (organisations.public_timetable_source,
// see supabase/migrations/20261217150000_website_custom_timetable.sql).
export const TIMETABLE_SOURCES = [
  { key: 'sessions', label: 'Planned sessions', text: 'The sessions you plan in LaunchSession, less any you hide in the Timetable tab.' },
  { key: 'custom', label: 'This timetable', text: 'Only what you write here.' },
  { key: 'both', label: 'Both', text: 'Your planned sessions and what you write here. Anything here with the same day, time and name as a planned session is listed once.' },
]

export function timetableSource(state) {
  const key = state?.public_timetable_source
  return TIMETABLE_SOURCES.some(s => s.key === key) ? key : 'sessions'
}

// ISO order, as the database stores them: 1 = Monday ... 7 = Sunday.
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export const PUBLIC_TYPE_OPTIONS = [
  { key: 'activity', label: 'Regular session' },
  { key: 'sports', label: 'Sports' },
  { key: 'workshop', label: 'Workshop' },
  { key: 'celebration', label: 'Celebration' },
  { key: 'community', label: 'Community event' },
]

export function publicTypeLabel(key) {
  return (PUBLIC_TYPE_OPTIONS.find(o => o.key === key) || PUBLIC_TYPE_OPTIONS[0]).label
}

// 1 (Monday) to 7 (Sunday) for a YYYY-MM-DD date.
export function isoWeekday(isoDate) {
  const d = new Date(`${isoDate}T12:00:00Z`).getUTCDay()
  return d === 0 ? 7 : d
}

export function blankEntry() {
  return {
    id: null, title: '', repeat: 'weekly', weekday: '', on_date: '', starts_on: '', ends_on: '',
    start_time: '', end_time: '', location: '', age_range: '', session_type: 'activity', note: '',
  }
}

// A saved entry, as the form edits it.
export function entryToDraft(e) {
  return {
    id: e.id,
    title: e.title || '',
    repeat: e.on_date ? 'once' : 'weekly',
    weekday: e.weekday ? String(e.weekday) : '',
    on_date: e.on_date || '',
    starts_on: e.starts_on || '',
    ends_on: e.ends_on || '',
    start_time: shortTime(e.start_time),
    end_time: shortTime(e.end_time),
    location: e.location || '',
    age_range: e.age_range || '',
    session_type: PUBLIC_SESSION_TYPES.includes(e.session_type) ? e.session_type : 'activity',
    note: e.note || '',
  }
}

const HHMM = /^\d{2}:\d{2}$/

// Returns an error message, or '' when the entry can be saved. The same rules
// as the table's checks, said the way a person would.
export function validateTimetableEntry(d, today) {
  const title = (d.title || '').trim()
  if (!title) return 'Say what\'s on, like "Youth Club".'
  if (title.length > 120) return 'Keep the name to 120 characters.'
  if (d.repeat === 'once') {
    if (!d.on_date) return 'Choose the date.'
    if (!d.id && today && d.on_date < today) return 'That date has passed.'
  } else {
    const day = Number(d.weekday)
    if (!(day >= 1 && day <= 7)) return 'Choose the day it\'s on.'
    if (d.starts_on && d.ends_on && d.ends_on < d.starts_on) return 'The last date is before the first date.'
  }
  if (!HHMM.test(d.start_time || '')) return 'Add the time it starts.'
  if (d.end_time && !HHMM.test(d.end_time)) return 'Check the time it ends.'
  if (d.end_time && d.end_time <= d.start_time) return 'It has to end after it starts.'
  if ((d.location || '').trim().length > 160) return 'Keep the place to 160 characters.'
  if ((d.age_range || '').trim().length > 40) return 'Keep the ages to 40 characters.'
  if ((d.note || '').trim().length > 200) return 'Keep the note to 200 characters.'
  if (!PUBLIC_SESSION_TYPES.includes(d.session_type)) return 'Choose what kind of session it is.'
  return ''
}

// The row to save: blanks become nulls, and a weekly entry and a one-off each
// keep only their own dates.
export function entryPayload(d) {
  const once = d.repeat === 'once'
  const text = v => (v || '').trim() || null
  return {
    title: d.title.trim(),
    weekday: once ? null : Number(d.weekday),
    on_date: once ? d.on_date : null,
    starts_on: once ? null : (d.starts_on || null),
    ends_on: once ? null : (d.ends_on || null),
    start_time: d.start_time,
    end_time: d.end_time || null,
    location: text(d.location),
    age_range: text(d.age_range),
    session_type: d.session_type,
    note: text(d.note),
  }
}

// The next day it's on, from today, or null once it's over.
export function nextEntryDate(e, today) {
  if (e.on_date) return e.on_date >= today ? e.on_date : null
  const day = Number(e.weekday)
  if (!(day >= 1 && day <= 7)) return null
  const from = e.starts_on && e.starts_on > today ? e.starts_on : today
  const next = addDays(from, (day - isoWeekday(from) + 7) % 7)
  return e.ends_on && next > e.ends_on ? null : next
}

// 'paused', 'over' (its last or only date has passed) or 'on'.
export function entryState(e, today) {
  if (e.hidden) return 'paused'
  return nextEntryDate(e, today) ? 'on' : 'over'
}

// How many entries the website would list in its window (the upcoming 7
// days), so the page can say when the timetable is empty.
export function entriesOnSoon(entries, today, days = PUBLIC_TIMETABLE_DAYS) {
  const end = addDays(today, days)
  return (entries || []).filter(e => {
    if (e.hidden) return false
    const next = nextEntryDate(e, today)
    return !!next && next < end
  }).length
}

// Weekly entries by weekday, Monday first; then one-off dates still to come,
// soonest first; then the ones that have passed, latest first. Within a day,
// by start time and then name.
export function groupEntries(entries, today) {
  const rows = entries || []
  const byTime = (a, b) => (a.start_time || '').localeCompare(b.start_time || '') || (a.title || '').localeCompare(b.title || '')
  const weekly = WEEKDAYS
    .map((name, i) => ({ weekday: i + 1, name, entries: rows.filter(e => !e.on_date && Number(e.weekday) === i + 1).sort(byTime) }))
    .filter(g => g.entries.length > 0)
  const dated = rows.filter(e => e.on_date)
  const coming = dated.filter(e => e.on_date >= today).sort((a, b) => a.on_date.localeCompare(b.on_date) || byTime(a, b))
  const past = dated.filter(e => e.on_date < today).sort((a, b) => b.on_date.localeCompare(a.on_date) || byTime(a, b))
  return { weekly, coming, past }
}

// "Mondays" or "Sat 20 Dec", for the page's messages.
export function entryWhen(e) {
  if (e.on_date) return ukDate(e.on_date, { weekday: 'short', day: 'numeric', month: 'short' })
  const name = WEEKDAYS[Number(e.weekday) - 1]
  return name ? `${name}s` : ''
}

// "Ages 11–18", unless they wrote "Ages" themselves.
export function agesLabel(ages) {
  const a = (ages || '').trim()
  if (!a) return ''
  return /^ages?\b/i.test(a) ? a : `Ages ${a}`
}
