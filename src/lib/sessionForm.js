// The rules behind the form for planning and editing a session: what it starts
// with, what it insists on, what changed, and what is still to do before the
// day. No React and no database here, so all of it can be tested.

import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { londonDate } from './sessionPhase'
import { riskStateLabel } from './riskMatch'
import { holidaysBetween } from './bankHolidays'

export const SESSION_TYPES = [
  { key: 'activity',    label: 'Regular Session',  short: 'Regular',     icon: '🏃', color: 'var(--org-primary, #1B9AAA)' },
  { key: 'trip',        label: 'Trip',             short: 'Trip',        icon: '🚌', color: '#F59E0B' },
  { key: 'workshop',    label: 'Workshop',         short: 'Workshop',    icon: '🛠️', color: '#0EA5E9' },
  { key: 'sports',      label: 'Sports Event',     short: 'Sports',      icon: '⚽', color: 'var(--ok-text)' },
  { key: 'mentoring',   label: 'Mentoring',        short: 'Mentoring',   icon: '🤝', color: '#EC4899' },
  { key: 'residential', label: 'Residential',      short: 'Residential', icon: '🏕️', color: 'var(--ok-text)' },
  { key: 'theatre',     label: 'Theatre Visit',    short: 'Theatre',     icon: '🎭', color: 'var(--violet-text)' },
  { key: 'competition', label: 'Competition',      short: 'Competition', icon: '🏆', color: 'var(--warn-text)' },
  { key: 'community',   label: 'Community Event',  short: 'Community',   icon: '🎉', color: '#DB2777' },
  { key: 'celebration', label: 'Celebration',      short: 'Celebration', icon: '🎊', color: '#E11D48' },
  { key: 'training',    label: 'Training',         short: 'Training',    icon: '📚', color: 'var(--info-text)' },
  { key: 'custom',      label: 'Custom Session',   short: 'Custom',      icon: '✨', color: 'var(--org-primary, #1B9AAA)' },
]

// Session types that show up in the Events & Trips centre rather than the plain
// Sessions list. The same `sessions` row either way: a grouping, not a table.
export const EVENT_TYPE_KEYS = ['trip', 'sports', 'residential', 'theatre', 'competition', 'community', 'celebration', 'workshop', 'training', 'custom']
export const EVENT_TYPE_META = Object.fromEntries(SESSION_TYPES.map(t => [t.key, t]))

// What a type switches on when it is picked.
export const TYPE_PRESETS = {
  trip: {
    transport_required: true, consent_required: true, packed_lunch: true,
    emergency_contact_sheet_required: true, risk_assessment_required: true,
    venue_confirmation_required: true,
  },
  residential: {
    transport_required: true, consent_required: true, medical_check_required: true,
    emergency_contact_sheet_required: true, risk_assessment_required: true,
    collection_permissions_required: true, safeguarding_lead_required: true,
  },
  theatre: { consent_required: true, venue_confirmation_required: true, transport_required: true },
  competition: { risk_assessment_required: true, consent_required: true, transport_required: true },
  celebration: { venue_confirmation_required: true },
  training: { reflection_required: false },
  community: { risk_assessment_required: true, venue_confirmation_required: true },
}

export const REQUIREMENTS = [
  { group: 'Keeping people safe', items: [
    { key: 'risk_assessment_required', label: 'Risk assessment', short: 'Risk assessment' },
    { key: 'sign_out_required', label: 'Sign-out at the end', short: 'Sign-out' },
    { key: 'consent_required', label: 'Parent consent', short: 'Consent' },
    { key: 'medical_check_required', label: 'Medical information check', short: 'Medical check' },
    { key: 'collection_permissions_required', label: 'Collection permissions', short: 'Collection' },
    { key: 'safeguarding_lead_required', label: 'Safeguarding lead', short: 'Safeguarding lead' },
    { key: 'emergency_contact_sheet_required', label: 'Emergency contact sheet', short: 'Contact sheet' },
    { key: 'medication_support_required', label: 'Medication support', short: 'Medication' },
  ] },
  { group: 'Getting it ready', items: [
    { key: 'transport_required', label: 'Transport', short: 'Transport' },
    { key: 'equipment_required', label: 'Equipment', short: 'Equipment' },
    { key: 'packed_lunch', label: 'Packed lunch', short: 'Packed lunch' },
    { key: 'venue_confirmation_required', label: 'Venue confirmation', short: 'Venue confirmation' },
    { key: 'reflection_required', label: 'Reflection afterwards', short: 'Reflection' },
  ] },
]
const REQUIREMENT_KEYS = REQUIREMENTS.flatMap(g => g.items.map(i => i.key))
const FLAG_KEYS = [...REQUIREMENT_KEYS, 'allow_walk_ins']

