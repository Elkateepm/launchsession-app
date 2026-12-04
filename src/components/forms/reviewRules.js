// Post-session reviews: what people said about each session that has run, as
// figures a screen can draw. Kept apart from the screen so it is tested here.
//
// A review is made of what is already stored: replies to any form sent for the
// session (form_submissions.session_id), including the Quick review a QR code
// on Home collects, and the lead's own reflection (session_reflections).
// Nothing here writes.

import { audienceOf } from './sessionFeedback'
import { londonDate } from '../../lib/sessionPhase'

// ─── the Quick review ────────────────────────────────────────────────

// Three taps on a phone at the end of a session. `purpose` is what finds it
// again, so renaming the form keeps it working.
export const QUICK_PURPOSE = 'Quick review'
export const QUICK_TEMPLATE = {
  name: 'Quick review',
  desc: 'Three quick taps on how today went. No sign-in, no names needed.',
  fields: [
    { type: 'select', label: 'How was today?', required: true, options: ['Loved it', 'Liked it', 'It was OK', 'Not for me'] },
    { type: 'select', label: 'Would you come again?', options: ['Yes', 'Maybe', 'No'] },
    { type: 'textarea', label: 'The best bit, or one thing to change (optional)' },
  ],
}

/** The live, public Quick review form, or null when there is none to use. */
export function quickReviewForm(forms = [], today = londonDate()) {
  const usable = f => f.purpose === QUICK_PURPOSE
    && (f.status || (f.is_active ? 'active' : 'draft')) === 'active'
    && (f.visibility || 'public') === 'public'
    && (!f.closing_date || f.closing_date >= today)
  return forms.filter(usable).sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')))[0] || null
}

export function quickReviewRow({ orgId, userId, now = new Date() }) {
  return {
    org_id: orgId, name: QUICK_TEMPLATE.name, description: QUICK_TEMPLATE.desc, purpose: QUICK_PURPOSE, tag: 'Survey',
    fields: QUICK_TEMPLATE.fields.map((f, i) => ({ ...f, id: `q_${now.getTime()}_${i}` })),
    visibility: 'public', status: 'active', is_active: true, updated_by: userId || null,
  }
}

// ─── how a reply felt ────────────────────────────────────────────────

