// The report for one finished session: what ran, who came, how it went, what
// people said and what happens next, on one page.
//
// The period reports (reportDocs.js) add sessions up; this one tells the story
// of a single session, so it reads the records as they are rather than through
// an aggregate. The rules live here, away from the screen, so they are tested
// rather than clicked through.
//
// Register names, reflections and internal details have separate controls.
// Written comments should always be checked for personal details before sharing.

import { headcountTotal, headcountWords } from './headcountRules'
import { normalisePlan, withTimes, kindOf } from './sessionPlan'
import { londonDate } from './sessionPhase'
import { reviewFields } from './quickReview'
import { audienceOf } from '../components/forms/sessionFeedback'

const PRESENT = ['signed_in', 'signed_out']

const longDate = iso => (iso
  ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  : '')
const shortDate = iso => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')
const hhmm = t => (t ? String(t).slice(0, 5) : '')
const clean = v => String(v ?? '').trim()
const fullName = p => [p?.first_name, p?.last_name].map(clean).filter(Boolean).join(' ')
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** Minutes between two timestamps, or null when either is missing or the order is wrong. */
const minutesBetween = (a, b) => {
  if (!a || !b) return null
  const m = (new Date(b) - new Date(a)) / 60000
  return Number.isFinite(m) && m > 0 && m < 24 * 60 ? m : null
}

/** Attendance figures for one session. Unmarked rows count as booked, not absent. */
export function attendanceSummary(rows = []) {
  const present = rows.filter(r => PRESENT.includes(r.status))
  const absent = rows.filter(r => r.status === 'absent')
  const booked = rows.length
  const stays = present.map(r => minutesBetween(r.signed_in_at, r.signed_out_at)).filter(m => m != null)
  const avgStay = stays.length ? Math.round(stays.reduce((s, m) => s + m, 0) / stays.length) : null
  const reasons = {}
  absent.forEach(r => {
    const why = clean(r.absence_reason)
    if (why && why !== 'No reason provided') reasons[why] = (reasons[why] || 0) + 1
  })
  return {
    booked,
    present: present.length,
    absent: absent.length,
    unmarked: booked - present.length - absent.length,
    rate: booked ? Math.round((present.length / booked) * 100) : null,
    avgStay,
    absenceReasons: Object.entries(reasons).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n),
    presentNames: present.map(r => fullName(r.children)).filter(Boolean).sort((a, b) => a.localeCompare(b)),
  }
}

