// Reads a volunteer application the way an experienced coordinator would and
// says, in one line, whether it is ready to approve, and why. Pure functions,
// so every rule is tested; the screens only draw what this returns.
import { dbsInfo } from './volunteerDbs'
import { daysBetween, sessionsBetween, sessionCover } from './volunteerAttention'

/** Age in whole years on `today` (YYYY-MM-DD), or null. */
export function ageOn(dob, today) {
  if (!dob || !today) return null
  const [y, m, d] = String(dob).slice(0, 10).split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  if (!y) return null
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
}

/** "just now", "3 hours ago", "yesterday", "4 days ago". */
export function appliedAgo(iso, now = new Date()) {
  if (!iso) return ''
  const mins = Math.max(0, Math.round((now - new Date(iso)) / 60000))
  if (mins < 2) return 'just now'
  if (mins < 60) return `${mins} minutes ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}

// When a session runs, in the words the sign-up form uses for availability.
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function sessionSlot(session) {
  const dow = new Date(`${session.session_date}T12:00:00Z`).getUTCDay()
  if (dow === 0 || dow === 6) return 'Weekends'
  const hour = Number(String(session.start_time || '').slice(0, 2))
  if (Number.isNaN(hour) || !session.start_time) return null
  if (hour < 12) return 'Weekday mornings'
  if (hour < 17) return 'Weekday afternoons'
  return 'Weekday evenings'
}

/**
 * Sessions in the next fortnight that are short of volunteers and fall in a
 * time the applicant said they are free. Shortest first.
 */
export function sessionsTheyCouldFill(app, { today, sessions = [], sessionStaff = [] }) {
  const free = new Set(app?.availability || [])
  if (!free.size || !today) return []
  return sessionsBetween(sessions, today, 14)
    .map(s => ({ session: s, cover: sessionCover(s, sessionStaff), slot: sessionSlot(s) }))
    .filter(x => x.cover.state === 'short' && x.slot && free.has(x.slot))
    .sort((a, b) => b.cover.short - a.cover.short)
}

const dayName = (date, today) => {
  const d = daysBetween(today, date)
  if (d === 0) return 'today'
  if (d === 1) return 'tomorrow'
  return WEEKDAY[new Date(`${date}T12:00:00Z`).getUTCDay()]
}

/**
 * The review of one application.
 *
 * verdict 'ready' : vetting on file and nothing to sort first
 *         'check' : fine to approve, with things to follow up (named)
 *         'hold'  : look before approving (already on the team, vetting
 *                   expired, no way to invite them)
 *
 * Each point is { tone: 'ok' | 'warn' | 'stop', text }.
 */
export function reviewApplication(app, {
  today, now = new Date(), scheme = 'DBS', teamEmails = new Set(), sessions = [], sessionStaff = [],
} = {}) {
  const points = []
  const first = (app?.first_name || '').trim() || 'They'
  const email = (app?.email || '').trim().toLowerCase()

  // Already one of theirs?
  if (email && teamEmails.has(email)) {
    points.push({ tone: 'stop', key: 'duplicate', text: `${email} is already on your team or invited. This may be a second application.` })
  }

  // Can they be invited at all? The invite goes by email.
  if (!email) {
    points.push({ tone: 'stop', key: 'no-email', text: `No email address, so no invite can be sent. You can still add them to the directory${app?.phone ? ` and ring ${app.phone} for one` : ''}.` })
  } else if (app?.email_verified === false) {
    points.push({ tone: 'warn', key: 'unverified', text: 'They haven\'t confirmed their email yet. Check the address is right before inviting.' })
  }

  // Vetting.
  const vet = dbsInfo(app)
  const year = Number(today?.slice(0, 4))
  const expired = (app?.dbs_expiry && today && app.dbs_expiry < today)
    || (app?.dbs_expiry_year && year && app.dbs_expiry_year < year)
  if (expired) {
    points.push({ tone: 'stop', key: 'vetting', text: `Their ${scheme} certificate has expired. They need a new check.` })
  } else if (vet === 'on_file') {
    points.push({ tone: 'ok', key: 'vetting', text: app.dbs_certificate_path ? `${scheme} certificate photo on file. Check it matches before their first session.` : `${scheme} number given (${app.dbs_number}).` })
  } else if (vet === 'said_yes') {
    points.push({ tone: 'warn', key: 'vetting', text: `Says they have a ${scheme} check but gave no number or photo. Ask to see it.` })
  } else if (vet === 'in_progress') {
    points.push({ tone: 'warn', key: 'vetting', text: `${scheme} check in progress. Keep them supervised until it comes through.` })
  } else {
    points.push({ tone: 'warn', key: 'vetting', text: `No ${scheme} check yet. Start one before they work unsupervised with young people.` })
  }

  // Under 18.
  const age = ageOn(app?.dob, today)
  // Their age today decides it; the flag saved at sign-up is only a fallback,
  // since a 17-year-old who applied months ago may be 18 now.
  if (age !== null ? age < 18 : app?.junior_volunteer) {
    points.push({ tone: 'warn', key: 'junior', text: `${age !== null ? `Aged ${age}` : 'Under 18'}: a junior volunteer. Pair them with an adult and get a parent's OK.` })
  }

  // What they bring, and where they would help soonest.
  const skills = app?.skills || []
  if (skills.length) points.push({ tone: 'ok', key: 'skills', text: `Brings ${skills.join(', ')}.` })
  const fills = sessionsTheyCouldFill(app, { today, sessions, sessionStaff })
  if (fills.length) {
    const top = fills[0]
    points.push({
      tone: 'ok', key: 'fills',
      text: `Free ${top.slot.toLowerCase()}: ${top.session.title} ${dayName(top.session.session_date, today)} is ${top.cover.short} short${fills.length > 1 ? `, and ${fills.length - 1} more session${fills.length === 2 ? '' : 's'} need them` : ''}.`,
      sessionId: top.session.id,
    })
  }

  // How long they have waited.
  const waited = daysBetween(app?.submitted_at || app?.created_at, today) ?? 0
  if (waited >= 3) points.push({ tone: 'warn', key: 'waiting', text: `Waiting ${waited} days. People lose interest after a week without a reply.` })

  const stops = points.filter(p => p.tone === 'stop')
  const warns = points.filter(p => p.tone === 'warn')
  let verdict, headline
  if (stops.length) {
    verdict = 'hold'
    headline = stops[0].key === 'duplicate' ? 'Check before approving: they may already be on your team'
      : stops[0].key === 'no-email' ? 'Add to the directory, then get an email to invite them'
      : `Check before approving: ${scheme} expired`
  } else if (vet === 'on_file' && !warns.some(w => w.key !== 'waiting')) {
    verdict = 'ready'
    headline = fills.length ? `Ready to approve, and could help at ${fills[0].session.title}` : 'Ready to approve'
  } else {
    verdict = 'check'
    const vetWarn = warns.find(w => w.key === 'vetting')
    headline = vetWarn ? `Fine to approve, with a ${scheme} check to follow` : `Fine to approve, with ${warns.length === 1 ? 'one thing' : `${warns.length} things`} to sort`
  }

  return {
    verdict, headline, points,
    name: `${(app?.first_name || '').trim()} ${(app?.last_name || '').trim()}`.trim() || 'Someone',
    first, age, waited,
    ago: appliedAgo(app?.submitted_at || app?.created_at, now),
    fills,
  }
}

const RANK = { ready: 0, check: 1, hold: 2 }

/** Newest first, so the one that just arrived is on top. */
export function newestFirst(apps = []) {
  return [...apps].sort((a, b) => String(b.submitted_at || b.created_at || '').localeCompare(String(a.submitted_at || a.created_at || '')))
}

export const verdictRank = v => RANK[v] ?? 9

// Which applications this person has already looked at, on this device, so a
// new one stands out until it has been opened.
const seenKey = orgId => `ls_vol_apps_seen_${orgId}`
export function readSeen(orgId, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  try { return new Set(JSON.parse(storage?.getItem(seenKey(orgId)) || '[]')) } catch (e) { return new Set() }
}
export function markSeen(orgId, ids, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  const seen = readSeen(orgId, storage)
  for (const id of ids) seen.add(id)
  try { storage?.setItem(seenKey(orgId), JSON.stringify([...seen].slice(-300))) } catch (e) { /* private mode */ }
  return seen
}
