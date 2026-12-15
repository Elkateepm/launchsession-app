import { londonDate } from '../../lib/sessionPhase'

export const UNGROUPED = '__ungrouped__'
const normalise = value => String(value || '').trim().toLowerCase()

export function groupFor(person, groups) {
  return groups.find(group => normalise(group.label) === normalise(person.group_name)) || null
}

export function ageOnDate(dob, today = londonDate()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dob || '').slice(0, 10))) return null
  const [year, month, day] = dob.slice(0, 10).split('-').map(Number)
  const [nowYear, nowMonth, nowDay] = today.split('-').map(Number)
  const age = nowYear - year - (nowMonth < month || (nowMonth === month && nowDay < day) ? 1 : 0)
  return age >= 0 && age < 120 ? age : null
}

// Which list the page shows:
//  - 'register': the chosen session's register
//  - 'today': everyone on any of today's registers, once each
//  - 'everyone', 'adults' (18 and over), 'under18': the directory, by age
//    today. People with no date of birth are in neither age list.
export const SCOPES = ['register', 'today', 'everyone', 'adults', 'under18']
export const isDirectoryScope = scope => scope === 'everyone' || scope === 'adults' || scope === 'under18'

// Someone on two registers today shows the status that says most about
// where they are now.
const STATUS_RANK = { signed_in: 5, signed_out: 4, expected: 3, unmarked: 2, absent: 1 }

export function ageBand(person, today = londonDate()) {
  // Without access to the date of birth the database still gives the age.
  const age = ageOnDate(person.date_of_birth, today) ?? (Number.isInteger(person.age_years) ? person.age_years : null)
  return age === null ? null : age >= 18 ? 'adults' : 'under18'
}

// Attendance from a previous selection can still be in the hook while a new
// request resolves. Only rows belonging to the selected session count for
// that register; today's view takes rows from today's sessions only.
export function registerView({ people, attendance, sessionId, directory, scope, todayAttendance = [], todaySessionIds = [], groups, search = '', group = 'all', filter = 'all', today = londonDate() }) {
  const view = scope || (directory || !sessionId ? 'everyone' : 'register')
  const records = new Map(attendance.filter(row => sessionId && row.session_id === sessionId).map(row => [row.child_id, row]))
  const todayIds = new Set(todaySessionIds)
  const todayRecords = new Map()
  for (const row of todayAttendance) {
    if (!todayIds.has(row.session_id)) continue
    const had = todayRecords.get(row.child_id)
    if (!had || (STATUS_RANK[row.status] || 0) > (STATUS_RANK[had.status] || 0)) todayRecords.set(row.child_id, row)
  }
  const roster = people.filter(person => records.has(person.id))
  const onToday = people.filter(person => todayRecords.has(person.id))
  const source = view === 'register' && sessionId ? roster
    : view === 'today' ? onToday
      : view === 'adults' || view === 'under18' ? people.filter(person => ageBand(person, today) === view)
        : people
  const active = view === 'today' ? todayRecords : records
  const statusOf = id => active.get(id)?.status || 'unmarked'
  const alerts = person => !!(person.allergies || person.medical_notes || person.has_epipen)
  const sessionStatus = id => records.get(id)?.status || 'unmarked'
  const counts = {
    total: roster.length,
    signed_in: roster.filter(person => sessionStatus(person.id) === 'signed_in').length,
    expected: roster.filter(person => ['expected', 'unmarked'].includes(sessionStatus(person.id))).length,
    signed_out: roster.filter(person => sessionStatus(person.id) === 'signed_out').length,
    absent: roster.filter(person => sessionStatus(person.id) === 'absent').length,
  }
  const scopeCounts = {
    register: roster.length,
    today: onToday.length,
    everyone: people.length,
    adults: people.filter(person => ageBand(person, today) === 'adults').length,
    under18: people.filter(person => ageBand(person, today) === 'under18').length,
  }
  const query = normalise(search)
  const visible = source.filter(person => {
    const personGroup = groupFor(person, groups)
    const matchesGroup = group === 'all' || (group === UNGROUPED ? !personGroup : normalise(personGroup?.label) === normalise(group))
    const matchesFilter = filter === 'all' || (filter === 'alerts' ? alerts(person) : filter === 'expected' ? ['expected', 'unmarked'].includes(statusOf(person.id)) : statusOf(person.id) === filter)
    return matchesGroup && matchesFilter && normalise(`${person.first_name || ''} ${person.last_name || ''}`).includes(query)
  }).sort((a, b) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`, 'en-GB'))
  return { scope: view, records, roster, source, visible, counts, scopeCounts, statusOf, sessionOf: id => active.get(id)?.session_id || null, alertCount: source.filter(alerts).length }
}
