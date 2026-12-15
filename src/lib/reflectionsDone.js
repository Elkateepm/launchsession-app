// "Mark all as done" for outstanding reflections (owners and admins).
//
// It stamps sessions.reflection_marked_done_at and nothing else, so reports,
// which count reflection_required and the reflections actually written, do
// not change. Only the to-do lists (Home's reflections to write, Post session
// review, Sessions > Follow-up) read the stamp. The database picks which
// sessions to mark (mark_reflections_done), so a long list cut short by the
// API's 1,000-row cap is still marked in full.

/** Marked done without a reflection: the to-do lists leave it out. */
export const reflectionMarkedDone = session => !!session?.reflection_marked_done_at

/** Who may mark them all done. */
export const canMarkReflectionsDone = role => role === 'owner' || role === 'admin'

/**
 * Marks every finished session still owed a reflection as done.
 * Resolves to { count, markedAt } or throws with a message for the person.
 */
export async function markAllReflectionsDone(supabase, orgId) {
  const { data, error } = await supabase.rpc('mark_reflections_done', { p_org: orgId })
  if (error) {
    if (String(error.message || '').includes('ORG_BILLING_LOCKED')) throw new Error('Your plan has ended, so nothing can be changed. Choose a plan in Settings > Billing.')
    throw new Error('Reflections could not be marked as done. Check your connection and try again.')
  }
  return { count: Number(data) || 0, markedAt: new Date().toISOString() }
}

/** The same sessions marked locally, so lists update without a reload. */
export function withReflectionsMarked(sessions, ids, markedAt) {
  const set = new Set(ids)
  return (sessions || []).map(s => (set.has(s.id) && !s.reflection_marked_done_at ? { ...s, reflection_marked_done_at: markedAt } : s))
}
