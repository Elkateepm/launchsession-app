// Newsletter Studio's plain logic: templates, scheduling times, audience
// counts and delivery numbers. Kept out of the components so it can be tested
// without rendering anything.
import { blockHasContent, BLOCK_LABELS, safeUrl } from '../../lib/newsletterRender'

export const uid = () => Math.random().toString(36).slice(2, 9)

export const BLOCK_TYPES = [
  { type: 'hero', label: BLOCK_LABELS.hero, icon: '🎨', hint: 'Big colourful title' },
  { type: 'heading', label: BLOCK_LABELS.heading, icon: 'H', hint: 'Start a section' },
  { type: 'text', label: BLOCK_LABELS.text, icon: '¶', hint: 'A paragraph' },
  { type: 'image', label: BLOCK_LABELS.image, icon: '🖼', hint: 'A photo or poster' },
  { type: 'events', label: BLOCK_LABELS.events, icon: '📅', hint: 'What\'s coming up' },
  { type: 'stats', label: BLOCK_LABELS.stats, icon: '#', hint: 'Show off numbers' },
  { type: 'callout', label: BLOCK_LABELS.callout, icon: '★', hint: 'Make it stand out' },
  { type: 'quote', label: BLOCK_LABELS.quote, icon: '❝', hint: 'Something someone said' },
  { type: 'button', label: BLOCK_LABELS.button, icon: '⬤', hint: 'A link to tap' },
  { type: 'divider', label: BLOCK_LABELS.divider, icon: '—', hint: 'A break' },
]

export function blankBlock(type) {
  const id = uid()
  switch (type) {
    case 'hero': return { id, type, kicker: '', title: '', subtitle: '', url: '', accent: 'main' }
    case 'heading': case 'text': return { id, type, text: '' }
    case 'image': return { id, type, url: '', alt: '', caption: '', size: 'full' }
    case 'callout': return { id, type, title: '', text: '', emoji: '', accent: 'second' }
    case 'button': return { id, type, label: '', url: '', accent: 'main' }
    case 'stats': return { id, type, title: '', items: [{ value: '', label: '' }, { value: '', label: '' }, { value: '', label: '' }], accent: 'main' }
    case 'events': return { id, type, title: '', items: [], accent: 'main' }
    case 'quote': return { id, type, text: '', who: '', accent: 'second' }
    default: return { id, type }
  }
}

export function summariseBlock(b) {
  switch (b.type) {
    case 'hero': return b.title || b.subtitle || 'Empty banner'
    case 'heading': return b.text || 'Empty heading'
    case 'text': return b.text || 'Empty paragraph'
    case 'callout': return b.title || b.text || 'Empty highlight'
    case 'button': return b.label || 'Unlabelled button'
    case 'image': return b.url ? (b.caption || 'Image') : 'No image chosen'
    case 'stats': { const n = (b.items || []).filter(i => String(i.value || '').trim()).length; return n ? `${n} ${n === 1 ? 'number' : 'numbers'}${b.title ? ` · ${b.title}` : ''}` : 'No numbers yet' }
    case 'events': { const n = (b.items || []).length; return n ? `${n} ${n === 1 ? 'date' : 'dates'}${b.title ? ` · ${b.title}` : ''}` : 'No dates chosen' }
    case 'quote': return b.text ? `“${b.text}”` : 'Empty quote'
    default: return 'Divider'
  }
}

