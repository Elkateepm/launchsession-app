import { supabase } from './supabase'
import { loadHeadcount } from './headcount'
import { londonDate } from './sessionPhase'
import { sessionsThatRan } from '../components/forms/sessionFeedback'

// Page on demand so earlier dates stay reachable even for busy organisations.
export const SESSION_PAGE_SIZE = 50

export async function reportSessionPage(orgId, { search, date, offset }) {
  let query = supabase.from('sessions')
    .select('id, title, session_date, start_time, end_time, end_date, session_type, status, cancelled_at, closed_at, location')
    .eq('org_id', orgId).lte('session_date', londonDate())
  if (date) query = query.eq('session_date', date)
  if (search) query = query.ilike('title', `%${search.replace(/[\\%_]/g, '\\$&')}%`)
  const { data, error } = await query.order('session_date', { ascending: false })
    .order('start_time', { ascending: false }).order('id').range(offset, offset + SESSION_PAGE_SIZE)
  if (error) throw error
  return { rows: sessionsThatRan(data.slice(0, SESSION_PAGE_SIZE)), more: data.length > SESSION_PAGE_SIZE }
}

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
    return res.error ? { data: null, count: 0, unavailable: true } : res
  } catch { return { data: null, count: 0, unavailable: true } }
}

export async function loadSessionReport(orgId, sessionId) {
  const [sess, att] = await Promise.all([
    supabase.from('sessions').select('*').eq('org_id', orgId).eq('id', sessionId).single(),
    supabase.from('attendance').select('child_id, status, signed_in_at, signed_out_at, absence_reason, children(first_name, last_name)')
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
    optional(supabase.from('form_submissions').select('id, session_id, form_id, linked_child_id, data, submitted_name, created_at').eq('org_id', orgId).eq('session_id', sessionId).order('created_at')),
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
    formIds.length ? optional(supabase.from('org_forms').select('id, name, purpose, fields, updates_child, creates_record').eq('org_id', orgId).in('id', formIds)) : { data: [] },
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
    feedbackUnavailable: !subs.data || !forms.data,
    reflectionUnavailable: !!refl.unavailable,
    actions: actionRows,
    outcomes: (outcomes.data || []).map(r => r.area).filter(Boolean),
    submissions: subs.data || [],
    forms: forms.data || [],
    injuries: injuries.count || 0,
    concerns: concerns.count || 0,
    generatedAt: new Date().toISOString(),
  }
}
