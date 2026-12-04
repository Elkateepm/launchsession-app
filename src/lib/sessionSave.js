// Reading and writing the parts of a session that live in their own tables:
// staff, the register, volunteer roles, forms, outcomes, risk assessment.

import { supabase } from './supabase'
import { addedByName, changedColumns, difference, expectedIds, sessionColumns, withDate } from './sessionForm'

/**
 * Everything attached to a session, in the form's own shape. Throws if any of
 * it cannot be read: an empty answer would look like someone cleared it.
 */
export async function loadSessionParts(session, children) {
  const of = (table, columns) => supabase.from(table).select(columns).eq('session_id', session.id)
  const results = await Promise.all([
    of('session_staff', 'user_id, role, volunteer_id'), of('attendance', 'child_id'),
    of('session_volunteer_slots', 'id, role, spaces_required'), of('session_forms', 'form_id'),
    of('session_outcomes', 'area'), of('risk_assessment_sessions', 'assessment_id'),
  ])
  const failed = results.find(r => r.error)
  if (failed) throw failed.error
  const [staff, register, volunteers, forms, outcomes, risk] = results.map(r => r.data || [])
  const unique = list => [...new Set(list.filter(Boolean))]
  return {
    supporting_staff_ids: unique(staff.filter(r => !r.volunteer_id && r.role !== 'volunteer' && r.user_id !== session.lead_staff_id).map(r => r.user_id)),
    child_ids: addedByName(register.map(r => r.child_id), session.bubbles, children),
    volunteer_slots: volunteers.map(r => ({ id: r.id, role: r.role || '', spaces_required: String(r.spaces_required ?? 1) })),
    form_ids: unique(forms.map(r => r.form_id)),
    outcome_areas: unique(outcomes.map(r => r.area)),
    pending_risk_assessment_id: risk[0]?.assessment_id || null,
  }
}

/** The same, for planning the next one: the people and set-up, none of the history. */
export async function partsToCopy(session, children) {
  const parts = await loadSessionParts(session, children)
  const active = new Set((children || []).map(c => c.id))
  return {
    supporting_staff_ids: parts.supporting_staff_ids,
    // A walk-in register is whoever turned up that day, not a guest list.
    child_ids: session.allow_walk_ins ? [] : parts.child_ids.filter(id => active.has(id)),
    volunteer_slots: parts.volunteer_slots.map(({ role, spaces_required }) => ({ role, spaces_required })),
    outcome_areas: parts.outcome_areas,
    // Same activity, same place, same hazards. Forms stay behind: a form on a
    // session also records that it was sent to those families.
    pending_risk_assessment_id: parts.pending_risk_assessment_id,
  }
}

export const volunteerSlots = form => form.volunteer_slots.map(v => ({ role: v.role.trim() || 'Volunteer', spaces_required: parseInt(v.spaces_required, 10) || 1 }))

/** What create_session_with_dependencies is sent for this form. */
export function createArgs(form, status) {
  const any = list => (list.length ? list : null)
  return {
    ...Object.fromEntries(Object.entries(sessionColumns(form)).map(([k, v]) => [`p_${k}`, v])),
    p_status: status, p_rotation_slots: null,
    p_child_ids: any(form.child_ids), p_supporting_staff_ids: any(form.supporting_staff_ids.filter(id => id !== form.lead_staff_id)),
    p_volunteer_slots: any(volunteerSlots(form)), p_form_ids: any(form.form_ids), p_outcome_areas: any(form.outcome_areas),
    p_pending_risk_assessment_id: form.pending_risk_assessment_id || null,
  }
}

/** A new id for the sessions of one weekly repeat. */
export function newSeriesId() {
  const c = typeof window === 'undefined' ? undefined : window.crypto
  if (c?.randomUUID) return c.randomUUID()
  const b = c?.getRandomValues ? c.getRandomValues(new Uint8Array(16)) : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256))
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * The session on each of `dates`, one call per date and one after another, so
 * a date that fails does not take the others with it. With a series id they
 * go through create_session_in_series, and the team is told once, not once a
 * date. If the very first fails, nothing more is tried: whatever refused it
 * (an expired check, a plan that has ended) would refuse every one.
 *
 * Returns the sessions made and every date not made, each with the reason.
 */
export async function createSessions(form, status, dates, seriesId = null, onEach = () => {}) {
  const made = [], missed = []
  for (const [i, date] of dates.entries()) {
    const args = createArgs(withDate(form, date), status)
    let result
    try {
      result = await (seriesId ? supabase.rpc('create_session_in_series', { ...args, p_series_id: seriesId }) : supabase.rpc('create_session_with_dependencies', args))
    } catch (e) { result = { error: e } }
    if (!result?.error && result?.data?.session) made.push(result.data.session)
    else missed.push({ date, message: result?.error?.message })
    onEach(i + 1)
    if (!made.length) {
      missed.push(...dates.slice(i + 1).map(rest => ({ date: rest, message: missed[0].message })))
      break
    }
  }
  return { made, missed }
}

