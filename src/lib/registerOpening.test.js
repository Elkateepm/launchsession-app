import {
  registerIsOpen, startsOnSignIn, canStartSession, openedSession, startSessionOnFirstSignIn,
  searchRegister, rowAction, enterTarget, undoPatch, bulkSignOutAllowed, collectorCheck,
} from './registerOpening'

const future = { id: 's1', session_date: '2099-01-01', start_time: '18:00', opened_at: null, closed_at: null }
const row = (first, last, status, extra = {}) => ({ child: { id: `${first}-${last}`, first_name: first, last_name: last, ...extra }, att: status ? { status } : null })

describe('register opening', () => {
  test('a register is open before its start time by default, and only closing shuts it', () => {
    expect(registerIsOpen(future)).toBe(true)
    expect(registerIsOpen({ ...future, opened_at: 'x' })).toBe(true)
    expect(registerIsOpen({ ...future, closed_at: 'x' })).toBe(false)
    expect(registerIsOpen(null)).toBe(false)
  })

  test('the first sign-in starts an unstarted, unclosed session only', () => {
    expect(startsOnSignIn(future)).toBe(true)
    expect(startsOnSignIn({ ...future, opened_at: 'x' })).toBe(false)
    expect(startsOnSignIn({ ...future, closed_at: 'x' })).toBe(false)
  })

  test('only staff, admins and owners may start a session by hand', () => {
    expect(['owner', 'admin', 'staff'].every(canStartSession)).toBe(true)
    expect(['manager', 'volunteer', undefined].some(canStartSession)).toBe(false)
  })

  test('openedSession keeps an early-open time and an existing opener', () => {
    const s = openedSession({ ...future, register_opened_at: 'early' }, 'now', 'u1')
    expect(s).toMatchObject({ opened_at: 'now', opened_by: 'u1', register_opened_at: 'early' })
    const started = { ...future, opened_at: 'before' }
    expect(openedSession(started, 'now', 'u1')).toBe(started)
  })
})

function fakeSupabase({ updateRow = null, selectRow = null, fail = false } = {}) {
  const calls = []
  const chain = (kind, payload) => {
    const q = { kind, payload, filters: [] }
    calls.push(q)
    const api = {
      eq: (k, v) => { q.filters.push(['eq', k, v]); return api },
      is: (k, v) => { q.filters.push(['is', k, v]); return api },
      select: () => api,
      maybeSingle: async () => { if (fail) throw new Error('offline'); return { data: kind === 'update' ? updateRow : selectRow, error: null } },
    }
    return api
  }
  return { calls, from: () => ({ update: p => chain('update', p), select: () => chain('select') }) }
}

describe('startSessionOnFirstSignIn', () => {
  test('staff write opened_at themselves, guarded so a started session is not restarted', async () => {
    const sb = fakeSupabase({ updateRow: { ...future, opened_at: 'db' } })
    const s = await startSessionOnFirstSignIn({ supabase: sb, session: future, orgId: 'o', userId: 'u', role: 'staff', nowIso: 'now' })
    expect(s.opened_at).toBe('db')
    expect(sb.calls[0].kind).toBe('update')
    expect(sb.calls[0].filters).toEqual(expect.arrayContaining([['eq', 'org_id', 'o'], ['is', 'opened_at', null], ['is', 'closed_at', null]]))
  })

  test('a volunteer only reads back what the database trigger did', async () => {
    const sb = fakeSupabase({ selectRow: { ...future, opened_at: 'trigger' } })
    const s = await startSessionOnFirstSignIn({ supabase: sb, session: future, orgId: 'o', userId: 'v', role: 'volunteer', nowIso: 'now' })
    expect(sb.calls.map(c => c.kind)).toEqual(['select'])
    expect(s.opened_at).toBe('trigger')
  })

  test('falls back to showing it started locally when the read fails or the trigger is not live', async () => {
    const offline = await startSessionOnFirstSignIn({ supabase: fakeSupabase({ fail: true }), session: future, orgId: 'o', userId: 'v', role: 'volunteer', nowIso: 'now' })
    expect(offline.opened_at).toBe('now')
    const noTrigger = await startSessionOnFirstSignIn({ supabase: fakeSupabase({ selectRow: future }), session: future, orgId: 'o', userId: 'v', role: 'volunteer', nowIso: 'now' })
    expect(noTrigger.opened_at).toBe('now')
  })

  test('does nothing for a session that already started', async () => {
    const sb = fakeSupabase()
    const started = { ...future, opened_at: 'x' }
    expect(await startSessionOnFirstSignIn({ supabase: sb, session: started, orgId: 'o', userId: 'u', role: 'staff' })).toBe(started)
    expect(sb.calls).toHaveLength(0)
  })
})

