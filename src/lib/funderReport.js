import { supabase } from './supabase'
import { audienceOf } from '../components/forms/sessionFeedback'
import { replyScore, toneOf, outOfTen, TONES } from '../components/forms/reviewRules'
import { replyDay } from './feedbackReport'

// The funder report's data layer.
//
// Kept apart from reportingService.js because it answers a different question.
// The overview metrics describe how delivery is going week to week; this
// describes what a grant bought, which is a report written once or twice a year
// and read by somebody deciding whether to fund you again.

export const AGE_BANDS = [
  { key: 'under_8', label: 'Under 8' },
  { key: 'age_8_11', label: '8–11' },
  { key: 'age_12_15', label: '12–15' },
  { key: 'age_16_18', label: '16–18' },
  { key: 'age_19_plus', label: '19+' },
  { key: 'unknown', label: 'Not recorded' },
]

export const DOSE_BANDS = [
  { key: 'attended_once', label: 'Once' },
  { key: 'attended_2_4', label: '2–4 times' },
  { key: 'attended_5_9', label: '5–9 times' },
  { key: 'attended_10_plus', label: '10+ times' },
]

export async function getFunderMetrics({ from, to }) {
  const { data, error } = await supabase.rpc('report_funder_metrics', { p_from: from, p_to: to })
  if (error) throw error
  return data
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

export function formatPeriod(from, to) {
  const opts = { day: 'numeric', month: 'long', year: 'numeric' }
  const f = new Date(`${from}T12:00:00`).toLocaleDateString('en-GB', opts)
  const t = new Date(`${to}T12:00:00`).toLocaleDateString('en-GB', opts)
  return `${f} to ${t}`
}

/**
 * The summary paragraph.
 *
 * Deterministic, and every clause is a number that appears elsewhere in the
 * report -- a funder who checks the prose against the tables should find they
 * agree. Sentences are dropped rather than padded when the data cannot support
 * them: "0 young people improved" is a worse sentence than no sentence, and an
 * organisation that has not recorded outcomes is better served by being told so
 * than by a claim it cannot evidence.
 */
export function buildNarrative(m, terms, orgName) {
  if (!m) return []
  const out = []
  const people = m.reach?.people || 0

  if (people === 0) {
    return [`No attendance was recorded for ${orgName} in this period, so this report has no delivery to describe.`]
  }

  const d = m.delivery || {}
  out.push(
    `${orgName} worked with ${plural(people, terms.person, terms.people)} across ` +
    `${plural(d.sessions_delivered || 0, 'session', 'sessions')}` +
    (d.contact_hours ? `, delivering ${plural(d.contact_hours, 'hour', 'hours')} of provision` : '') +
    (d.locations > 1 ? ` at ${plural(d.locations, 'location', 'locations')}` : '') + '.'
  )

  if (m.reach?.new_to_us > 0) {
    out.push(
      `${m.reach.new_to_us} of them were new to us this period` +
      (m.reach.returning > 0 ? `, and ${m.reach.returning} had attended before` : '') + '.'
    )
  }

  const e = m.engagement || {}
  if (e.median_sessions != null) {
    const deep = (e.attended_5_9 || 0) + (e.attended_10_plus || 0)
    out.push(
      `The median ${terms.person} attended ${plural(Math.round(e.median_sessions), 'session', 'sessions')}` +
      (deep > 0 ? `, and ${deep} of the ${people} attended five times or more` : '') + '.'
    )
  }

  if (e.retained != null && e.retention_base > 0) {
    const pct = Math.round((e.retained / e.retention_base) * 100)
    out.push(`Of the ${e.retention_base} who came in the first half of the period, ${e.retained} (${pct}%) were still attending in the second half.`)
  }

  const o = m.outcomes || {}
  if (o.measured > 0) {
    const d = Number(o.avg_delta)
    out.push(
      `${o.improved} of the ${o.measured} ${o.measured === 1 ? terms.person : terms.people} with both a starting and a later score improved` +
      (o.declined > 0 ? `, and ${o.declined} declined` : '') + '.'
    )
    out.push(
      d > 0 ? `Scores rose by an average of ${d.toFixed(1)} points on a ten-point scale.`
        : d < 0 ? `Scores fell by an average of ${Math.abs(d).toFixed(1)} points on a ten-point scale.`
          : 'On average scores were unchanged.'
    )
  } else if (o.tracked > 0) {
    out.push(`${plural(o.tracked, `${terms.person} has`, `${terms.people} have`)} an outcome score recorded, but none yet has both a starting and a later score, so no change can be evidenced for this period.`)
  }

  if (m.goals?.completed > 0) {
    out.push(`${plural(m.goals.completed, 'goal was', 'goals were')} agreed and met during the period.`)
  }

  return out
}

/**
 * What this report cannot say.
 *
 * Printed on the report itself. A funder who spots an unstated gap distrusts
 * the whole document; one who is told about it up front usually does not mind,
 * and it is the difference between a report that reads as honest and one that
 * reads as marketing.
 */
export function buildCaveats(m, terms) {
  const out = []
  if (!m) return out

  const unknownAge = m.reach?.age_bands?.unknown || 0
  if (unknownAge > 0) {
    out.push(`${plural(unknownAge, `${terms.person} has`, `${terms.people} have`)} no date of birth recorded, so they sit outside the age breakdown.`)
  }

  const o = m.outcomes || {}
  const unmeasured = (o.tracked || 0) - (o.measured || 0)
  if (unmeasured > 0) {
    out.push(`${plural(unmeasured, `${terms.person} has`, `${terms.people} have`)} only one outcome score, which shows a starting point but no change, so they are excluded from the outcome figures.`)
  }
  if ((m.reach?.people || 0) > 0 && (o.measured || 0) === 0) {
    out.push(`Outcome figures cover only ${terms.people} scored at least twice; none met that bar this period.`)
  }

  if (m.engagement?.retained == null) {
    out.push('The period is too short to report retention across it meaningfully, so that figure is omitted.')
  } else if (!m.engagement?.retention_base) {
    out.push(`Nobody attended during the first half of the period, so there is no group to measure retention against and that figure is omitted.`)
  }

  // How complete the gender, ethnicity, postcode and circumstances answers
  // are is said under "Who they are" (recordingNotes in peopleMap.js), from
  // the people themselves: the form asks all four now, so the honest line is
  // how many have been answered, not that none can be.

  out.push('Outcome scores are staff judgements on a ten-point scale, not validated instruments. A change of less than half a point is treated as no change.')

  return out
}

// ─────────────────────────────────────────── feedback, delivery, export
//
// The rest of what a funder asks for, from records the app already keeps:
// what the people who came said (feedback forms), how the work was spread
// across projects, and who gave their time. Never the lead's reflections:
// those are the team's own notes on how a session ran, written for the team,
// and a funder report is a statement of what happened, not of how staff felt
// about it. The "Team reflection" feedback form is left out for the same
// reason.

/** Feedback audiences a funder report counts: everyone except staff. */
export const FUNDER_FEEDBACK_AUDIENCES = ['young', 'parents', 'volunteers', 'quick', 'other']

const mean = list => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)

