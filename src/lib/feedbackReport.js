// The feedback report: survey replies over a period, as a branded document to
// print or save as a PDF, and as a spreadsheet to download.
//
// Forms → Feedback shows how each session went on screen. This is the copy
// that leaves the app: for trustees, funders or a team meeting. So it opens as
// the shareable copy, with nobody named; names are a deliberate switch, and
// the page and the spreadsheet both say which copy they are.
//
// Pure: everything here is worked out from rows the Forms page already loaded,
// so it is tested without a database.

import { audienceOf } from '../components/forms/sessionFeedback'
import { replyScore, toneOf, outOfTen, TONES } from '../components/forms/reviewRules'
import { replierName } from '../components/forms/formsRules'
import { feedbackSummary, isIdentityField } from './sessionReport'
import { londonDate } from './sessionPhase'

export const ALL_FEEDBACK = 'feedback'

const AUDIENCE_LABEL = {
  staff: 'Team', young: null, parents: 'Parents', volunteers: 'Volunteers', quick: 'Quick review', other: 'Other forms',
}
const audienceLabel = (key, terms = {}) => (key === 'young' ? terms.People || 'Young people' : AUDIENCE_LABEL[key] || 'Other forms')

const clean = v => String(v ?? '').trim()
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The London calendar day a reply came in on. */
export const replyDay = r => (r?.created_at ? londonDate(new Date(r.created_at)) : '')

const longDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/**
 * Forms a report can be about: every survey that asks how something went
 * (together, as "All feedback forms"), then each form on its own.
 */
export function reportableForms(forms = [], submissions = []) {
  const counted = new Set(submissions.map(s => s.form_id))
  return forms.filter(f => counted.has(f.id))
}

/** The replies one report covers. */
export function reportReplies({ forms = [], submissions = [], formId = ALL_FEEDBACK, sessionId = 'all', from = '', to = '' }) {
  const feedback = new Set(forms.filter(f => audienceOf(f)).map(f => f.id))
  const known = new Set(forms.map(f => f.id))
  return submissions.filter(s => {
    if (!known.has(s.form_id)) return false
    if (formId === ALL_FEEDBACK ? !feedback.has(s.form_id) : s.form_id !== formId) return false
    if (sessionId !== 'all' && s.session_id !== sessionId) return false
    const day = replyDay(s)
    if (from && day < from) return false
    if (to && day > to) return false
    return true
  })
}

/** A sensible period to open on: from the first reply in scope (a year back at most) to today. */
export function defaultPeriod(replies = [], today = londonDate()) {
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
  const first = replies.map(replyDay).filter(Boolean).sort()[0]
  return { from: first && first > yearAgo ? first : yearAgo, to: today }
}