export const OUTCOME_AREAS = ['Confidence', 'Wellbeing', 'Engagement', 'Skills', 'Relationships', 'Physical Activity']

const MULTI_DAY = ['trip', 'residential', 'holiday']
const day = (date, n) => format(addDays(parseISO(date), n), 'yyyy-MM-dd')
export const hhmm = t => String(t || '').slice(0, 5)

export function emptyForm(today = londonDate()) {
  const tomorrow = day(today, 1)
  return {
    session_type: 'activity', title: '',
    session_date: tomorrow, end_date: tomorrow, start_time: '09:00', end_time: '11:00',
    location: '', venue_id: null, meeting_point: '',
    description: '', internal_notes: '', max_capacity: '', age_range: '', colour: '#1B9AAA',
    bubbles: [], child_ids: [], allow_walk_ins: false,
    lead_staff_id: '', supporting_staff_ids: [], min_staff: '', staff_ratio: '', volunteer_slots: [],
    risk_assessment_required: false, consent_required: false, medical_check_required: false,
    collection_permissions_required: false, sign_out_required: true, safeguarding_lead_required: false,
    transport_required: false, equipment_required: false, packed_lunch: false,
    medication_support_required: false, venue_confirmation_required: false,
    emergency_contact_sheet_required: false, reflection_required: true,
    form_ids: [], outcome_areas: [], pending_risk_assessment_id: null,
    still_planning: false, repeat_weekly: false, repeat_until: '', repeat_days: [], repeat_keep_holidays: false,
  }
}

const TEXT_KEYS = ['title', 'location', 'description', 'age_range', 'internal_notes', 'meeting_point', 'staff_ratio', 'lead_staff_id']
const NUMBER_KEYS = ['max_capacity', 'min_staff']

/**
 * A saved session, template or preset as form values.
 *
 * Only what the row actually carries. A partial row (the Calendar's "plan on
 * this day" sends a date and a type) must not read as "sign-out: no" just
 * because it never mentioned sign-out.
 */
export function sessionToForm(s) {
  const out = {}
  if (!s) return out
  const has = k => s[k] !== undefined
  if (s.session_type) out.session_type = s.session_type
  if (has('session_date')) { out.session_date = s.session_date || ''; out.end_date = s.end_date || s.session_date || '' }
  if (has('start_time')) out.start_time = hhmm(s.start_time)
  if (has('end_time')) out.end_time = hhmm(s.end_time)
  TEXT_KEYS.forEach(k => { if (has(k)) out[k] = s[k] || '' })
  NUMBER_KEYS.forEach(k => { if (has(k)) out[k] = s[k] != null ? String(s[k]) : '' })
  FLAG_KEYS.forEach(k => { if (has(k)) out[k] = !!s[k] })
  if (has('venue_id')) out.venue_id = s.venue_id || null
  if (has('bubbles')) out.bubbles = s.bubbles || []
  if (s.colour) out.colour = s.colour
  return out
}

/** A template leaves alone whatever it has no value for. */
export function templateToForm(t) {
  const filled = Object.fromEntries(Object.entries(t || {}).filter(([, v]) => v !== null && v !== undefined && v !== ''))
  return sessionToForm(filled)
}

/** Picking a type on a new session: its usual requirements on, the last type's off again. */
export function withType(form, key) {
  const fresh = emptyForm()
  const undo = Object.fromEntries(Object.keys(TYPE_PRESETS[form.session_type] || {}).map(k => [k, fresh[k]]))
  return { ...form, ...undo, session_type: key, ...(TYPE_PRESETS[key] || {}) }
}

// ─── Dates and times ────────────────────────────────────────────