/** The org's feedback forms and the replies that came in over the period. */
export async function getFunderFeedbackRows({ orgId, from, to }) {
  if (!orgId) return { forms: [], submissions: [] }
  // A day of slack either side: replies are dated by the London day they came
  // in, and funderFeedback trims to that exactly.
  const after = new Date(`${from}T00:00:00Z`); after.setUTCDate(after.getUTCDate() - 1)
  const before = new Date(`${to}T00:00:00Z`); before.setUTCDate(before.getUTCDate() + 2)
  const [formsRes, subsRes] = await Promise.all([
    supabase.from('org_forms').select('id, name, purpose, fields, updates_child, creates_record').eq('org_id', orgId),
    supabase.from('form_submissions').select('id, form_id, session_id, data, created_at').eq('org_id', orgId)
      .gte('created_at', after.toISOString()).lt('created_at', before.toISOString()).limit(5000),
  ])
  if (formsRes.error) throw formsRes.error
  if (subsRes.error) throw subsRes.error
  return { forms: formsRes.data || [], submissions: subsRes.data || [] }
}

/**
 * Counts only: how many replied, how it felt, who answered. No quotes and no
 * names -- free text can identify a child, and a report that leaves the
 * organisation carries none.
 */
export function funderFeedback({ forms = [], submissions = [], from, to, terms = {} }) {
  const formById = new Map(forms.map(f => [f.id, f]))
  const replies = submissions.filter(s => {
    const a = audienceOf(formById.get(s.form_id))
    if (!a || !FUNDER_FEEDBACK_AUDIENCES.includes(a)) return false
    const day = replyDay(s)
    return (!from || day >= from) && (!to || day <= to)
  })
  const scores = replies.map(r => replyScore(r, formById.get(r.form_id))).filter(s => s != null)
  const avg = mean(scores)
  const tones = TONES.map(t => ({ label: t.label, n: scores.filter(s => toneOf(s).key === t.key).length })).filter(t => t.n > 0)
  const byWho = {}
  replies.forEach(r => {
    const k = audienceOf(formById.get(r.form_id))
    const label = k === 'young' ? (terms.People || 'Young people')
      : k === 'parents' ? 'Parents and carers' : k === 'volunteers' ? 'Volunteers'
        : k === 'quick' ? 'Quick review (anyone there)' : 'Other feedback forms'
    byWho[label] = (byWho[label] || 0) + 1
  })
  const positive = scores.filter(s => s >= 0.55).length
  return {
    replies: replies.length,
    sessions: new Set(replies.map(r => r.session_id).filter(Boolean)).size,
    scored: scores.length,
    mood: avg == null ? null : outOfTen(avg),
    positivePct: scores.length ? Math.round((positive / scores.length) * 100) : null,
    tones,
    byWho: Object.entries(byWho).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n),
  }
}