// Week (Monday) or month a day belongs to, for the mood line.
function bucketOf(day, byWeek) {
  if (!byWeek) return { key: day.slice(0, 7), label: new Date(`${day.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) }
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  const key = d.toISOString().slice(0, 10)
  return { key, label: `w/c ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` }
}

const mean = list => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)

/**
 * Everything the document shows. `replies` are already filtered by
 * reportReplies; `reflections` are the leads' own, for sessions in the report.
 */
export function buildFeedbackReport({
  replies = [], forms = [], sessions = [], reflections = [], formId = ALL_FEEDBACK, sessionId = 'all',
  from = '', to = '', includeNames = false, terms = {},
}) {
  const formById = new Map(forms.map(f => [f.id, f]))
  const sessionById = new Map(sessions.map(s => [s.id, s]))
  const form = formId === ALL_FEEDBACK ? null : formById.get(formId) || null
  const session = sessionId === 'all' ? null : sessionById.get(sessionId) || null
  const sessionWord = terms.session || 'session'
  const sessionsWord = terms.sessions || 'sessions'

  const scored = replies.map(r => ({ r, score: replyScore(r, formById.get(r.form_id)) }))
  const scores = scored.map(x => x.score).filter(s => s != null)
  const sessionIds = [...new Set(replies.map(r => r.session_id).filter(Boolean))]
  const leadRatings = reflections.filter(x => sessionIds.includes(x.session_id) && x.overall_rating >= 1)
  const mood = mean(scores)
  const tone = toneOf(mood)

  const tones = Object.fromEntries(TONES.map(t => [t.key, 0]))
  scores.forEach(s => { tones[toneOf(s).key] += 1 })

  const audiences = {}
  replies.forEach(r => { const k = audienceOf(formById.get(r.form_id)) || 'other'; audiences[k] = (audiences[k] || 0) + 1 })

  // The mood line: by week over two months or less, by month beyond that.
  const days = replies.map(replyDay).filter(Boolean).sort()
  const span = days.length ? (Date.parse(`${days[days.length - 1]}T12:00:00Z`) - Date.parse(`${days[0]}T12:00:00Z`)) / 86400000 : 0
  const byWeek = span <= 62
  const buckets = new Map()
  scored.forEach(({ r, score }) => {
    if (score == null) return
    const b = bucketOf(replyDay(r), byWeek)
    if (!buckets.has(b.key)) buckets.set(b.key, { label: b.label, list: [] })
    buckets.get(b.key).list.push(score)
  })
  const moodLine = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([, b]) => ({ label: b.label, value: outOfTen(mean(b.list)) }))

  // Each session that has replies: when, how many, how it felt.
  const sessionRows = sessionIds.map(id => {
    const s = sessionById.get(id)
    const own = scored.filter(x => x.r.session_id === id)
    const m = mean(own.map(x => x.score).filter(v => v != null))
    return {
      id, title: s?.title || `Unknown ${sessionWord}`, date: s?.session_date || '',
      replies: own.length, mood: m == null ? null : outOfTen(m), tone: toneOf(m)?.label || '',
    }
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)))

  const groups = feedbackSummary(replies, forms, { includeNames }).sort((a, b) => b.replies - a.replies)

  const title = form ? form.name : session ? `Feedback: ${session.title}` : 'Feedback report'
  const period = from && to ? `${longDate(from)} to ${longDate(to)}` : ''
  const subtitle = [form && session ? `${session.title}` : null, period, plural(replies.length, 'reply', 'replies')].filter(Boolean).join(' · ')

  const figures = [
    { label: replies.length === 1 ? 'reply' : 'replies', value: String(replies.length) },
    sessionIds.length ? { label: `${sessionsWord} with feedback`, value: String(sessionIds.length) } : null,
    mood != null ? { label: `average mood out of 10, from ${plural(scores.length, 'scored reply', 'scored replies')}`, value: String(outOfTen(mood)), note: tone.label } : null,
    leadRatings.length ? { label: `average lead rating out of 5 (${plural(leadRatings.length, 'reflection')})`, value: (mean(leadRatings.map(x => x.overall_rating))).toFixed(1) } : null,
  ].filter(Boolean)

  const summary = []
  if (!replies.length) summary.push('No replies came in for this selection.')
  else {
    summary.push(`${plural(replies.length, 'person', 'people')} answered${groups.length > 1 ? ` across ${plural(groups.length, 'form')}` : ''}${sessionIds.length ? `, about ${plural(sessionIds.length, sessionWord, sessionsWord)}` : ''}.`)
    if (mood != null) {
      const best = TONES.filter(t => tones[t.key]).sort((a, b) => tones[b.key] - tones[a.key])[0]
      summary.push(`The overall mood was ${tone.label.toLowerCase()} at ${outOfTen(mood)} out of 10, and the most common feeling was “${best.label.toLowerCase()}” (${Math.round((tones[best.key] / scores.length) * 100)}% of scored replies).`)
    }
  }

  return {
    title, subtitle, period, figures, summary,
    tones: TONES.map(t => ({ label: t.label, n: tones[t.key] })),
    scoredCount: scores.length,
    audiences: Object.entries(audiences).map(([k, n]) => ({ label: audienceLabel(k, terms), n })).sort((a, b) => b.n - a.n),
    moodLine: moodLine.length > 1 ? moodLine : [],
    moodBy: byWeek ? 'week' : 'month',
    sessions: sessionRows,
    groups,
    includeNames,
  }
}

const show = v => {
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.join(', ')
  if (v && typeof v === 'object') return JSON.stringify(v)
  return v == null ? '' : String(v)
}

/**
 * The spreadsheet: a Summary sheet and a Replies sheet, as arrays of rows.
 * Each opens with the organisation, the report and the period, so a copy that
 * is passed on still says whose it is and what it covers.
 */
export function feedbackSheets({ report, replies = [], forms = [], sessions = [], org = {}, generatedAt = new Date() }) {
  const formById = new Map(forms.map(f => [f.id, f]))
  const sessionById = new Map(sessions.map(s => [s.id, s]))
  const stamp = generatedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })
  const copy = report.includeNames ? 'INTERNAL COPY: contains names. Do not share outside the organisation.' : 'Shareable copy: nobody is named.'
  const head = [[org.name || 'Your organisation'], [report.title], [report.period || ''], [`Produced on ${stamp}. ${copy}`], []]

  const summary = [...head, ['At a glance'], ...report.figures.map(f => [f.label, f.value, f.note || ''])]
  if (report.scoredCount) summary.push([], ['How replies felt', 'Replies'], ...report.tones.map(t => [t.label, t.n]))
  if (report.audiences.length) summary.push([], ['Who answered', 'Replies'], ...report.audiences.map(a => [a.label, a.n]))
  report.groups.forEach(g => {
    g.counts.forEach(q => {
      summary.push([], [`${g.name}: ${q.question}`, 'Replies', 'Share'])
      q.rows.forEach(r => summary.push([r.label, r.n, q.answered ? `${Math.round((r.n / q.answered) * 100)}%` : '']))
    })
  })

  // Questions in each form's own order, then anything since removed.
  const questions = []
  const usedForms = [...new Set(replies.map(r => r.form_id))].map(id => formById.get(id)).filter(Boolean)
  const privateLabels = new Set(usedForms.flatMap(f => (f.fields || []).filter(isIdentityField).map(q => q.label)))
  const add = label => {
    if (!report.includeNames && (privateLabels.has(label) || isIdentityField({ label }))) return
    if (label && !questions.includes(label)) questions.push(label)
  }
  usedForms.forEach(f => (f.fields || []).forEach(q => { if (!['heading', 'paragraph', 'section'].includes(q.type)) add(q.label) }))
  replies.forEach(r => Object.keys(r.data || {}).forEach(add))

  const columns = ['Date', 'Time', 'Form', 'Session', 'Session date', ...(report.includeNames ? ['Name'] : []), 'Mood /10', ...questions]
  const rows = [...replies].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(r => {
    const f = formById.get(r.form_id)
    const s = r.session_id ? sessionById.get(r.session_id) : null
    const at = new Date(r.created_at)
    const score = replyScore(r, f)
    return [
      shortDate(replyDay(r)),
      at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }),
      f?.name || 'Form', s?.title || '', s?.session_date ? shortDate(s.session_date) : '',
      ...(report.includeNames ? [replierName(r)] : []),
      score == null ? '' : outOfTen(score),
      ...questions.map(q => clean(show(r.data?.[q]))),
    ]
  })
  return { summary, replies: [...head, columns, ...rows], headerRow: head.length, columns }
}

/** "Livity Feedback report 1 Sep 2026 to 8 Dec 2026.xlsx", safe on every system. */
export function feedbackFileName(org, report, from, to, ext = 'xlsx') {
  const raw = [org?.name, report.title, from && to ? `${shortDate(from)} to ${shortDate(to)}` : ''].filter(Boolean).join(' ')
  return `${raw.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120)}.${ext}`
}

