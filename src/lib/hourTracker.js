import { HOUR_MILESTONES } from './volunteerHours'
import { dayInLondon } from './today'

// The fun side of a volunteer's hours: levels, weekly streaks, a twelve-week
// activity strip and a few playful comparisons. All of it is worked out from
// the entries summariseHours() builds from the register (signed_in_at to
// signed_out_at), so nothing here can be typed in or gamed by the volunteer:
// every number is still a register number.

// One level per milestone the Volunteers hub already recognises.
export const LEVELS = [
  { at: 0, name: 'Getting started', icon: '🌱', line: 'Your first sign-in on a register starts the clock.' },
  { at: HOUR_MILESTONES[0], name: 'Spark', icon: '✨', line: 'Ten hours in. You are part of the team now.' },
  { at: HOUR_MILESTONES[1], name: 'Regular', icon: '🤝', line: 'Young people know your name by now.' },
  { at: HOUR_MILESTONES[2], name: 'Star', icon: '⭐', line: 'Fifty hours. That is a real difference.' },
  { at: HOUR_MILESTONES[3], name: 'Champion', icon: '🏆', line: 'A hundred hours given. Thank you.' },
  { at: HOUR_MILESTONES[4], name: 'Legend', icon: '🚀', line: 'Few volunteers ever get here.' },
  { at: HOUR_MILESTONES[5], name: 'Heart of the club', icon: '❤️', line: 'Five hundred hours. You are the club.' },
]

/** The level reached for a number of minutes, and the one after it. */
export function levelFor(minutes) {
  const hours = (minutes || 0) / 60
  let index = 0
  LEVELS.forEach((level, i) => { if (hours >= level.at) index = i })
  const level = LEVELS[index]
  const next = LEVELS[index + 1] || null
  const progress = next ? Math.min(1, (hours - level.at) / (next.at - level.at)) : 1
  return { index, level, next, progress, toGoMinutes: next ? Math.max(0, next.at * 60 - (minutes || 0)) : 0 }
}

const DAY_MS = 86400000
const noon = day => Date.parse(`${day}T12:00:00Z`)
const isoDay = ms => new Date(ms).toISOString().slice(0, 10)

/** The Monday (London calendar) of the week a YYYY-MM-DD day falls in. */
export function weekStart(day) {
  const ms = noon(day)
  const weekday = (new Date(ms).getUTCDay() + 6) % 7 // Monday 0 … Sunday 6
  return isoDay(ms - weekday * DAY_MS)
}

/** Minutes and sessions for each of the last `weeks` weeks, oldest first. */
export function weeklyBuckets(entries = [], now = new Date(), weeks = 12) {
  const thisWeek = weekStart(dayInLondon(now))
  const buckets = []
  for (let i = weeks - 1; i >= 0; i--) {
    buckets.push({ start: isoDay(noon(thisWeek) - i * 7 * DAY_MS), minutes: 0, sessions: 0 })
  }
  const byStart = Object.fromEntries(buckets.map(b => [b.start, b]))
  entries.forEach(entry => {
    const bucket = byStart[weekStart(entry.day)]
    if (bucket) { bucket.minutes += entry.minutes; bucket.sessions += 1 }
  })
  return buckets
}

/**
 * Weeks in a row with at least one session on the register. A week with
 * nothing yet does not break the streak until it is over, so on a Monday the
 * streak from last week still shows.
 */
export function weekStreak(entries = [], now = new Date()) {
  const active = new Set(entries.filter(e => e.minutes > 0).map(e => weekStart(e.day)))
  let cursor = noon(weekStart(dayInLondon(now)))
  if (!active.has(isoDay(cursor))) cursor -= 7 * DAY_MS
  let streak = 0
  while (active.has(isoDay(cursor))) { streak += 1; cursor -= 7 * DAY_MS }
  return streak
}

/** The longest run of consecutive active weeks ever. */
export function bestStreak(entries = []) {
  const weeks = [...new Set(entries.filter(e => e.minutes > 0).map(e => weekStart(e.day)))].sort()
  let best = 0
  let run = 0
  let prev = null
  weeks.forEach(week => {
    run = prev && noon(week) - noon(prev) === 7 * DAY_MS ? run + 1 : 1
    best = Math.max(best, run)
    prev = week
  })
  return best
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The weekday they most often help on, or null with fewer than two sessions. */
export function favouriteDay(entries = []) {
  if (entries.length < 2) return null
  const counts = new Array(7).fill(0)
  entries.forEach(e => { counts[(new Date(noon(e.day)).getUTCDay() + 6) % 7] += 1 })
  const top = Math.max(...counts)
  return WEEKDAYS[counts.indexOf(top)]
}

/** The single longest stint on a register. */
export function longestStint(entries = []) {
  return entries.reduce((best, e) => (!best || e.minutes > best.minutes ? e : best), null)
}

// Playful ways to picture the total. Each picks a length most people know.
const COMPARISONS = [
  { icon: '📅', per: 7.5 * 60, one: 'full working day', many: 'full working days' },
  { icon: '🏃', per: 4.5 * 60, one: 'marathon, at a steady jog', many: 'marathons, at a steady jog' },
  { icon: '🚌', per: 9 * 60, one: 'coach ride from London to Edinburgh', many: 'coach rides from London to Edinburgh' },
]

/** "3 full working days", etc. Only those that come to at least one. */
export function comparisons(minutes) {
  return COMPARISONS
    .map(c => {
      const count = Math.floor(((minutes || 0) / c.per) * 10) / 10
      const shown = count >= 10 ? Math.floor(count) : count
      return { icon: c.icon, count: shown, label: shown === 1 ? c.one : c.many }
    })
    .filter(c => c.count >= 1)
}