/**
 * Delivery and people figures the Insights aggregate already counts. `model`
 * is normalizeInsights' shape; null when it could not be loaded.
 */
export function funderDelivery(model) {
  if (!model) return null
  const c = model.current || {}
  const sessions = Number(c.sessions_delivered) || 0
  const attendances = Number(c.attendances) || 0
  return {
    avgPerSession: sessions > 0 ? Math.round((attendances / sessions) * 10) / 10 : null,
    volunteers: c.volunteers ?? null,
    volunteerHours: c.volunteer_hours ?? null,
    planned: c.sessions_planned ?? null,
    byProject: (model.byProject || []).filter(p => p.sessions > 0 || p.reached > 0),
    byType: (model.byType || []).filter(t => t.sessions > 0),
    safeguarding: model.canSeeSafeguarding ? {
      raised: c.concerns_raised ?? 0,
      resolved: model.safeguarding?.resolvedInPeriod ?? 0,
      openNow: model.safeguarding?.openNow ?? 0,
    } : null,
  }
}

/** Every figure on the document as CSV blocks (reportStudio's toCsv shape). */
export function funderCsvBlocks({ m, extra, feedback, org, from, to, terms }) {
  const t = terms || {}
  const reach = m?.reach || {}
  const eng = m?.engagement || {}
  const del = m?.delivery || {}
  const att = m?.attendance || {}
  const out = m?.outcomes || {}
  const fig = (label, value) => [label, value == null ? '' : value]
  const blocks = [
    { title: `${org?.name || 'Organisation'}: funder report, ${from} to ${to}`, rows: [] },
    { title: 'Who we reached', rows: [
      fig(`${t.People || 'People'} reached`, reach.people ?? 0),
      fig('New this period', reach.new_to_us ?? 0),
      fig('Had attended before', reach.returning ?? 0),
      fig('With recorded additional needs', reach.with_sen ?? 0),
      ...AGE_BANDS.map(b => fig(`Age: ${b.label}`, reach.age_bands?.[b.key] || 0)),
    ] },
    { title: 'What we delivered', rows: [
      fig('Sessions delivered', del.sessions_delivered ?? 0),
      fig('Hours of provision run', del.contact_hours ?? 0),
      fig('Locations used', del.locations ?? 0),
      fig('Attendances in total', eng.total_attendances ?? 0),
      fig('Average attendance per session', extra?.avgPerSession),
      fig('Attendance rate (%)', att.rate),
      fig('Sessions attended by the median person', eng.median_sessions),
      fig('Retention (%)', eng.retention_base > 0 ? Math.round((eng.retained / eng.retention_base) * 100) : null),
    ] },
  ]
  if (extra?.byProject?.length) {
    blocks.push({ title: 'By project', columns: [
      { key: 'label', label: 'Project' }, { key: 'sessions', label: 'Sessions' },
      { key: 'reached', label: `${t.People || 'People'} reached` }, { key: 'rate', label: 'Attendance rate (%)' },
    ], rows: extra.byProject })
  }
  if (extra?.byType?.length) {
    blocks.push({ title: 'By type of session', columns: [{ key: 'label', label: 'Type' }, { key: 'sessions', label: 'Sessions' }], rows: extra.byType })
  }
  if (extra && (extra.volunteers != null || extra.volunteerHours != null)) {
    blocks.push({ title: 'Volunteers', rows: [fig('Volunteers who gave time', extra.volunteers), fig('Volunteer hours', extra.volunteerHours)] })
  }
  blocks.push({ title: 'Outcomes', rows: [
    fig('Scored at least twice', out.measured ?? 0), fig('Improved', out.improved ?? 0),
    fig('Held steady', out.held ?? 0), fig('Declined', out.declined ?? 0),
    fig('Average change out of 10', out.avg_delta != null ? Number(out.avg_delta).toFixed(1) : null),
    fig('Goals met', m?.goals?.completed ?? 0),
  ] })
  if (feedback) {
    blocks.push({ title: 'Feedback', rows: [
      fig('Replies', feedback.replies), fig('Sessions with feedback', feedback.sessions),
      fig('Average rating out of 10', feedback.mood), fig('Positive replies (%)', feedback.positivePct),
      ...feedback.byWho.map(w => fig(`From: ${w.label}`, w.n)),
    ] })
  }
  const sg = extra?.safeguarding
  blocks.push({ title: 'Safeguarding (counts only)', rows: [
    ...(sg ? [fig('Concerns raised in the period', sg.raised), fig('Resolved in the period', sg.resolved)] : []),
    fig('Open when this report was produced', m?.safeguarding?.open_concerns ?? sg?.openNow ?? null),
  ] })
  return blocks
}