export const canSpanDays = form => MULTI_DAY.includes(form.session_type)

/**
 * What to show for a session's title. Project days are stored as
 * "Name — Day N" (generate_project_days), which is right for a multi-day
 * trip or residential but meaningless on a recurring weekly session —
 * "Venchie Youth Sessions — Day 46". Strip the suffix unless the session
 * can span days; the stored title is left alone.
 */
export const displayTitle = s => {
  const title = String(s?.title || '')
  return canSpanDays(s || {}) ? title : title.replace(/ — Day \d+$/, '')
}
export const isOvernight = form => !!form.start_time && !!form.end_time && hhmm(form.end_time) < hhmm(form.start_time)

/**
 * The end date to save. The old form never showed one and kept "tomorrow" from
 * when it was opened, so a session moved to next month still ended this week.
 */
export function endDateFor(form) {
  if (!form.session_date) return form.end_date || null
  if (canSpanDays(form) && form.end_date > form.session_date) return form.end_date
  return isOvernight(form) ? day(form.session_date, 1) : form.session_date
}

/** Moving the date keeps a three-day trip three days long. */
export function withDate(form, date) {
  if (!date) return { ...form, session_date: '' }
  const span = canSpanDays(form) && form.session_date && form.end_date > form.session_date
    ? differenceInCalendarDays(parseISO(form.end_date), parseISO(form.session_date)) : 0
  return { ...form, session_date: date, end_date: day(date, span) }
}

const minutes = t => { const [h, m] = hhmm(t).split(':').map(Number); return h * 60 + m }
const clock = n => `${String(Math.floor(((n % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((n % 60) + 60) % 60).padStart(2, '0')}`
export function durationOf(form) {
  if (!form.start_time || !form.end_time) return 0
  return (minutes(form.end_time) - minutes(form.start_time) + 1440) % 1440
}
/** Moving the start keeps the session as long as it was. */
export function withStart(form, start) {
  if (!start || !form.start_time || !form.end_time) return { ...form, start_time: start }
  return { ...form, start_time: start, end_time: clock(minutes(start) + durationOf(form)) }
}
export function durationLabel(form) {
  const n = durationOf(form)
  if (!n) return ''
  const h = Math.floor(n / 60), m = n % 60
  return [h && `${h} hour${h === 1 ? '' : 's'}`, m && `${m} min`].filter(Boolean).join(' ')
}
export function whenLine(form) {
  if (!form.session_date) return 'No date yet'
  const end = endDateFor(form)
  const date = format(parseISO(form.session_date), 'EEE d MMM')
  const dates = canSpanDays(form) && end > form.session_date ? `${date} to ${format(parseISO(end), 'EEE d MMM')}` : date
  return form.start_time ? `${dates}, ${hhmm(form.start_time)}${form.end_time ? `–${hhmm(form.end_time)}` : ''}` : dates
}

// ─── Every week ─────────────────────────────────────────────────

/** Half a year ahead at most, and no more than 60 sessions in one go. */
export const REPEAT_WEEKS = 26
export const MAX_REPEATS = 60

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** The week from Monday, as it runs in the UK. `n` is Date#getDay(): Sunday is 0. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0].map(n => ({ n, short: DAY_NAMES[n].slice(0, 3), long: DAY_NAMES[n] }))
export const weekdayOf = date => parseISO(date).getDay()

/** The furthest a repeat that starts on `first` can reach: 26 weeks, that day included. */
export const lastRepeat = first => (first ? day(first, REPEAT_WEEKS * 7 - 1) : '')

/** Where a new repeat stops until it is changed: ten weeks on. */
export const defaultUntil = first => day(first, 9 * 7)

/** The weekdays a repeat runs on: the ones picked, or else the first date's own. */
export const repeatDays = form => (form.repeat_days?.length ? form.repeat_days : form.session_date ? [weekdayOf(form.session_date)] : [])

/**
 * Every date from `first` to `until`, both included, that falls on one of
 * `days`: never past 26 weeks and never more than `max`. With no days, the
 * first date's own weekday. With no end, only the first date itself. A date in
 * `skip` (a bank holiday) is set aside in `skipped` and does not count towards
 * `max`.
 */