// ------------------------------------------------------------- templates
// Starting points, not forms to fill in: every block is editable. Wording
// uses the organisation's own nouns, so a football club's "What's on" talks
// about training and a school's about classes.
export function templates(terms = {}) {
  const t = { people: 'young people', sessions: 'sessions', Sessions: 'Sessions', ...terms }
  const block = (type, extra) => ({ ...blankBlock(type), ...extra })
  return [
    {
      key: 'blank', roles: ['parent', 'subscriber'], name: 'Blank page', emoji: '✏️', colour: '#64748B',
      blurb: 'Start from nothing and add your own blocks.',
      subject: '', preheader: '', theme: 'brand',
      blocks: () => [],
    },
    {
      key: 'monthly', roles: ['parent', 'subscriber'], name: 'Monthly update', emoji: '📰', colour: 'primary',
      blurb: 'News, a highlight and what is coming up.',
      subject: 'Our news this month', preheader: 'What we have been up to, and what is next', theme: 'brand',
      blocks: () => [
        block('hero', { kicker: 'Monthly update', title: 'What a month it has been!', subtitle: `Hi {{first_name}}, here is everything our ${t.people} have been up to.` }),
        block('text', { text: 'Start with the best bit of the month. Keep it short and warm.\n\nA second paragraph for anything else people should know.' }),
        block('stats', { title: 'This month in numbers', items: [{ value: '24', label: t.Sessions || 'Sessions' }, { value: '180', label: 'Visits' }, { value: '6', label: 'Trips' }] }),
        block('events', { title: 'Coming up' }),
        block('callout', { emoji: '📣', title: 'Please remember', text: 'Anything parents need to act on goes here.' }),
      ],
    },
    {
      key: 'whatson', roles: ['parent', 'subscriber'], name: `What's on`, emoji: '📅', colour: 'sky',
      blurb: `Your next ${t.sessions}, pulled straight from the calendar.`,
      subject: `What's on over the next few weeks`, preheader: `Dates for your diary`, theme: 'ocean',
      blocks: () => [
        block('hero', { kicker: `What's on`, title: 'Dates for your diary', subtitle: `Our next ${t.sessions}, all in one place.` }),
        block('events', { title: `Upcoming ${t.sessions}` }),
        block('button', { label: 'Book a place', url: '' }),
      ],
    },
    {
      key: 'holiday', roles: ['parent', 'subscriber'], name: 'Holiday programme', emoji: '☀️', colour: 'sun',
      blurb: 'Launch a holiday club with dates and a booking button.',
      subject: 'Our holiday programme is here!', preheader: 'Activities, trips and how to book', theme: 'sunny',
      blocks: () => [
        block('hero', { kicker: 'Holiday programme', title: 'The holidays are coming!', subtitle: 'Days out, games and new friends. Spaces go quickly.' }),
        block('text', { text: 'Tell families what is on offer, who it is for and what it costs.' }),
        block('events', { title: 'The programme' }),
        block('callout', { emoji: '🎒', title: 'What to bring', text: 'Packed lunch, water bottle and clothes that can get messy.' }),
        block('button', { label: 'Book now', url: '' }),
      ],
    },
    {
      key: 'thanks', roles: ['volunteer', 'staff'], name: 'Thank you', emoji: '💛', colour: 'coral',
      blurb: 'Celebrate volunteers, staff or supporters.',
      subject: 'A big thank you', preheader: 'We could not do it without you', theme: 'berry',
      blocks: () => [
        block('hero', { kicker: 'Thank you', title: 'You made it happen', subtitle: 'Hi {{first_name}}, we wanted to say thank you properly.' }),
        block('stats', { title: 'Together this year', items: [{ value: '1,200', label: 'Hours given' }, { value: '340', label: t.people.charAt(0).toUpperCase() + t.people.slice(1) }, { value: '52', label: 'Weeks open' }] }),
        block('quote', { text: 'Write a few words someone said about what this meant to them.', who: 'A parent' }),
        block('text', { text: 'Finish with a personal note from your team.' }),
      ],
    },
    {
      key: 'appeal', roles: ['parent', 'volunteer', 'subscriber'], name: 'Fundraising appeal', emoji: '🎯', colour: 'grass',
      blurb: 'Ask for support with a clear goal and a donate button.',
      subject: 'Can you help us reach our goal?', preheader: 'Every pound goes straight to our work', theme: 'forest',
      blocks: () => [
        block('hero', { kicker: 'Our appeal', title: 'Help us keep the doors open', subtitle: 'We are raising money for the year ahead.' }),
        block('text', { text: 'Explain what the money is for and why it matters now.' }),
        block('stats', { items: [{ value: '£5', label: 'buys art supplies' }, { value: '£20', label: 'funds a session' }, { value: '£100', label: 'pays for a trip' }] }),
        block('button', { label: 'Donate now', url: '' }),
      ],
    },
    {
      key: 'event', roles: ['parent', 'volunteer', 'staff', 'subscriber'], name: 'Event invite', emoji: '🎉', colour: 'grape',
      blurb: 'Invite people to a show, open day or celebration.',
      subject: `You're invited!`, preheader: 'Join us for a special day', theme: 'berry',
      blocks: () => [
        block('hero', { kicker: `You're invited`, title: 'Our end of year celebration', subtitle: 'Food, music and awards. Bring the whole family.' }),
        block('events', { title: 'When and where' }),
        block('callout', { emoji: '📍', title: 'Getting there', text: 'Parking, buses and anything else people need to know.' }),
        block('button', { label: 'Let us know you are coming', url: '' }),
      ],
    },
  ]
}