const stayLabel = m => (m == null ? null : m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`)

/** The team that was there: staff first, then volunteers, with the lead marked. */
export function teamList({ session, staff = [], people = [], volunteers = [] }) {
  const person = id => people.find(p => p.id === id)
  const vol = id => volunteers.find(v => v.id === id)
  const out = []
  const seen = new Set()
  if (session?.lead_staff_id && person(session.lead_staff_id)) {
    out.push({ name: person(session.lead_staff_id).full_name, role: 'Lead' })
    seen.add(`u:${session.lead_staff_id}`)
  }
  staff.forEach(r => {
    if (r.attended === false) return
    const key = r.user_id ? `u:${r.user_id}` : r.volunteer_id ? `v:${r.volunteer_id}` : null
    if (!key || seen.has(key)) return
    seen.add(key)
    const name = r.user_id ? person(r.user_id)?.full_name : fullName(vol(r.volunteer_id))
    if (name) out.push({ name, role: r.volunteer_id ? 'Volunteer' : (clean(r.role) || 'Staff') })
  })
  return out
}

/** Score words for a 1–5 rating, so a printed number still says something. */
const SCORE = { 1: 'poor', 2: 'mixed', 3: 'solid', 4: 'good', 5: 'excellent' }
const score = n => (n ? `${n}/5` : null)

// Answers from the feedback forms. A select answer is counted, a written one is
// quoted; a name question is never shown in the shareable copy.
export const isIdentityField = f => f.quickReview === 'name' || /\b(name|nickname|surname|phone|mobile|e-?mail|postcode)\b/i.test(f.label || '')

export function feedbackSummary(submissions = [], forms = [], { includeNames = false } = {}) {
  const byForm = new Map()
  submissions.forEach(s => {
    const form = forms.find(f => f.id === s.form_id) || { id: s.form_id, name: 'Form', fields: [] }
    if (!byForm.has(form.id)) byForm.set(form.id, { form, replies: [] })
    byForm.get(form.id).replies.push(s)
  })
  return [...byForm.values()].map(({ form, replies }) => {
    const fields = reviewFields(form)
    const choice = fields.filter(f => ['select', 'radio', 'rating', 'checkbox'].includes(f.type) && !isIdentityField(f))
    const written = fields.filter(f => ['textarea', 'text'].includes(f.type) && !isIdentityField(f))
    const counts = choice.map(f => {
      const tally = {}
      replies.forEach(r => {
        const v = r.data?.[f.label]
        const vals = Array.isArray(v) ? v : v == null || v === '' ? [] : [String(v)]
        vals.forEach(x => { tally[x] = (tally[x] || 0) + 1 })
      })
      const order = Array.isArray(f.options) ? f.options : []
      const rows = Object.entries(tally).map(([label, n]) => ({ label, n }))
        .sort((a, b) => (order.indexOf(a.label) + 1 || 99) - (order.indexOf(b.label) + 1 || 99) || b.n - a.n)
      return { question: f.label, rows, answered: rows.reduce((s, r) => s + r.n, 0) }
    }).filter(q => q.answered)
    const quotes = []
    written.forEach(f => {
      replies.forEach(r => {
        const v = clean(r.data?.[f.label])
        if (v.length >= 3) {
          const who = includeNames ? clean(r.submitted_name || r.data?.['Your name'] || r.data?.['Your name (optional)']) : ''
          quotes.push({ question: f.label, text: v, who })
        }
      })
    })
    return { name: form.name || 'Form', purpose: form.purpose || '', replies: replies.length, counts, quotes }
  })
}

const OPEN = a => a.status !== 'completed'

const londonTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })
function attendanceTimes(row) {
  if (!row) return ''
  const clock = time => time && Number.isFinite(Date.parse(time)) ? londonTime.format(new Date(time)) : ''
  const start = clock(row.signed_in_at)
  const end = clock(row.signed_out_at)
  const duration = stayLabel(minutesBetween(row.signed_in_at, row.signed_out_at))
  return [start && `Signed in at ${start}`, end && `Signed out at ${end}`, duration].filter(Boolean).join(' · ')
}

export function reportParticipants(rows = []) {
  return rows.filter(r => PRESENT.includes(r.status) && r.child_id && fullName(r.children))
    .map(r => ({ id: r.child_id, name: fullName(r.children) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// Use the same scope for the paper and the clipboard. A free-text name on
// a QR reply is never evidence that it belongs to a particular attendee.
export function sessionContent(data, { participant = '', includeFeedback = true, includeReflections = true } = {}) {
  const individual = participant && participant !== 'all'
  const audiences = new Map((data.forms || []).map(f => [f.id, audienceOf(f)]))
  const eligible = !individual || reportParticipants(data.attendance).some(p => p.id === participant)
  const linked = (data.submissions || []).filter(r => r.session_id && r.session_id === data.session?.id && audiences.get(r.form_id))
  const feedback = linked.filter(r => audiences.get(r.form_id) !== 'staff' && (!individual || (eligible && r.linked_child_id === participant)))
  const team = linked.filter(r => audiences.get(r.form_id) === 'staff')
  return {
    replies: [...(includeFeedback ? feedback : []), ...(includeReflections ? team : [])],
    feedbackCount: feedback.length,
    teamCount: team.length,
    reflection: includeReflections ? data.reflection : null,
    actions: (data.actions || []).filter(a => includeReflections || !a.reflection_id),
  }
}

/**
 * Everything the report shows, as a spec the shared document renderer draws.
 *
 * `data` is what loadSessionReport returns. `today` is passed in so overdue
 * actions are decided the same way in a test as on the page.
 */
export function buildSessionReport(data, options = {}) {
  const { terms = {}, includeNames = false, includeReflections = true, includeFeedback = true,
    participant = includeNames ? 'all' : '', today = londonDate() } = options
  const t = { session: 'session', Session: 'Session', person: 'participant', people: 'young people', People: 'Young People', ...terms }
  const { session = {}, project = null, attendance = [], outcomes = [], forms = [], injuries = 0, concerns = 0 } = data || {}
  const { reflection, actions, replies, feedbackCount, teamCount } = sessionContent(data || {}, options)
  const att = attendanceSummary(attendance)
  const individual = participant && participant !== 'all'
  const selected = individual ? reportParticipants(attendance).find(p => p.id === participant) : null
  if (participant !== 'all') att.presentNames = selected ? [selected.name] : []
  const counted = headcountTotal(data?.headcount)
  const team = teamList(data || {})
  const owners = data?.people || []
  const plan = withTimes(normalisePlan(session.plan), session.start_time)
  const feedback = feedbackSummary(replies, forms, { includeNames })
  const sections = []

  // ── At a glance ─────────────────────────────────────────────
  const when = [longDate(session.session_date), [hhmm(session.start_time), hhmm(session.end_time)].filter(Boolean).join('–')].filter(Boolean).join(', ')
  const where = clean(session.location) || clean(session.meeting_point)
  const glance = []
  glance.push(`${t.Session} held ${when}${where ? ` at ${where}` : ''}${project?.name ? `, part of ${project.name}` : ''}.`)
  if (att.booked) {
    glance.push(`${plural(att.present, t.person || 'person', t.people)} attended out of ${att.booked} expected${att.rate != null ? ` (${att.rate}%)` : ''}.`)
  } else if (!counted) {
    glance.push(`No register was taken for this ${t.session}.`)
  }
  if (counted) glance.push(`${counted} counted at the door without names (${data.headcount.new} new, ${data.headcount.returning} returning)${att.present ? `, as well as the ${att.present} signed in by name` : ''}.${data.headcount.correctedAt ? ' The headcount was corrected after the session.' : ''}`)
  if (reflection?.overall_rating) glance.push(`The ${t.session} lead rated it ${reflection.overall_rating} out of 5 (${SCORE[reflection.overall_rating]}).`)
  else if (includeReflections && !reflection && !data?.reflectionUnavailable) glance.push(`The ${t.session} lead has not written a reflection yet.`)
  if (includeFeedback && feedbackCount) glance.push(`${plural(feedbackCount, 'feedback reply', 'feedback replies')} ${individual ? 'linked to this ' + t.person : 'received'}.`)
  if (includeReflections && teamCount) glance.push(`${plural(teamCount, 'team reflection', 'team reflections')} received.`)
  if (selected) sections.push({
    title: t.Person || 'Participant',
    prose: [`${selected.name} attended.`, attendanceTimes(attendance.find(row => row.child_id === selected.id && PRESENT.includes(row.status))),
      `Attendance totals and reflections cover the whole ${t.session}.`,
      includeFeedback && !data.feedbackUnavailable && !feedbackCount ? `No feedback was linked to this ${t.person}.` : null],
  })

  sections.push({
    title: 'At a glance',
    prose: glance,
    figures: [
      { label: `${t.People} attended`, value: String(att.present + counted), note: counted ? `${counted} counted at the door` : undefined },
      counted > 0 && { label: 'New at the door', value: String(data.headcount.new), note: `${data.headcount.returning} returning` },
      att.rate != null && { label: 'Attendance', value: `${att.rate}%`, note: `${att.booked} expected` },
      team.length > 0 && { label: 'Team on the day', value: String(team.length) },
      reflection?.overall_rating ? { label: 'Lead rating', value: `${reflection.overall_rating}/5` } : null,
    ],
  })

  // ── Attendance ──────────────────────────────────────────────
  if (att.booked) {
    const bullets = []
    if (att.absent) bullets.push(`${plural(att.absent, 'absence', 'absences')} recorded.`)
    if (att.unmarked) bullets.push(`${att.unmarked} left unmarked when the register closed.`)
    if (att.avgStay != null) bullets.push(`On average people stayed ${stayLabel(att.avgStay)}.`)
    if (includeNames) att.absenceReasons.slice(0, 4).forEach(r => bullets.push(`Absent: ${r.label} (${r.n}).`))
    if (clean(reflection?.attendance_notes)) bullets.push(clean(reflection.attendance_notes))
    if (bullets.length || (participant === 'all' && att.presentNames.length)) sections.push({
      title: 'Attendance',
      hint: participant === 'all' && att.presentNames.length ? `Internal copy · ${t.people} who attended` : null,
      prose: [participant === 'all' && att.presentNames.length ? att.presentNames.join(', ') : null],
      bullets,
    })
  }

  // ── What ran ────────────────────────────────────────────────
  if (plan.length) {
    sections.push({
      title: 'What ran',
      hint: `The running order from the ${t.session} plan.`,
      table: {
        columns: [{ key: 'label', label: 'Activity' }, { key: 'kind', label: 'Type' }, { key: 'time', label: 'Time' }],
        rows: plan.map(b => ({ label: b.title || kindOf(b.kind).label, kind: kindOf(b.kind).label, time: b.start ? `${b.start}–${b.end}` : `${b.minutes} min` })),
      },
    })
  }

  // ── Team ────────────────────────────────────────────────────
  if (team.length && (includeNames || clean(reflection?.staffing_notes))) {
    sections.push({
      title: 'Team',
      ranked: includeNames ? { rows: team.map(m => ({ label: m.name, value: m.role })) } : null,
      prose: [clean(reflection?.staffing_notes)],
    })
  }

  // ── How it went (the lead's reflection) ─────────────────────
  if (reflection) {
    // Scores as a sentence, so they lead the section rather than trail the notes.
    const scores = [
      reflection.overall_rating && `overall ${score(reflection.overall_rating)}`,
      reflection.engagement_rating && `engagement ${score(reflection.engagement_rating)}`,
      reflection.inclusion_rating && `inclusion ${score(reflection.inclusion_rating)}`,
    ].filter(Boolean)
    const prose = [
      scores.length ? `Scored ${scores.join(', ')}.` : null,
      reflection.would_repeat === true ? `The lead would run this ${t.session} again as it was.`
        : reflection.would_repeat === false ? `The lead would run this ${t.session} again with changes.` : null,
    ]
    const bullets = []
    if (clean(reflection.what_went_well)) bullets.push(`Went well: ${clean(reflection.what_went_well)}`)
    if (clean(reflection.what_could_improve)) bullets.push(`To change: ${clean(reflection.what_could_improve)}`)
    if (clean(reflection.behaviour_notes)) bullets.push(`Group: ${clean(reflection.behaviour_notes)}`)
    if (clean(reflection.reflection)) bullets.push(clean(reflection.reflection))
    if ((reflection.learning_tags || []).length) bullets.push(`Themes: ${reflection.learning_tags.join(', ')}.`)
    sections.push({ title: 'How it went', hint: `From the ${t.session} lead's reflection.`, prose, bullets })
  }

  // ── Outcomes ────────────────────────────────────────────────
  const observed = reflection?.outcomes_observed || []
  if (outcomes.length || observed.length || clean(reflection?.evidence_notes)) {
    const planned = [...new Set(outcomes)]
    const rows = [...new Set([...planned, ...observed])].map(o => ({
      label: o, planned: planned.includes(o) ? 'Yes' : '—', seen: observed.includes(o) ? 'Seen' : 'Not seen',
    }))
    sections.push({
      title: 'Outcomes',
      hint: reflection ? 'Planned outcomes, and which the lead saw happen.' : 'Planned outcomes.',
      table: rows.length ? { columns: [{ key: 'label', label: 'Outcome' }, { key: 'planned', label: 'Planned' }, ...(reflection ? [{ key: 'seen', label: 'Observed', strong: true }] : [])], rows } : null,
      prose: [clean(reflection?.evidence_notes) && `Evidence: ${clean(reflection.evidence_notes)}`],
    })
  }

  // ── What people said ────────────────────────────────────────
  const voice = includeFeedback && !individual ? clean(reflection?.participant_voice) : ''
  if (voice || feedback.length) {
    const bullets = []
    if (voice) bullets.push(`“${voice.replace(/^["“]|["”]$/g, '')}” (noted by the lead)`)
    feedback.forEach(f => {
      if (feedback.length > 1 || individual) bullets.push(f.name)
      f.counts.forEach(q => bullets.push(`${q.question} ${q.rows.map(r => `${r.label} ${r.n}`).join(' · ')}`))
      f.quotes.slice(0, 8).forEach(q => bullets.push(`“${q.text}”${q.who ? ` (${q.who})` : ''}`))
    })
    sections.push({
      title: 'What people said',
      hint: feedback.length ? feedback.map(f => `${f.name}: ${plural(f.replies, 'reply', 'replies')}`).join(' · ') : null,
      bullets,
    })
  }

  // ── Next steps ──────────────────────────────────────────────
  if (actions.length) {
    const ownerName = id => owners.find(p => p.id === id)?.full_name
    sections.push({
      title: 'Next steps',
      table: {
        columns: [
          { key: 'label', label: 'Action' },
          ...(includeNames ? [{ key: 'owner', label: 'Owner' }] : []),
          { key: 'due', label: 'Due' },
          { key: 'status', label: 'Status', strong: true },
        ],
        rows: actions.map(a => ({
          label: a.title,
          ...(includeNames ? { owner: ownerName(a.owner_id) || '—' } : {}),
          due: a.due_date ? shortDate(a.due_date) : '—',
          status: !OPEN(a) ? 'Done' : a.due_date && a.due_date < today ? 'Overdue' : 'Open',
        })),
      },
    })
  }

  // ── Internal only: incidents and safeguarding ───────────────
  if (includeNames && (injuries || concerns || reflection?.safeguarding_flag)) {
    sections.push({
      title: 'Incidents and safeguarding',
      hint: 'Internal copy only. Details stay in the accident book and the Safeguarding Hub.',
      bullets: [
        injuries ? `${plural(injuries, 'accident book entry', 'accident book entries')} linked to this ${t.session}.` : null,
        concerns ? `${plural(concerns, 'concern', 'concerns')} raised.` : null,
        reflection?.safeguarding_flag ? 'The lead flagged this for safeguarding follow-up.' : null,
      ],
    })
  }

  const docTitle = clean(session.title) || `${t.Session} report`
  const subtitle = [includeNames || participant ? 'INTERNAL COPY' : '', when, where, project?.name].filter(Boolean).join(' · ')
  return { docTitle, subtitle, sections, attendance: att, feedback, team }
}