/**
 * Save an edited session by writing only what changed.
 *
 * Rows that stay are never deleted and put back. They carry things this form
 * does not show: when a feedback form was sent, how many volunteer places are
 * filled, who signed in and when.
 *
 * Returns { error } when nothing was saved, otherwise { columns, saved,
 * problems }: the form keys that went in, and plain names for what did not.
 */
export async function saveSessionChanges({ org, sessionId, form, original, children, status, userId }) {
  const columns = changedColumns(form, original)
  if (status) columns.status = status
  if (Object.keys(columns).length) {
    const { data, error } = await supabase.from('sessions').update(columns).eq('org_id', org.id).eq('id', sessionId).select('id')
    if (error) return { error }
    if (!data?.length) return { error: { message: 'This could not be saved. You may not have permission to change it, or it may have been deleted.' } }
  }

  const saved = [], problems = []
  const table = name => supabase.from(name)
  const row = extra => ({ org_id: org.id, session_id: sessionId, ...extra })
  const must = async query => { const { data, error } = await query; if (error) throw error; return data || [] }
  const part = async (name, keys, work) => {
    if (keys.every(k => JSON.stringify(form[k]) === JSON.stringify(original[k]))) return
    try { await work(); saved.push(...keys) } catch (e) { console.warn(`Saving ${name} failed:`, e?.message); problems.push(name) }
  }

  await part('who’s coming', ['bubbles', 'child_ids'], async () => {
    const { add, remove } = difference(expectedIds(original, children), expectedIds(form, children))
    const register = await must(table('attendance').select('id, child_id, status').eq('session_id', sessionId))
    const onIt = register.map(r => r.child_id)
    const toAdd = add.filter(id => !onIt.includes(id))
    // Anyone signed in, signed out or marked absent is a record of what
    // happened, so only people still "expected" come off the register.
    const toRemove = register.filter(r => remove.includes(r.child_id) && (!r.status || r.status === 'expected')).map(r => r.id)
    if (toAdd.length) await must(table('attendance').insert(toAdd.map(child_id => row({ child_id, status: 'expected' }))))
    if (toRemove.length) await must(table('attendance').delete().in('id', toRemove))
  })

  await part('staff', ['lead_staff_id', 'supporting_staff_ids'], async () => {
    const team = f => [...new Set([f.lead_staff_id, ...f.supporting_staff_ids].filter(Boolean))]
    const { add, remove } = difference(team(original), team(form))
    const rows = (await must(table('session_staff').select('id, user_id, role, volunteer_id, attended, signed_in_at').eq('session_id', sessionId)))
      .filter(r => r.user_id && !r.volunteer_id && r.role !== 'volunteer')
    const toAdd = add.filter(id => !rows.some(r => r.user_id === id))
    const toRemove = rows.filter(r => remove.includes(r.user_id) && !r.signed_in_at && r.attended !== true).map(r => r.id)
    if (toAdd.length) await must(table('session_staff').insert(toAdd.map(user_id => row({ user_id, role: user_id === form.lead_staff_id ? 'lead' : 'support' }))))
    if (toRemove.length) await must(table('session_staff').delete().in('id', toRemove))
  })

  await part('volunteer roles', ['volunteer_slots'], async () => {
    const before = Object.fromEntries(original.volunteer_slots.map(v => [v.id, v]))
    const now = volunteerSlots(form)
    const kept = form.volunteer_slots.map(v => v.id).filter(Boolean)
    const gone = Object.keys(before).filter(id => !kept.includes(id))
    const fresh = now.filter((_, i) => !form.volunteer_slots[i].id)
    for (let i = 0; i < now.length; i++) {
      const v = form.volunteer_slots[i]
      if (v.id && JSON.stringify(v) !== JSON.stringify(before[v.id])) await must(table('session_volunteer_slots').update(now[i]).eq('id', v.id))
    }
    if (fresh.length) await must(table('session_volunteer_slots').insert(fresh.map(v => row(v))))
    if (gone.length) await must(table('session_volunteer_slots').delete().in('id', gone))
  })

  const list = (name, key, tableName, column) => part(name, [key], async () => {
    const { add, remove } = difference(original[key], form[key])
    if (add.length) await must(table(tableName).insert(add.map(value => row({ [column]: value }))))
    if (remove.length) await must(table(tableName).delete().eq('session_id', sessionId).in(column, remove))
  })
  await list('forms', 'form_ids', 'session_forms', 'form_id')
  await list('outcomes', 'outcome_areas', 'session_outcomes', 'area')

  await part('the risk assessment', ['pending_risk_assessment_id'], async () => {
    const next = form.pending_risk_assessment_id, previous = original.pending_risk_assessment_id
    const log = (assessment_id, action) => table('risk_assessment_audit').insert({ assessment_id, org_id: org.id, action, detail: `${action === 'attached' ? 'Attached to' : 'Detached from'} session "${form.title}"`, actor_id: userId || null })
    if (next) { await must(table('risk_assessment_sessions').insert(row({ assessment_id: next }))); await log(next, 'attached') }
    if (previous) { await must(table('risk_assessment_sessions').delete().eq('session_id', sessionId).eq('assessment_id', previous)); await log(previous, 'detached') }
  })

  return { columns, saved, problems }
}