// Sessions -> event block items. Cancelled and draft sessions never go in a
// newsletter: telling parents about a session that is not happening is worse
// than leaving it out.
// Past ones never go in either; the query asks for the future, and this holds
// even if a caller forgets to.
export function sessionsToEventItems(sessions = [], fromDate = null) {
  return (sessions || [])
    .filter(s => s && !s.cancelled_at && !['cancelled', 'draft'].includes(s.status))
    .filter(s => !fromDate || String(s.session_date || '') >= fromDate)
    .sort((a, b) => `${a.session_date} ${a.start_time || ''}`.localeCompare(`${b.session_date} ${b.start_time || ''}`))
    .map(s => ({
      ref: s.id,
      title: s.title || 'Untitled',
      date: s.session_date,
      start: s.start_time ? String(s.start_time).slice(0, 5) : '',
      end: s.end_time ? String(s.end_time).slice(0, 5) : '',
      location: s.location || '',
    }))
}

// ------------------------------------------------------------- dates
// Today in London, as YYYY-MM-DD. The database runs UTC; between midnight
// and 1am in summer, a UTC date is yesterday.
export const londonToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now)

export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n, 12))
  return dt.toISOString().slice(0, 10)
}

// London wall-clock offset from UTC, in minutes, at a given instant.
function londonOffsetMinutes(instantMs) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instantMs)).reduce((a, p) => ({ ...a, [p.type]: p.value }), {})
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second)
  return Math.round((asUtc - instantMs) / 60000)
}

// "2026-07-01T09:00" typed by someone in the UK -> the UTC instant. A
// datetime-local input has no zone, and new Date() would read it in the
// browser's zone, which is wrong for anyone travelling.
export function londonLocalToIso(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(local || ''))
  if (!m) return null
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  let ms = guess - londonOffsetMinutes(guess) * 60000
  // Re-check at the answer: near a clock change the offset at the guess and
  // at the result can differ by an hour.
  ms = guess - londonOffsetMinutes(ms) * 60000
  return new Date(ms).toISOString()
}

export function isoToLondonLocal(iso) {
  if (!iso) return ''
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(iso)).reduce((a, x) => ({ ...a, [x.type]: x.value }), {})
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

export function formatWhen(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso))
}

export function formatDay(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
}

// Scheduling options people actually want, as London local strings.
export function quickTimes(now = new Date()) {
  const today = londonToday(now)
  const local = isoToLondonLocal(now.toISOString())
  const hour = +local.slice(11, 13)
  const out = []
  if (hour < 17) out.push({ key: 'evening', label: 'This evening, 6pm', local: `${today}T18:00` })
  out.push({ key: 'tomorrow', label: 'Tomorrow, 9am', local: `${addDays(today, 1)}T09:00` })
  // Next Monday morning: the inbox people read with a cup of tea.
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay()
  const toMon = ((8 - dow) % 7) || 7
  out.push({ key: 'monday', label: 'Monday, 8am', local: `${addDays(today, toMon)}T08:00` })
  return out
}

// A schedule must be far enough ahead for the five-minute sender to pick it
// up as the time it says, and not years away by a typing slip.
export function scheduleProblem(iso, now = new Date()) {
  if (!iso) return 'Pick a date and time.'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'That is not a date we understand.'
  if (t < now.getTime() + 10 * 60000) return 'Pick a time at least 10 minutes from now, or send it now instead.'
  if (t > now.getTime() + 180 * 86400000) return 'That is more than six months away.'
  return null
}

