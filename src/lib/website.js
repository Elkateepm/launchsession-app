// The Website page: an organisation's own website, run from LaunchSession.
// An add-on, switched on by LaunchSession on request. See
// supabase/migrations/20261215000000_website_tab.sql for the rules the
// database enforces; this file holds the pure parts the page shares.

export const WEBSITE_ADDON_MONTHLY = 20 // pounds a month, on top of the plan

export const WEBSITE_ADDON_FEATURES = [
  { icon: 'calendar', title: 'Live timetable', text: 'Sessions you plan here appear on your website. Hide any you\'d rather not publish.' },
  { icon: 'megaphone', title: 'Site notice', text: 'Put a banner across your website for closures, holidays or news, with start and end dates.' },
  { icon: 'mail', title: 'Website enquiries', text: 'Messages from your contact and partner forms arrive here, with who\'s dealing with each one.' },
]

// Session types the public timetable lists (public_timetable() in the database).
export const PUBLIC_SESSION_TYPES = ['activity', 'sports', 'workshop', 'celebration', 'community']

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
