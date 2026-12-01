// The register is a sign-in/sign-out window that is open from the moment a
// session exists until a staff member closes it. It used to stay shut until
// 30 minutes before the start, so a trip meeting at 7am or a group that
// arrived early could not be signed in without someone finding "Open register
// early". Now it is open by default, and the first person signed in starts
// the session (opened_at) -- in the database too, from migration
// 20261201150000_register_first_sign_in_opens, so a volunteer's first
// sign-in counts even though volunteers may not change sessions.

// Open for arrivals: everything except a closed register.
export function registerIsOpen(session) {
  return !!session && !session.closed_at
}

// Whether signing someone in now should start the session.
export function startsOnSignIn(session) {
  return !!session && !session.opened_at && !session.closed_at
}

// Who may start a session by hand (the database's assert_session_planner).
export function canStartSession(role) {
  return ['admin', 'owner', 'staff'].includes(role)
}

// The session as it is once the first sign-in has started it. Values already
// set win: the database keeps the earliest opened_at / register_opened_at.
export function openedSession(session, nowIso, userId) {
  if (!startsOnSignIn(session)) return session
  return { ...session, opened_at: nowIso, opened_by: session.opened_by || userId || null, register_opened_at: session.register_opened_at || nowIso }
}

// Starts the session after its first sign-in. The database trigger does this
// for everyone once the migration is live; staff also write it themselves so
// it works before then. Returns the session to show (never throws).
export async function startSessionOnFirstSignIn({ supabase, session, orgId, userId, role, nowIso = new Date().toISOString() }) {
  if (!startsOnSignIn(session)) return session
  const local = openedSession(session, nowIso, userId)
  try {
    if (canStartSession(role)) {
      const { data } = await supabase.from('sessions')
        .update({ opened_at: nowIso, opened_by: userId, register_opened_at: session.register_opened_at || nowIso })
        .eq('org_id', orgId).eq('id', session.id).is('closed_at', null).is('opened_at', null)
        .select('*').maybeSingle()
      if (data) return data
    }
    // Already started by the trigger (or by someone else): read what it says.
    const { data } = await supabase.from('sessions').select('*').eq('org_id', orgId).eq('id', session.id).maybeSingle()
    return data && data.opened_at ? data : local
  } catch (e) {
    return local
  }
}

const STATUS_ORDER = { expected: 0, signed_in: 1, absent: 2, signed_out: 3 }
export const statusOf = att => (att?.status && att.status in STATUS_ORDER ? att.status : 'expected')

function nameOf(child) {
  return `${child?.first_name || ''} ${child?.last_name || ''}`.trim().toLowerCase()
}

// Search finds a person whatever list they are in, so at the door you type a
// name and get their button straight away instead of guessing the tab.
// Rows are { child, att }. Matches every word in the query against name,
// preferred name and parent name; people still to arrive come first.
export function searchRegister(rows, query) {
  const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return rows
  return rows
    .filter(({ child }) => {
      const hay = `${nameOf(child)} ${(child?.preferred_name || '').toLowerCase()} ${(child?.parent_name || '').toLowerCase()}`
      return words.every(w => hay.includes(w))
    })
    .sort((a, b) => {
      const s = STATUS_ORDER[statusOf(a.att)] - STATUS_ORDER[statusOf(b.att)]
      if (s) return s
      const q = words.join(' ')
      const aw = nameOf(a.child).startsWith(q) ? 0 : 1
      const bw = nameOf(b.child).startsWith(q) ? 0 : 1
      return aw - bw || nameOf(a.child).localeCompare(nameOf(b.child))
    })
}

// What one tap does for this row while the register is open.
export function rowAction(att) {
  const s = statusOf(att)
  if (s === 'expected') return 'sign_in'
  if (s === 'signed_in') return 'sign_out'
  return null
}

// Enter in the search box acts on the person when the search has narrowed to
// one person who can be signed in or out, or the query is someone's full name.
export function enterTarget(rows, query) {
  const q = String(query || '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (!q) return null
  const matches = searchRegister(rows, q).filter(r => rowAction(r.att))
  if (matches.length === 1) return matches[0]
  const exact = matches.filter(r => nameOf(r.child) === q)
  return exact.length === 1 ? exact[0] : null
}

// The attendance fields an undo puts back.
export const UNDO_FIELDS = ['status', 'signed_in_at', 'signed_in_by', 'signed_out_at', 'signed_out_by', 'absence_reason']
export function undoPatch(previous) {
  const patch = {}
  UNDO_FIELDS.forEach(k => { patch[k] = previous?.[k] ?? null })
  if (!patch.status) patch.status = 'expected'
  return patch
}

// Bulk sign-out skips the collection questions, so it is only offered where
// the organisation does not record who collects (collection_recording_required
// false) -- otherwise each departure goes through the sign-out sheet.
export function bulkSignOutAllowed(org) {
  return org?.collection_recording_required === false
}

// Sign-out check: is the person collecting on this child's list? Compares the
// name typed or picked against collection_contacts and the parent's name,
// ignoring case, spacing and a " · relationship" suffix. Returns null when
// there is nothing to check (no name, leaving alone, staff transport).
const norm = v => String(v || '').split('·')[0].trim().toLowerCase().replace(/\s+/g, ' ')
export function collectorCheck(child, collectionType, collectedBy) {
  if (!collectedBy || !String(collectedBy).trim()) return null
  if (['independent', 'staff_transport'].includes(collectionType)) return null
  const name = norm(collectedBy)
  const listed = [...(child?.collection_contacts || []).map(c => c?.name), child?.parent_name].map(norm).filter(Boolean)
  if (!listed.length) return 'no_list'
  return listed.includes(name) ? 'approved' : 'not_listed'
}