// ------------------------------------------------------------- audience
export const AUDIENCE_ROLES = [
  { key: 'parent', label: 'Parents & carers', emoji: '👪', colour: 'coral' },
  { key: 'volunteer', label: 'Volunteers', emoji: '🙌', colour: 'grass' },
  { key: 'staff', label: 'Staff', emoji: '🧑‍🏫', colour: 'sky' },
  { key: 'admin', label: 'Admins & owners', emoji: '🔑', colour: 'grape' },
  // People who joined from the public sign-up page (/subscribe/<slug>) and
  // confirmed by email. The news templates include them by default: news is
  // what they asked for.
  { key: 'subscriber', label: 'Mailing list sign-ups', emoji: '📬', colour: 'sun' },
]

// Counts per role, from one resolver call with every role on. The resolver
// gives each address one source (someone who is a parent and a volunteer
// counts once), so these add up to the true total rather than overlapping.
export function countBySource(rows = []) {
  const out = { parent: 0, volunteer: 0, staff: 0, admin: 0, subscriber: 0, manual: 0, unsubscribed: 0, total: 0 }
  for (const r of rows || []) {
    if (r.suppressed) { out.unsubscribed++; continue }
    out.total++
    if (out[r.source] !== undefined) out[r.source]++
  }
  return out
}

// ------------------------------------------------------------- delivery
export function deliverySummary(newsletter = {}, recipients = null) {
  if (Array.isArray(recipients) && recipients.length) {
    const sent = recipients.filter(r => r.status === 'sent').length
    const failed = recipients.filter(r => r.status === 'failed').length
    const pending = recipients.filter(r => r.status === 'pending').length
    const total = recipients.length
    return { total, sent, failed, pending, rate: total ? Math.round((sent / total) * 100) : 0 }
  }
  const total = newsletter.recipient_count || 0
  const sent = newsletter.sent_count || 0
  const failed = newsletter.failed_count || 0
  const pending = Math.max(0, total - sent - failed)
  return { total, sent, failed, pending, rate: total ? Math.round((sent / total) * 100) : 0 }
}

export function overallStats(newsletters = [], now = new Date()) {
  const sent = newsletters.filter(n => n.status === 'sent' || n.status === 'sending')
  const yearAgo = now.getTime() - 365 * 86400000
  const recent = sent.filter(n => new Date(n.sent_at || n.created_at).getTime() >= yearAgo)
  return {
    sentCount: recent.length,
    reached: recent.reduce((a, n) => a + (n.sent_count || 0), 0),
    scheduled: newsletters.filter(n => n.status === 'scheduled').length,
    drafts: newsletters.filter(n => n.status === 'draft').length,
  }
}

// What stops a newsletter going out, and what is only worth a look.
export function newsletterIssues({ subject, blocks = [], audienceCount = 0 }) {
  const issues = []
  if (!String(subject || '').trim()) issues.push({ level: 'block', text: 'Add a subject line.' })
  const filled = blocks.filter(blockHasContent).filter(b => b.type !== 'divider')
  if (filled.length === 0) issues.push({ level: 'block', text: 'Add some content.' })
  if (audienceCount <= 0) issues.push({ level: 'block', text: 'Choose who gets it.' })
  blocks.forEach(b => {
    if (b.type === 'button' && String(b.label || '').trim() && !safeUrl(b.url)) {
      issues.push({ level: 'warn', text: `The "${b.label}" button has no web link, so it will be left out.` })
    }
    if (b.type === 'image' && b.url && !String(b.alt || b.caption || '').trim()) {
      issues.push({ level: 'warn', text: 'An image has no caption or description, which screen readers need.' })
    }
    if (b.type === 'events' && (b.items || []).length === 0) {
      issues.push({ level: 'warn', text: 'A dates block is empty and will be left out.' })
    }
  })
  if (String(subject || '').length > 70) issues.push({ level: 'warn', text: 'The subject is long; phones cut it off after about 40 characters.' })
  return issues
}

export const STATUS_STYLE = {
  draft: { label: 'Draft', colour: '#64748B' },
  scheduled: { label: 'Scheduled', colour: '#8B5CF6' },
  sending: { label: 'Sending', colour: '#F59E0B' },
  sent: { label: 'Sent', colour: '#16A34A' },
}