export function repeatPlan(first, until, days, { max = MAX_REPEATS, skip = null } = {}) {
  if (!first) return { dates: [], skipped: [] }
  const on = new Set(days?.length ? days : [weekdayOf(first)])
  const end = [until > first ? until : first, lastRepeat(first)].sort()[0]
  const dates = [], skipped = []
  for (let d = first; d <= end && dates.length < max; d = day(d, 1)) {
    if (!on.has(weekdayOf(d))) continue
    if (skip?.has(d)) skipped.push(d)
    else dates.push(d)
  }
  return { dates, skipped }
}

/** The dates of `repeatPlan` on their own. */
export const repeatDates = (first, until, days, max = MAX_REPEATS, skip = null) => repeatPlan(first, until, days, { max, skip }).dates

/**
 * Whether `until` reaches past the last of `dates`: one of the limits cut it
 * short. A bank holiday left out after the last date is not a session lost.
 */
export function repeatCut(dates, until, days, skip = null) {
  if (!dates.length || !until) return false
  for (let d = day(dates[dates.length - 1], 1), i = 0; d <= until && i < 400; d = day(d, 1), i++) {
    if (days.includes(weekdayOf(d)) && !skip?.has(d)) return true
  }
  return false
}

/**
 * What a repeat makes, to follow its count: ", every Friday until 12 Feb" on
 * one day a week, ": Mon, Wed and Fri until 27 Feb" on several, ", every day
 * until 8 Feb" on all seven. Read from the dates themselves, so it never names
 * a day that has no session.
 */
export function repeatPhrase(dates) {
  if (dates.length < 2) return ''
  const on = WEEK.filter(w => dates.some(d => weekdayOf(d) === w.n))
  const until = format(parseISO(dates[dates.length - 1]), 'd\u00a0MMM')
  if (on.length === 1) return `, every ${on[0].long} until ${until}`
  if (on.length === 7) return `, every day until ${until}`
  const names = on.map(w => w.short)
  return `: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} until ${until}`
}

/** A trip over several days is not a weekly club, and its copies could overlap. */
export const canRepeat = form => !!form.session_date && !(canSpanDays(form) && endDateFor(form) > form.session_date)

// The bank holidays a repeat could reach, in the organisation's own nation
// (bankHolidays.js), except the date picked: that one was chosen on purpose.
function holidaysInReach(form, nation) {
  const off = holidaysBetween(form.session_date, lastRepeat(form.session_date), nation)
  off.delete(form.session_date)
  return off
}

/** What a repeat leaves out: the bank holidays, unless "Keep bank holidays" is ticked. */
export const repeatSkip = (form, nation) => (form.repeat_keep_holidays || !form.session_date ? null : holidaysInReach(form, nation))

/** Every date this form would create a session on. */
export function plannedDates(form, nation) {
  if (!form.session_date) return []
  if (!(form.repeat_weekly && canRepeat(form))) return [form.session_date]
  return repeatDates(form.session_date, form.repeat_until, repeatDays(form), MAX_REPEATS, repeatSkip(form, nation))
}

/**
 * The bank holidays on the days a repeat runs, other than the date picked:
 * the ones it leaves out, or with "Keep bank holidays" ticked, the ones it
 * includes.
 */
export function repeatHolidays(form, nation) {
  if (!form.session_date || !(form.repeat_weekly && canRepeat(form))) return []
  const off = holidaysInReach(form, nation)
  return form.repeat_keep_holidays
    ? plannedDates(form, nation).filter(d => off.has(d))
    : repeatPlan(form.session_date, form.repeat_until, repeatDays(form), { skip: off }).skipped
}

// ─── What it insists on ─────────────────────────────────────────

const REQUIRED = [
  { field: 'title', label: 'a name', section: 'essentials', always: true },
  { field: 'session_date', label: 'a date', section: 'essentials', always: true },
  { field: 'start_time', label: 'a start time', section: 'essentials' },
  { field: 'end_time', label: 'an end time', section: 'essentials' },
  // The named adult in charge on the day. The one person-shaped field kept.
  { field: 'lead_staff_id', label: 'someone to lead it', section: 'essentials' },
]

