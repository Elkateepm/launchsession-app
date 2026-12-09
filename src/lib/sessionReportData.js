import { supabase } from './supabase'
import { loadHeadcount } from './headcount'

// Reads everything the one-session report needs. Each read is scoped to the
// organisation as well as the session, and RLS still decides what comes back:
// someone who cannot see safeguarding gets a zero there, not an error.
//
// Only the core reads (the session and its register) can fail the report.
// The rest are optional: a missing feedback table makes the report shorter,
// not missing.

const optional = async query => {
  try {
    const res = await query
    return res.error ? { data: null, count: 0 } : res
  } catch { return { data: null, count: 0 } }
}

export async function loadSessionReport(orgId, sessionId) {
  const [sess, att] = await Promise.all([
    supabase.from('sessions').select('*').eq('org_id', orgId).eq('id', sessionId).single(),
    supabase.from('attendance').select('status, signed_in_at, signed_out_at, absence_reason, children(first_name, last_name)')
      .eq('org_id', orgId).eq('session_id', sessionId),
  ])
  if (sess.error || !sess.data) throw new Error('This session could not be found.')
  if (att.error) throw new Error('The register for this session could not be read.')
  const session = sess.data

  const [staff, refl, actions, outcomes, subs, injuries, concerns, project, headcount] = await Promise.all([
    optional(supabase.from('session_staff').select('user_id, volunteer_id, role, attended').eq('org_id', orgId).eq('session_id', sessionId)),
    optional(supabase.from('session_reflections').select('*').eq('org_id', orgId).eq('session_id', sessionId).maybeSingle()),
    optional(supabase.from('session_follow_up_actions').select('*').eq('org_id', orgId).eq('session_id', sessionId).order('due_date')),
    optional(supabase.from('session_outcomes').select('area').eq('org_id', orgId).eq('session_id', sessionId)),
    optional(supabase.from('form_submissions').select('id, form_id, data, submitted_name, created_at').eq('org_id', orgId).eq('session_id', sessionId).order('created_at')),
    optional(supabase.from('child_injuries').select('id', { count: 'exact', head: true }).eq('org_id', orgId).eq('session_id', sessionId)),
    optional(supabase.from('cause_for_concern').select('id', { count: 'exact', head: true }).eq('org_id', orgId).eq('session_id', sessionId)),
    session.project_id
      ? optional(supabase.from('projects').select('id, name').eq('org_id', orgId).eq('id', session.project_id).maybeSingle())
      : { data: null },
    loadHeadcount(orgId, sessionId),
  ])

  const staffRows = staff.data || []
  const actionRows = actions.data || []
  const userIds = [...new Set([session.lead_staff_id, ...staffRows.map(r => r.user_id), ...actionRows.map(a => a.owner_id)].filter(Boolean))]
  const volIds = [...new Set(staffRows.map(r => r.volunteer_id).filter(Boolean))]
  const formIds = [...new Set((subs.data || []).map(s => s.form_id).filter(Boolean))]

  const [people, volunteers, forms] = await Promise.all([
    userIds.length ? optional(supabase.from('user_profiles').select('id, full_name').eq('org_id', orgId).in('id', userIds)) : { data: [] },
    volIds.length ? optional(supabase.from('volunteers').select('id, first_name, last_name').eq('org_id', orgId).in('id', volIds)) : { data: [] },
    formIds.length ? optional(supabase.from('org_forms').select('id, name, purpose, fields').eq('org_id', orgId).in('id', formIds)) : { data: [] },
  ])

  return {
    session,
    project: project.data || null,
    attendance: att.data || [],
    headcount,
    staff: staffRows,
    people: people.data || [],
    volunteers: volunteers.data || [],
    reflection: refl.data || null,
    actions: actionRows,
    outcomes: (outcomes.data || []).map(r => r.area).filter(Boolean),
    submissions: subs.data || [],
    forms: forms.data || [],
    injuries: injuries.count || 0,
    concerns: concerns.count || 0,
    generatedAt: new Date().toISOString(),
  }
}
