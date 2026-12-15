// One way to count a session's register, used by Home and the Sessions page.
//
// The two pages used to count on their own and disagreed: on 9 Dec 2026 the
// same live session read "4 of 4 signed in" on Sessions and "20 signed in" on
// Home. The rules were the same; the rows were not. Sessions read every
// attendance row for the organisation in one request, and the API stops at
// 1,000 rows, so a busy organisation (Livity had 1,890) got an arbitrary slice
// and today's session came back with 4 of its 20 rows. Everything here reads
// the whole register and counts it one way.
//
// The words, as the register uses them:
//   on site   status 'signed_in'
//   gone home status 'signed_out'
//   attended  on site + gone home: everyone who came ("signed in" on the cards)
//   absent    status 'absent'
//   expected  anything else, including no status: not marked yet
//   total     every row on the register ("booked")

/** Not marked yet. A row with no status counts here, as the register lists it. */
export const isExpectedStatus = status => !status || status === 'expected'
/** Came to the session, whether still here or gone home. */
export const isAttendedStatus = status => status === 'signed_in' || status === 'signed_out'

const empty = () => ({ total: 0, onSite: 0, signedOut: 0, attended: 0, absent: 0, expected: 0, signedIn: 0 })

/** Counts for one session's register rows. `signedIn` is `attended`, the number the cards show. */
export function countRegister(rows) {
  const c = empty()
  for (const r of rows || []) add(c, r.status)
  return c
}

function add(c, status) {
  c.total += 1
  if (status === 'signed_in') { c.onSite += 1; c.attended += 1 }
  else if (status === 'signed_out') { c.signedOut += 1; c.attended += 1 }
  else if (status === 'absent') c.absent += 1
  else c.expected += 1
  c.signedIn = c.attended
}

/** Counts per session id from attendance rows for many sessions. */
export function countsBySession(rows) {
  const out = {}
  for (const r of rows || []) add(out[r.session_id] || (out[r.session_id] = empty()), r.status)
  return out
}

/** The counts for one session, zeros when nobody is on its register. */
export const countsFor = (counts, sessionId) => (counts && counts[sessionId]) || empty()

/**
 * A day's totals: the sum of that day's sessions, so the summary always adds
 * up to the cards under it. Someone booked on two sessions is two places.
 * Cancelled sessions are left out. `staff` is people, each counted once,
 * since one person on two sessions is still one person on the team.
 */
export function dayTotals(sessions, counts, staffBySession, day) {
  const ids = (sessions || []).filter(s => s.session_date === day && !s.cancelled_at).map(s => s.id)
  const sum = key => ids.reduce((n, id) => n + countsFor(counts, id)[key], 0)
  const staff = new Set(ids.flatMap(id => ((staffBySession || {})[id] || []).map(p => p.id)).filter(Boolean))
  return { sessions: ids.length, booked: sum('total'), attended: sum('attended'), onSite: sum('onSite'), absent: sum('absent'), expected: sum('expected'), staff: staff.size }
}

/**
 * Register states for today's sessions at `now`:
 *   live    started, not ended, register not closed
 *   overdue ended, register not closed (Close today's registers)
 *   closed  register closed
 * `endsAt` and `startsAt` turn a session into a Date (or null).
 */
export function registerStates(sessions, now, { startsAt, endsAt }) {
  const live = [], overdue = [], closed = [], upcoming = []
  for (const s of sessions || []) {
    if (s.cancelled_at) continue
    if (s.closed_at) { closed.push(s); continue }
    const end = endsAt(s)
    if (end && end <= now) { overdue.push(s); continue }
    const start = startsAt(s)
    if (start && start <= now) live.push(s)
    else upcoming.push(s)
  }
  return { live, overdue, closed, upcoming }
}

const PAGE = 1000
const IDS_PER_REQUEST = 150

/**
 * Every attendance row for these sessions, read in pages so the API's
 * 1,000-row cap never cuts a register short. `columns` must include
 * session_id. Returns { data, error }.
 */
export async function loadRegisterRows(supabase, orgId, sessionIds, columns = 'session_id, child_id, status') {
  const ids = Array.from(new Set((sessionIds || []).filter(Boolean)))
  const data = []
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
    const chunk = ids.slice(i, i + IDS_PER_REQUEST)
    for (let start = 0; ; start += PAGE) {
      let q = supabase.from('attendance').select(columns)
      if (orgId) q = q.eq('org_id', orgId)
      const { data: rows, error } = await q.in('session_id', chunk).order('id').range(start, start + PAGE - 1)
      if (error) return { data, error }
      data.push(...(rows || []))
      if (!rows || rows.length < PAGE) break
    }
  }
  return { data, error: null }
}