const isName = label => /\bname\b/i.test(label || '')
// Answers that say nothing about how it went: left out of the scale.
const NEUTRAL = /^(not sure|n\/?a|prefer not|don'?t know)/i

/**
 * The question a form's mood is read from: its first multiple-choice question
 * with a scale (the ready-made forms all open with one). Options are written
 * best first, so the first option is the happiest.
 */
export function headlineField(form) {
  const fields = Array.isArray(form?.fields) ? form.fields : []
  return fields.find(f => ['select', 'radio'].includes(f.type) && !isName(f.label)
    && (f.options || []).filter(o => !NEUTRAL.test(o)).length >= 2) || null
}

/** 0 (worst) to 1 (best), or null when the answer is not on the scale. */
export function scoreAnswer(field, value) {
  if (!field || value == null || value === '') return null
  const scale = (field.options || []).filter(o => !NEUTRAL.test(o))
  const i = scale.indexOf(String(value))
  if (i < 0) return null
  return scale.length === 1 ? 1 : 1 - i / (scale.length - 1)
}

export function replyScore(reply, form) {
  const field = headlineField(form)
  return field ? scoreAnswer(field, reply?.data?.[field.label]) : null
}

/** A lead's 1–5 rating on the same 0–1 scale. */
export const ratingScore = r => (r >= 1 && r <= 5 ? (r - 1) / 4 : null)

export const TONES = [
  { key: 'great', label: 'Great', min: 0.8, color: '#16A34A' },
  { key: 'good', label: 'Good', min: 0.55, color: '#0D9488' },
  { key: 'mixed', label: 'Mixed', min: 0.3, color: '#D97706' },
  { key: 'low', label: 'Hard going', min: -1, color: '#DC2626' },
]
export const toneOf = score => (score == null ? null : TONES.find(t => score >= t.min))

/** A 0–1 score as a mark out of 10, one decimal place. */
export const outOfTen = score => (score == null ? null : Math.round(score * 100) / 10)

// ─── one session's review ────────────────────────────────────────────

const clean = v => String(v ?? '').trim()
const GOOD_Q = /best|went well|worked|enjoy|like/i

/**
 * Per session that ran: who answered (by audience), the mood, a line worth
 * quoting and where it stands (not asked, waiting for replies, or in).
 */
export function buildReviews({ sessions = [], forms = [], submissions = [], reflections = [], asked = {} }) {
  const formById = new Map(forms.map(f => [f.id, f]))
  const bySession = new Map()
  for (const s of submissions) {
    if (!s.session_id) continue
    if (!bySession.has(s.session_id)) bySession.set(s.session_id, [])
    bySession.get(s.session_id).push(s)
  }
  const reflectionOf = new Map(reflections.map(r => [r.session_id, r]))

  return sessions.map(session => {
    const replies = bySession.get(session.id) || []
    const reflection = reflectionOf.get(session.id) || null
    const audiences = {}
    const tones = Object.fromEntries(TONES.map(t => [t.key, 0]))
    const scores = []
    let quote = null
    for (const r of replies) {
      const form = formById.get(r.form_id)
      const who = audienceOf(form) || 'other'
      audiences[who] = (audiences[who] || 0) + 1
      const score = replyScore(r, form)
      if (score != null) { scores.push(score); tones[toneOf(score).key] += 1 }
      if (!quote) {
        const written = (form?.fields || []).filter(f => f.type === 'textarea' && !isName(f.label))
        const pick = written.find(f => GOOD_Q.test(f.label) && clean(r.data?.[f.label]).length >= 8)
          || written.find(f => clean(r.data?.[f.label]).length >= 8)
        if (pick) quote = { text: clean(r.data[pick.label]), who }
      }
    }
    const lead = ratingScore(reflection?.overall_rating)
    if (lead != null) scores.push(lead)
    if (!quote && clean(reflection?.participant_voice).length >= 8) quote = { text: clean(reflection.participant_voice).replace(/^["“]|["”]$/g, ''), who: 'young' }
    if (!quote && clean(reflection?.what_went_well).length >= 8) quote = { text: clean(reflection.what_went_well), who: 'lead' }
    const score = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null
    const wasAsked = (asked[session.id]?.asked || []).length > 0
    const state = replies.length || reflection ? 'in' : wasAsked ? 'waiting' : 'todo'
    return { session, replies, reflection, audiences, tones, score, voices: scores.length, quote, state, asked: wasAsked }
  })
}

/**
 * The labels a finished session carries, in words: its mood when there is
 * one, whether people were asked and answered, and whether the lead wrote a
 * reflection. A score with "Not asked yet" beside it then reads as what it
 * is (the lead's rating) instead of a contradiction.
 */
export function reviewChips(review) {
  const chips = []
  const tone = toneOf(review?.score)
  if (tone) chips.push({ key: 'mood', text: `${outOfTen(review.score)}/10 · ${tone.label}`, tone: 'mood', color: tone.color })
  const n = review?.replies?.length || 0
  chips.push(n ? { key: 'feedback', text: `${n} ${n === 1 ? 'reply' : 'replies'}`, tone: 'ok', icon: '💬' }
    : review?.asked ? { key: 'feedback', text: 'Asked · no replies yet', tone: 'warn', icon: 'clock' }
      : { key: 'feedback', text: 'Not asked yet', tone: 'muted', icon: '📤' })
  if (review?.reflection) chips.push({ key: 'reflection', text: 'Reflection written', tone: 'ok', icon: '✏️' })
  return chips
}

// ─── across sessions ─────────────────────────────────────────────────

const dayDiff = (from, to) => Math.round((new Date(`${to}T12:00:00Z`) - new Date(`${from}T12:00:00Z`)) / 86400000)

/**
 * The headline figures: the average mood over the last 30 days and the 30
 * before it, how many sessions have any review, replies in, and the line of
 * moods the chart draws (oldest first).
 */
export function reviewPulse(reviews = [], today = londonDate(), points = 14) {
  const within = (r, from, to) => { const d = dayDiff(r.session.session_date, today); return d >= from && d < to }
  const avg = list => {
    const scored = list.filter(r => r.score != null)
    return scored.length ? scored.reduce((s, r) => s + r.score, 0) / scored.length : null
  }
  const recent = reviews.filter(r => within(r, 0, 30))
  const before = reviews.filter(r => within(r, 30, 60))
  const now = avg(recent)
  const then = avg(before)
  const line = reviews.filter(r => r.score != null).slice(0, points).reverse()
  return {
    score: now,
    change: now != null && then != null ? now - then : null,
    reviewed: recent.filter(r => r.state === 'in').length,
    sessions: recent.length,
    replies: recent.reduce((n, r) => n + r.replies.length, 0),
    toAsk: recent.filter(r => r.state === 'todo').length,
    line,
  }
}

// Words too common to say anything about a session.
const STOP = new Set(('a about after again all also am an and any are as at be because been but by can could did do does done dont '
  + 'for from get got had has have he her him his how i if in into is it its just like more most my no not of on one or our out '
  + 'really so some than that the their them then there they this to too up us very was we were what when which who will with '
  + 'would you your yes it was im ive lot lots bit thing things time today session sessions next much good great nice ok').split(' '))

/** Words people keep using in written answers, most used first (at least twice). */
export function commonWords(reviews = [], forms = [], limit = 10) {
  const formById = new Map(forms.map(f => [f.id, f]))
  const tally = new Map()
  for (const r of reviews) {
    for (const reply of r.replies) {
      const written = (formById.get(reply.form_id)?.fields || []).filter(f => f.type === 'textarea' && !isName(f.label))
      const seen = new Set()
      for (const f of written) {
        for (const w of clean(reply.data?.[f.label]).toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/)) {
          const word = w.replace(/^'+|'+$/g, '')
          if (word.length < 4 || STOP.has(word) || seen.has(word)) continue
          seen.add(word)
          tally.set(word, (tally.get(word) || 0) + 1)
        }
      }
    }
  }
  return [...tally].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([word, n]) => ({ word, n }))
}

/** Replies per week for each form, oldest week first, for a small chart on its card. */
export function replyWeeks(submissions = [], now = new Date(), weeks = 8) {
  const out = {}
  const end = now.getTime()
  for (const s of submissions) {
    const age = Math.floor((end - new Date(s.created_at).getTime()) / (7 * 86400000))
    if (!(age >= 0 && age < weeks)) continue
    if (!out[s.form_id]) out[s.form_id] = Array(weeks).fill(0)
    out[s.form_id][weeks - 1 - age] += 1
  }
  return out
}