describe('register search', () => {
  const rows = [
    row('Amira', 'Khan', 'signed_out'),
    row('Amir', 'Ali', 'signed_in'),
    row('Sam', 'Amis', null),
    row('Leo', 'Brown', 'absent', { parent_name: 'Amina Brown' }),
  ]

  test('finds people in every list, still-to-arrive first', () => {
    expect(searchRegister(rows, 'ami').map(r => r.child.first_name)).toEqual(['Sam', 'Amir', 'Leo', 'Amira'])
  })

  test('every word must match, in any order', () => {
    expect(searchRegister(rows, 'khan amira').map(r => r.child.first_name)).toEqual(['Amira'])
    expect(searchRegister(rows, '  ')).toBe(rows)
  })

  test('one tap signs the expected in and the signed-in out, nothing for the rest', () => {
    expect(rows.map(r => rowAction(r.att))).toEqual([null, 'sign_out', 'sign_in', null])
  })

  test('Enter never chooses between people with the same name based on attendance', () => {
    const namesakes = [row('Jo', 'Smith', 'signed_out'), row('Jo', 'Smith', 'expected')]
    expect(enterTarget(namesakes, 'Jo')).toBeNull()
    expect(enterTarget(namesakes, 'Jo Smith')).toBeNull()
  })

  test('Enter acts on a single actionable match or an exact full name', () => {
    expect(enterTarget(rows, 'sam').child.first_name).toBe('Sam')
    expect(enterTarget(rows, 'amir ali').child.first_name).toBe('Amir')
    expect(enterTarget(rows, 'am')).toBe(null) // Sam and Amir both match
    expect(enterTarget(rows, 'amira')).toBe(null) // already signed out
    expect(enterTarget(rows, '')).toBe(null)
  })
})

describe('undo and bulk', () => {
  test('undo puts every sign-in field back, defaulting to expected', () => {
    expect(undoPatch({ status: 'expected' })).toEqual({ status: 'expected', signed_in_at: null, signed_in_by: null, signed_out_at: null, signed_out_by: null, absence_reason: null })
    expect(undoPatch({ status: 'signed_in', signed_in_at: 't', signed_in_by: 'u' })).toMatchObject({ status: 'signed_in', signed_in_at: 't', signed_in_by: 'u', signed_out_at: null })
    expect(undoPatch(null).status).toBe('expected')
  })

  test('bulk sign-out only where collection is not recorded', () => {
    expect(bulkSignOutAllowed({ collection_recording_required: false })).toBe(true)
    expect(bulkSignOutAllowed({ collection_recording_required: true })).toBe(false)
    expect(bulkSignOutAllowed({})).toBe(false)
  })
})

describe('collector check at sign-out', () => {
  const child = { first_name: 'Sam', parent_name: 'Jo Smith', collection_contacts: [{ name: 'Aunt  Rita', relationship: 'Aunt' }] }
  test('a listed contact or the parent is approved, whatever the case or spacing', () => {
    expect(collectorCheck(child, 'approved_adult', 'Aunt Rita · Aunt')).toBe('approved')
    expect(collectorCheck(child, 'parent_guardian', ' jo  smith ')).toBe('approved')
  })
  test('anyone else is flagged', () => {
    expect(collectorCheck(child, 'other', 'Dave')).toBe('not_listed')
  })
  test('nothing to check when leaving alone, on staff transport, or no name yet', () => {
    expect(collectorCheck(child, 'independent', 'x')).toBe(null)
    expect(collectorCheck(child, 'staff_transport', 'x')).toBe(null)
    expect(collectorCheck(child, 'approved_adult', '')).toBe(null)
  })
  test('says so when the child has no list at all', () => {
    expect(collectorCheck({ first_name: 'A' }, 'approved_adult', 'Dave')).toBe('no_list')
  })
})
