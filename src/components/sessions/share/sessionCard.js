import { endDateFor } from '../../../lib/sessionForm'
import { sessionIcon } from '../../../lib/sessionIcon'

export const scenes = {
  football: 'Football',
  basketball: 'Basketball',
  cooking: 'Cooking',
  art: 'Arts and crafts',
  music: 'Music and dance',
  trip: 'Out and about',
  calendar: 'Calendar',
}

export function suggestedScene(session) {
  const icon = sessionIcon(session)
  return (
    {
      '⚽': 'football',
      '🏀': 'basketball',
      '🍳': 'cooking',
      '🎨': 'art',
      '🎵': 'music',
      '💃': 'music',
      '🚌': 'trip',
      '🏕️': 'trip',
      '🥾': 'trip',
    }[icon] || 'calendar'
  )
}

const clean = (value) =>
  String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const dateLabel = (iso) => (iso ? dateFormat.format(new Date(iso + 'T12:00:00Z')) : 'Date to be confirmed')
const time = (value) => (value || '').slice(0, 5)
const labels = { cancelled: 'Cancelled', draft: 'Draft · provisional', completed: 'Finished' }

// Only these fields can reach the canvas, filename or shared message. In particular,
// descriptions, registers, team assignments and internal notes are never spread into a card.
export function initialOptions(session, phase) {
  return {
    title: clean(session.title),
    note: '',
    scene: suggestedScene(session),
    venue: !!session.location,
    meeting: false,
    ages: !!session.age_range,
    reminders: !['completed', 'cancelled'].includes(phase),
  }
}

export function sessionCard(org, session, phase, options, noun) {
  const status =
    session.cancelled_at || session.status === 'cancelled'
      ? 'cancelled'
      : session.status === 'draft'
        ? 'draft'
        : phase
  const start = session.session_date
  const end = start && endDateFor(session)
  const from = time(session.start_time),
    to = time(session.end_time)
  const rows = []
  if (start && end > start) {
    rows.push(['date', 'Starts', [dateLabel(start), from].filter(Boolean).join(' · ')])
    rows.push(['clock', 'Ends', [dateLabel(end), to].filter(Boolean).join(' · ')])
  } else {
    rows.push(['date', 'Date', dateLabel(start)])
    rows.push([
      'clock',
      'Time',
      from ? [from, to].filter(Boolean).join(' – ') : to ? 'Ends at ' + to : 'Time to be confirmed',
    ])
  }
  if (options.venue && clean(session.location)) rows.push(['pin', 'Venue', clean(session.location)])
  if (options.meeting && clean(session.meeting_point)) rows.push(['pin', 'Meet at', clean(session.meeting_point)])
  if (options.ages && clean(session.age_range)) rows.push(['people', 'Ages', clean(session.age_range)])
  const reminders =
    options.reminders && !['cancelled', 'completed'].includes(status)
      ? [
          session.packed_lunch && 'Bring a packed lunch',
          session.consent_required && 'Parent or carer consent required',
        ].filter(Boolean)
      : []
  const title = clean(options.title) || noun
  const label = labels[status] || noun
  const name = clean(org.name)
  const note = clean(options.note)
  const heading = [labels[status] ? label.toUpperCase() : '', title, name].filter(Boolean).join('\n')
  const details = rows.map(([, key, value]) => key + ': ' + value).join('\n')
  const message = [heading, details, reminders.join('\n'), note].filter(Boolean).join('\n\n')
  return {
    title,
    name,
    label,
    status,
    rows,
    reminders,
    note,
    message,
    scene: options.scene,
    day: start?.slice(-2) || '?',
    file:
      (title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 56) || 'session') + (start ? '-' + start : ''),
  }
}
