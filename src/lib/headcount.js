import { supabase } from './supabase'
import { EMPTY, fromRow } from './headcountRules'

export * from './headcountRules'

// Headcounts at the door: how many came, split into new and returning,
// without names (migration 20261209120000_session_headcounts.sql).
//
// Some sessions count people in rather than signing each one in by name.
// The count sits beside the register: anyone signed in by name is counted
// there, and must not be tapped here as well. "New" means here for the first
// time, as the young person says at the door.
//
// Before the table exists (or for someone who cannot read registers) every
// read comes back as "no headcount", never an error: the rest of the screen
// must keep working.

// ─── Reading ─────────────────────────────────────────────────────

/** One session's headcount. */
export async function loadHeadcount(orgId, sessionId) {
  try {
    const { data, error } = await supabase.from('session_headcounts')
      .select('session_id, new_count, returning_count, corrected_at').eq('org_id', orgId).eq('session_id', sessionId).maybeSingle()
    if (error) return { ...EMPTY }
    return fromRow(data)
  } catch { return { ...EMPTY } }
}

/** Headcounts for many sessions: { [sessionId]: { new, returning } }. */
export async function loadHeadcounts(orgId, sessionIds) {
  if (!sessionIds?.length) return {}
  try {
    const { data, error } = await supabase.from('session_headcounts')
      .select('session_id, new_count, returning_count').eq('org_id', orgId).in('session_id', sessionIds)
    if (error) return {}
    return Object.fromEntries((data || []).map(r => [r.session_id, fromRow(r)]))
  } catch { return {} }
}

// ─── Writing ─────────────────────────────────────────────────────

const friendly = e => e?.code === '55000' ? 'The register is closed. Correct the headcount from the session card instead.'
  : e?.code === '40001' ? 'The headcount changed on another device. Nothing was saved. Check the numbers and try again.'
  : e?.code === '42501' ? 'That did not save. Your access does not let you change this headcount, or your organisation is read-only.'
  : e?.code === '42883' || e?.code === 'PGRST202' ? 'Headcounts are not switched on yet. Try again later.'
  : 'That did not save. Check your connection and try again.'

/** A tap at the door: one person more (or fewer) of one kind. */
export async function tally(sessionId, kind, delta) {
  const { data, error } = await supabase.rpc('tally_session_headcount', {
    p_session: sessionId, p_new: kind === 'new' ? delta : 0, p_returning: kind === 'returning' ? delta : 0,
  })
  if (error) return { error: { message: friendly(error) } }
  return { headcount: fromRow(Array.isArray(data) ? data[0] : data) }
}

/** After the session: set both counts, from the counts that were shown. */
export async function correctHeadcount(sessionId, next, was) {
  const { data, error } = await supabase.rpc('correct_session_headcount', {
    p_session: sessionId, p_new: next.new, p_returning: next.returning,
    p_was_new: was?.new || 0, p_was_returning: was?.returning || 0,
  })
  if (error) return { error: { message: friendly(error) } }
  return { headcount: fromRow(Array.isArray(data) ? data[0] : data) }
}