/**
 * What is stopping this being saved. The database needs a name and a date; a
 * session going live also needs its times (the register opens on them) and a
 * named lead. Capacity, place and everything else can wait.
 *
 * `original` is the session as it was when editing began. A session is never
 * blocked by something it did not have before, only by something taken away.
 */
export function missingToSave(form, { draft = false, original = null } = {}) {
  return REQUIRED.filter(r => {
    if (String(form[r.field] || '').trim()) return false
    if (draft) return !!r.always
    return !original || !!String(original[r.field] || '').trim()
  })
}

// ─── Who is coming ──────────────────────────────────────────────

/** Everyone expected: the groups picked, plus anyone added by name. */
export function expectedIds(form, children) {
  const fromGroups = (children || []).filter(c => form.bubbles.includes(c.group_name)).map(c => c.id)
  return [...new Set([...fromGroups, ...form.child_ids])]
}
/** A saved register split back into "comes with the group" and "added by name". */
export function addedByName(registerIds, bubbles, children) {
  const inGroups = new Set((children || []).filter(c => (bubbles || []).includes(c.group_name)).map(c => c.id))
  return [...new Set(registerIds)].filter(id => id && !inGroups.has(id))
}

export function difference(before, after) {
  return { add: after.filter(x => !before.includes(x)), remove: before.filter(x => !after.includes(x)) }
}

// ─── What changed ───────────────────────────────────────────────

const int = v => { const n = parseInt(v, 10); return n > 0 ? n : null }
const or = v => (String(v || '').trim() ? String(v).trim() : null)

/** The `sessions` columns this form stands for. */
export function sessionColumns(form) {
  return {
    title: String(form.title || '').trim(),
    session_date: form.session_date, end_date: endDateFor(form),
    start_time: or(form.start_time), end_time: or(form.end_time),
    location: or(form.location), venue_id: form.venue_id || null, meeting_point: or(form.meeting_point),
    session_type: form.session_type, description: or(form.description), internal_notes: or(form.internal_notes),
    max_capacity: int(form.max_capacity), age_range: or(form.age_range), colour: form.colour || null,
    bubbles: form.bubbles.length ? form.bubbles : null,
    lead_staff_id: form.lead_staff_id || null, min_staff: int(form.min_staff), staff_ratio: or(form.staff_ratio),
    ...Object.fromEntries(FLAG_KEYS.map(k => [k, !!form[k]])),
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Only the columns that were changed. Writing every column on every save told
 * the whole team a session had been edited when nobody had touched it, and
 * overwrote anything a colleague had changed in the meantime.
 */
export function changedColumns(form, original) {
  const now = sessionColumns(form), before = sessionColumns(original)
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(v, before[k])))
}

const CHANGE_LABELS = [
  ['name', ['title']], ['type', ['session_type']], ['date', ['session_date', 'end_date']], ['time', ['start_time', 'end_time']],
  ['place', ['location', 'venue_id', 'meeting_point']], ['who’s coming', ['bubbles', 'child_ids', 'allow_walk_ins']],
  ['staff', ['lead_staff_id', 'supporting_staff_ids', 'min_staff', 'staff_ratio']], ['volunteers', ['volunteer_slots']],
  ['safety', REQUIREMENT_KEYS], ['risk assessment', ['pending_risk_assessment_id']], ['forms', ['form_ids']],
  ['notes', ['description', 'internal_notes', 'outcome_areas', 'max_capacity', 'age_range']],
]
export function changeLabels(form, original) {
  if (!original) return []
  return CHANGE_LABELS.filter(([, keys]) => keys.some(k => !same(form[k] ?? null, original[k] ?? null))).map(([label]) => label)
}

// ─── Starting from an earlier one ───────────────────────────────

const planName = s => String(s.title || '').trim().toLowerCase()

/**
 * The next free date for "the same again": the same day of the week, skipping
 * weeks where one is already planned.
 */
export function nextDateFor(source, sessions, today = londonDate()) {
  const tomorrow = day(today, 1)
  if (!source?.session_date) return tomorrow
  const taken = new Set((sessions || []).filter(s => planName(s) === planName(source) && s.status !== 'cancelled' && !s.cancelled_at).map(s => s.session_date))
  const ahead = (parseISO(source.session_date).getDay() - parseISO(tomorrow).getDay() + 7) % 7
  let date = day(tomorrow, ahead)
  for (let i = 0; i < 104 && taken.has(date); i++) date = day(date, 7)
  return date
}

