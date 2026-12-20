import { supabase } from '../../lib/supabase'
import { londonDayOffset, todayInLondon } from '../../lib/today'
import { isCancelled } from './todayModel'

const SESSION_COLUMNS = 'id,title,session_date,end_date,start_time,end_time,location,session_type,allow_walk_ins,status,cancelled_at,archived_at,opened_at,closed_at,description,max_capacity,colour,meeting_point,risk_assessment_required,venue_confirmation_required,prep_ticks'
const PLAN_COLUMNS = 'lead_staff_id,min_staff,bubbles,plan'
// Only the status fields the planning card needs. Emergency contacts and
// assessment contents stay in Risk Assessments.
const RISK_COLUMNS = 'session_id,risk_assessments!ras_assessment_org_fk(id,name,status,next_review_date,review_date,manager_approved_at,approval_required,archived)'
const safely = query => Promise.resolve(query).catch(() => ({ error: true }))

// The hub covers seven days, so attendance, staffing and broadcasts load
// for the whole week, not just today: readiness ("expected list started",
// "families messaged") is a week-ahead question. HR follow-ups no longer
// load here — office work lives in Office, not on the delivery page.
export async function loadTodayData(orgId, access) {
  const day = todayInLondon()
  const plans = access.schedule ? await safely(supabase.from('sessions').select(access.planner ? [SESSION_COLUMNS, PLAN_COLUMNS].join(',') : SESSION_COLUMNS)
    .eq('org_id', orgId).lte('session_date', londonDayOffset(6))
    .or(`session_date.gte.${day},end_date.gte.${day}`)
    .order('session_date').order('start_time')) : null
  const sessions = plans && !plans.error ? (plans.data || []).filter(s => !s.archived_at) : null
  const published = (sessions || []).filter(s => !isCancelled(s) && s.status !== 'draft')
  const ids = published.map(s => s.id)
  const empty = { data: [] }
  const [attendance, staff, broadcasts, risks] = await Promise.all([
    access.registers && sessions ? ids.length ? safely(supabase.from('attendance')
      .select('id,session_id,child_id,status,signed_in_at,signed_out_at').eq('org_id', orgId).in('session_id', ids)) : empty : null,
    access.planner && sessions ? ids.length ? safely(supabase.from('session_staff')
      .select('id,session_id,user_id,volunteer_id,signed_in_at,signed_out_at').eq('org_id', orgId).in('session_id', ids)) : empty : null,
    access.broadcasts && sessions ? ids.length ? safely(supabase.from('session_broadcasts')
      .select('id,session_id,audience,channel,status,emailed_count,recipient_count,failed_count,skipped_count,sent_at,last_sent_at,created_at').eq('org_id', orgId).in('session_id', ids).order('created_at')) : empty : null,
    access.risk && sessions ? ids.length ? safely(supabase.from('risk_assessment_sessions')
      .select(RISK_COLUMNS).eq('org_id', orgId).in('session_id', ids)) : empty : null,
  ])
  const staffRows = staff && !staff.error ? staff.data || [] : null
  // Names for the people on each session. Volunteers are profiles too;
  // older rows may carry an id no profile answers to, and those simply
  // stay a count rather than a wrong name.
  let staffNames = {}
  if (staffRows) {
    const personIds = [...new Set([...staffRows.map(r => r.user_id || r.volunteer_id),
      ...published.map(s => s.lead_staff_id)].filter(Boolean))]
    if (personIds.length) {
      const profiles = await safely(supabase.from('user_profiles').select('id,full_name').eq('org_id', orgId).in('id', personIds))
      if (profiles && !profiles.error) staffNames = Object.fromEntries((profiles.data || []).map(p => [p.id, p.full_name]).filter(([, name]) => name))
    }
  }
  return {
    day, sessions,
    attendance: attendance && !attendance.error ? attendance.data || [] : null,
    staff: staffRows,
    staffNames,
    broadcasts: broadcasts && !broadcasts.error ? broadcasts.data || [] : null,
    risks: risks && !risks.error ? risks.data || [] : null,
    errors: [plans?.error && 'schedule', attendance?.error && 'attendance', staff?.error && 'staffing', broadcasts?.error && 'messaging', risks?.error && 'risk assessments'].filter(Boolean),
  }
}