/**
 * A short plain-text version for an email or WhatsApp message. Never carries
 * names, whatever copy is on screen.
 */
export function sessionReportText(data, options = {}) {
  const { terms = {}, includeFeedback = true, includeReflections = true, participant } = options
  const t = { Session: 'Session', person: 'participant', people: 'young people', ...terms }
  const { session = {} } = data || {}
  const { reflection, actions, feedbackCount, teamCount } = sessionContent(data || {}, options)
  const att = attendanceSummary(data?.attendance || [])
  const lines = [`${clean(session.title) || `${t.Session} report`} · ${longDate(session.session_date)}`]
  if (att.booked) lines.push(`Attendance: ${att.present} of ${att.booked} ${t.people}${att.rate != null ? ` (${att.rate}%)` : ''}`)
  if (headcountTotal(data?.headcount)) lines.push(`Counted at the door: ${headcountTotal(data.headcount)} (${headcountWords(data.headcount)})`)
  if (includeFeedback && feedbackCount) lines.push(`Feedback replies${participant && participant !== 'all' ? ' linked to the selected ' + (t.person || 'participant') : ''}: ${feedbackCount}`)
  if (includeReflections && teamCount) lines.push(`Team reflections: ${teamCount}`)
  if (reflection?.overall_rating) lines.push(`Lead rating: ${reflection.overall_rating}/5`)
  if (clean(reflection?.what_went_well)) lines.push(`Went well: ${clean(reflection.what_went_well)}`)
  if (clean(reflection?.what_could_improve)) lines.push(`To change: ${clean(reflection.what_could_improve)}`)
  if (includeFeedback && (!participant || participant === 'all') && clean(reflection?.participant_voice)) lines.push(`They said: “${clean(reflection.participant_voice).replace(/^["“]|["”]$/g, '')}”`)
  const open = actions.filter(OPEN)
  if (open.length) lines.push(`Next steps: ${open.map(a => a.title).join('; ')}`)
  return lines.join('\n')
}