/** One entry per plan the organisation runs, the ones it runs most first. */
export function earlierPlans(sessions, limit = 12) {
  const plans = new Map()
  for (const s of sessions || []) {
    if (!planName(s) || s.status === 'cancelled' || s.cancelled_at || s.status === 'draft') continue
    const entry = plans.get(planName(s))
    if (!entry) plans.set(planName(s), { source: s, times: 1 })
    else {
      entry.times += 1
      if (s.session_date > entry.source.session_date) entry.source = s
    }
  }
  return [...plans.values()]
    .sort((a, b) => b.times - a.times || String(b.source.session_date).localeCompare(String(a.source.session_date)))
    .slice(0, limit)
}

// ─── Drafts kept on this device ─────────────────────────────────

/** Whether there is anything here worth keeping if the page is closed. */
export function worthKeeping(form, start) {
  const skip = new Set(['lead_staff_id', 'session_date', 'end_date'])
  return Object.keys(form).some(k => !skip.has(k) && !same(form[k] ?? null, start[k] ?? null))
}

export function restoreDraft(saved, today = londonDate()) {
  const base = emptyForm(today)
  const form = Object.fromEntries(Object.keys(base).map(k => [k, saved?.[k] ?? base[k]]))
  // Kept by the old five-step form, which asked for groups or names, not both.
  if (saved?.participant_mode) {
    if (saved.participant_mode !== 'group') form.bubbles = []
    if (saved.participant_mode !== 'individual') form.child_ids = []
    if (saved.participant_mode !== 'walk_ins') form.allow_walk_ins = false
  }
  // A draft from last week would otherwise plan a session in the past.
  return form.session_date < today ? withDate(form, base.session_date) : form
}

// ─── Before the day ─────────────────────────────────────────────

/** What is still to sort out. Nothing here stops a session being saved. */
export function stillToDo(form, { staff = [], assessments = [], expected = 0, past = false } = {}) {
  if (past) return []
  const team = staff.filter(s => s.id && (s.id === form.lead_staff_id || form.supporting_staff_ids.includes(s.id)))
  const names = list => list.map(s => s.full_name).join(', ')
  const expired = team.filter(s => s.compliance === 'expired')
  const expiring = team.filter(s => s.compliance === 'expiring')
  const away = form.session_date === londonDate() ? team.filter(s => s.on_leave_today) : []
  const onTeam = (form.lead_staff_id ? 1 : 0) + form.supporting_staff_ids.filter(id => id !== form.lead_staff_id).length
  const assessment = assessments.find(a => a.id === form.pending_risk_assessment_id)
  const capacity = int(form.max_capacity), needed = int(form.min_staff)
  const items = []
  const add = (section, label, urgent = false, focus) => items.push({ section, label, urgent, focus })

  if (!form.lead_staff_id) add('essentials', 'Choose who’s leading', true, 'sf-lead_staff_id')
  if (expired.length) add('team', `Checks expired: ${names(expired)}`, true)
  if (form.risk_assessment_required && !form.pending_risk_assessment_id) add('safety', 'Add a risk assessment', true)
  if (assessment && riskStateLabel(assessment).state === 'draft') add('safety', 'Finish the risk assessment')
  else if (assessment && riskStateLabel(assessment).state !== 'ready') add('safety', 'Review the risk assessment')
  if (!form.location) add('essentials', 'Add the place', false, 'sf-location')
  if (!expected && !form.allow_walk_ins) add('essentials', 'Say who’s coming', false, 'sf-who')
  if (capacity && expected > capacity) add('notes', `${expected} expected, but the limit is ${capacity}`, false, 'sf-capacity')
  if (needed && onTeam < needed) add('team', `${needed - onTeam} more staff needed`)
  if (form.consent_required && !form.form_ids.length) add('forms', 'Attach a consent form')
  if (expiring.length) add('team', `Checks expire soon: ${names(expiring)}`)
  if (away.length) add('team', `On leave today: ${names(away)}`)
  return items.sort((a, b) => b.urgent - a.urgent)
}
