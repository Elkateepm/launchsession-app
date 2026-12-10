// What Home's intro card says about the day: the season, a line meant for the
// person signed in, and a few facts worth knowing before anything else. Pure,
// so every branch is tested without rendering Home.
//
// Dates are London calendar dates ('YYYY-MM-DD'), like every other date on
// Home. Seasons follow the calendar, not school holidays: those differ across
// the four nations, and an organisation in Edinburgh breaks up on a different
// day from one in Watford.

const DAY_MS = 86400000
const dayNumber = iso => Date.parse(`${iso}T00:00:00Z`) / DAY_MS
const daysBetween = (from, to) => Math.round(dayNumber(to) - dayNumber(from))
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const longDate = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
/** "Thursday 10 December" */
export const heroDate = today => longDate.format(new Date(`${today}T12:00:00Z`)).replace(',', '')

/**
 * The season for a date: a short tag for the top of the card and which
 * decoration to scatter behind it ('snow', 'blossom', 'sun', 'leaves',
 * 'sparkle'). Special days win over the season they fall in.
 */
export function seasonFor(today) {
  const year = Number(today.slice(0, 4))
  const md = today.slice(5)
  const month = Number(today.slice(5, 7))

  if (md === '12-24') return { key: 'christmas', tag: 'Christmas Eve', decor: 'snow' }
  if (md === '12-25') return { key: 'christmas', tag: 'Merry Christmas', decor: 'snow' }
  if (md === '12-26') return { key: 'christmas', tag: 'Boxing Day', decor: 'snow' }
  if (md >= '12-01' && md < '12-24') {
    const n = daysBetween(today, `${year}-12-25`)
    return { key: 'christmas', tag: `${plural(n, 'day')} to Christmas`, decor: 'snow' }
  }
  if (md >= '12-27') {
    const n = daysBetween(today, `${year + 1}-01-01`)
    return { key: 'newyear', tag: n === 1 ? 'New Year tomorrow' : `${plural(n, 'day')} to the New Year`, decor: 'sparkle' }
  }
  if (md <= '01-07') return { key: 'newyear', tag: `Happy New Year`, decor: 'sparkle' }
  if (md === '02-14') return { key: 'spring', tag: "Valentine's Day", decor: 'blossom' }
  if (md === '10-31') return { key: 'autumn', tag: 'Halloween', decor: 'leaves' }
  if (md === '11-05') return { key: 'autumn', tag: 'Bonfire Night', decor: 'sparkle' }

  if (month <= 2) return { key: 'winter', tag: 'Winter', decor: 'snow' }
  if (month <= 5) return { key: 'spring', tag: 'Spring', decor: 'blossom' }
  if (month <= 8) return { key: 'summer', tag: 'Summer', decor: 'sun' }
  return { key: 'autumn', tag: 'Autumn', decor: 'leaves' }
}

/** "Good morning" / "Good afternoon" / "Good evening", by the hour. */
export function greetingFor(hour) {
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

const hhmm = t => String(t || '').slice(0, 5)
const place = s => String(s?.location || '').split(',')[0].trim()
const minutesOf = t => { const [h, m] = hhmm(t).split(':').map(Number); return h * 60 + (m || 0) }

/**
 * One sentence for the person signed in. It leads with what they are down
 * for today; otherwise it says something true about the day ahead.
 *
 * mine: today's sessions this person is staffing, in start order.
 * nowMinutes: minutes since midnight, London.
 */
export function personalLine({ mine = [], todayCount = 0, nowMinutes = 0, season, terms }) {
  const session = terms?.session || 'session'
  const upcoming = mine.filter(s => !s.end_time || minutesOf(s.end_time) > nowMinutes)
  const first = upcoming[0]
  if (first) {
    const started = first.start_time && minutesOf(first.start_time) <= nowMinutes
    const where = place(first) ? ` at ${place(first)}` : ''
    if (started) return `You're on ${first.title}${where} right now.`
    const when = first.start_time ? ` at ${hhmm(first.start_time)}` : ' today'
    const more = upcoming.length > 1 ? `, then ${plural(upcoming.length - 1, 'more')}` : ''
    return `You're on ${first.title}${when}${where}${more}.`
  }
  if (mine.length > 0) return `Your ${plural(mine.length, session)} today ${mine.length === 1 ? 'is' : 'are'} done. Thank you.`
  if (todayCount === 0 && season?.key === 'christmas') return 'A quiet day. A good one for planning the new year.'
  return null
}

const shortDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/**
 * The facts row, in the order they matter: what's on now or next, the
 * weather and birthdays. Each fact names the thing it opens. The week is
 * left out: the week strip sits directly underneath.
 *
 * mineId: the session the personal line already names. When that is the
 * next one, the fact gives the countdown instead of repeating its title.
 */
export function heroFacts({ today, live, next, mineId = null, nowMinutes = 0, weather, weatherLabel, birthdays = [] }) {
  const facts = []

  if (live) {
    facts.push({ key: 'now', icon: 'live', label: 'Live now', value: live.title, opens: 'register', session: live })
  } else if (next) {
    const laterDay = today && next.session_date && next.session_date !== today
    const mins = !laterDay && next.start_time ? minutesOf(next.start_time) - nowMinutes : null
    const soon = mins != null && mins > 0 && mins < 180
      ? (mins < 60 ? `in ${mins}m` : `in ${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`)
      : null
    const day = laterDay ? shortDate.format(new Date(`${next.session_date}T12:00:00Z`)).replace(',', '') : null
    if (soon && mineId && next.id === mineId) {
      facts.push({ key: 'next', icon: 'clock', label: 'Your session starts', value: soon, hint: null, opens: 'register', session: next })
    } else facts.push({
      key: 'next', icon: 'clock', label: laterDay ? `Next · ${day}` : 'Next',
      value: [hhmm(next.start_time), next.title].filter(Boolean).join(' '),
      hint: soon || place(next) || null, opens: 'register', session: next,
    })
  }

  if (weather && weather.temp != null) {
    facts.push({ key: 'weather', icon: 'weather', label: weather.city || 'Weather', value: `${weather.temp}°${weatherLabel ? ` · ${weatherLabel}` : ''}`, opens: 'weather' })
  }

  const todays = birthdays.filter(b => b.isToday)
  if (todays.length === 1) {
    const b = todays[0]
    facts.push({ key: 'birthday', icon: 'cake', label: 'Birthday', value: `${b.person.first_name || 'Someone'} turns ${b.age} today`, opens: 'people' })
  } else if (todays.length > 1) {
    facts.push({ key: 'birthday', icon: 'cake', label: 'Birthdays', value: `${todays.length} today`, opens: 'people' })
  } else if (birthdays.length > 0) {
    facts.push({ key: 'birthday', icon: 'cake', label: 'Birthdays', value: `${birthdays.length} this week`, opens: 'people' })
  }

  return facts
}
