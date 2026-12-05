// Walk-ins: someone turns up who is not on the register. Adding one is a
// single step -- a name and Add -- and they are signed in. Their record is
// marked is_walk_in + profile_incomplete, so contact details are asked for
// later from their profile rather than at a busy door.

// "Alex Van Dyke" -> { first_name: 'Alex', last_name: 'Van Dyke' }
export function splitName(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  return { first_name: words[0] || '', last_name: words.slice(1).join(' ') }
}

const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')

// People already on file with exactly this full name. One match is signed in
// instead of making a duplicate record; more than one has to be chosen.
export function exactNameMatches(people, name) {
  const q = norm(name)
  if (!q) return []
  return (people || []).filter(p => norm(`${p.first_name || ''} ${p.last_name || ''}`) === q)
}

// The new record. Same columns the old multi-step form wrote, minus the
// emergency contact it asked for up front.
export function walkInRecord(orgId, name) {
  const { first_name, last_name } = splitName(name)
  return {
    org_id: orgId, first_name, last_name,
    emergency_contact_name: null, emergency_contact_phone: null,
    is_walk_in: true, profile_incomplete: true, active: true,
  }
}
