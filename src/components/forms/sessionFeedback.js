// Asking people how a session went: the rules, kept out of the screen so they
// are tested here rather than by clicking.
//
// Nothing here is a new kind of form. A reflection or feedback form is an
// ordinary public form; what makes it about a session is the link, which
// carries `?s=<session id>` so each reply is stored against that session. That
// way one form serves every session, instead of a copy per week.
//
// The written reflection a session lead makes (session_reflections) stays where
// it is. These forms gather everyone else's view to set beside it.

import { sessionPhase, londonDate } from '../../lib/sessionPhase'
import { toWaNumber } from '../../lib/whatsapp'

// `purpose` is stored on the form, so renaming it later does not change who it
// is for. The questions are written for the person answering them.
export const AUDIENCES = [
  {
    key: 'staff', purpose: 'Team reflection', kind: 'reflection', icon: 'team', color: '#7C3AED',
    label: () => 'Team', hint: 'Staff reflect on how it ran',
    template: {
      name: 'Team reflection', icon: '📝', category: 'after', desc: 'Two minutes for staff to say how the session ran.',
      fields: [
        { type: 'text', label: 'Your name', required: true },
        { type: 'select', label: 'How did it go overall?', required: true, options: ['Brilliant', 'Good', 'OK', 'Hard going'] },
        { type: 'textarea', label: 'What worked well?' },
        { type: 'textarea', label: 'What would you do differently next time?' },
        { type: 'select', label: 'Did we have enough people on?', options: ['Yes', 'Just about', 'No'] },
        { type: 'textarea', label: 'Is there anything to follow up?' },
      ],
    },
  },
  {
    key: 'young', purpose: 'Young people feedback', kind: 'feedback', icon: '🙂', color: '#BE185D',
    label: terms => terms.People || 'Young people', hint: 'What they enjoyed and would change',
    template: {
      name: 'How was it?', icon: '🙂', category: 'after', desc: 'Quick questions for the young people who came.',
      fields: [
        { type: 'text', label: 'Your name (optional)' },
        { type: 'select', label: 'How much did you enjoy it?', required: true, options: ['Loved it', 'Liked it', 'It was OK', 'Not for me'] },
        { type: 'select', label: 'Did you feel safe and welcome?', required: true, options: ['Yes', 'Mostly', 'Not really'] },
        { type: 'textarea', label: 'What was the best bit?' },
        { type: 'textarea', label: 'What should we change?' },
      ],
    },
  },
  {
    key: 'parents', purpose: 'Parent feedback', kind: 'feedback', icon: 'parents', color: '#0369A1',
    label: () => 'Parents and carers', hint: 'How it was for their child',
    template: {
      name: 'How was it for your child?', icon: '👨‍👩‍👧', category: 'after', desc: 'A short check-in with parents and carers.',
      fields: [
        { type: 'text', label: 'Your name (optional)' },
        { type: 'select', label: 'Did your child enjoy it?', required: true, options: ['Loved it', 'Liked it', 'It was OK', 'Not really', 'Not sure'] },
        { type: 'select', label: 'Did you have the information you needed?', options: ['Yes', 'Mostly', 'No'] },
        { type: 'textarea', label: 'What did they tell you about it?' },
        { type: 'textarea', label: 'What could we do better?' },
      ],
    },
  },
  {
    key: 'volunteers', purpose: 'Volunteer feedback', kind: 'feedback', icon: 'volunteers', color: '#B45309',
    label: () => 'Volunteers', hint: 'How supported they felt',
    template: {
      name: 'How was volunteering?', icon: '❤️', category: 'after', desc: 'Find out how the session was for your volunteers.',
      fields: [
        { type: 'text', label: 'Your name (optional)' },
        { type: 'select', label: 'How was it for you?', required: true, options: ['Loved it', 'Good', 'OK', 'Not great'] },
        { type: 'select', label: 'Did you know what you were there to do?', options: ['Yes', 'Mostly', 'No'] },
        { type: 'textarea', label: 'What went well?' },
        { type: 'textarea', label: 'What would help you next time?' },
      ],
    },
  },
]

export const SESSION_TEMPLATES = AUDIENCES.map(a => ({ ...a.template, purpose: a.purpose }))

export const audienceByKey = key => AUDIENCES.find(a => a.key === key) || null

// ─── session feedback forms are not library forms ────────────────────
//
// "Ask how it went" and the Quick review QR need a form row (replies point at
// one), but nobody made it on purpose and nobody looks for it among the
// sign-up and consent forms. So the forms made for them -- recognised by their
// `purpose` -- live on the Feedback page, one per audience, and stay out of
// "Your forms". A form someone built themselves is never hidden, whatever it
// is called.
export const QUICK_PURPOSE = 'Quick review'
const SESSION_PURPOSES = new Set([...AUDIENCES.map(a => a.purpose), QUICK_PURPOSE])
export const isSessionForm = form => !!form && SESSION_PURPOSES.has(form.purpose)
export const libraryForms = (forms = []) => forms.filter(f => !isSessionForm(f))

/** The session feedback form in use for one audience: live first, then newest. */
export function sessionFormFor(audience, forms = []) {
  const purpose = audience === 'quick' ? QUICK_PURPOSE : audienceByKey(audience)?.purpose
  if (!purpose) return null
  const live = f => (f.status || (f.is_active ? 'active' : 'draft')) === 'active'
  const stamp = f => f.updated_at || f.created_at || ''
  return forms.filter(f => f.purpose === purpose)
    .sort((a, b) => live(b) - live(a) || stamp(b).localeCompare(stamp(a)))[0] || null
}

// ─── which forms ask how it went ─────────────────────────────────────

const ASKS = /feedback|reflection|debrief|evaluation|how was/
// Read from the name only for forms made before `purpose` said who they were for.
const WHO = [
  [/volunteer/, 'volunteers'],
  [/parent|carer|famil/, 'parents'],
  [/staff|team|debrief/, 'staff'],
]

/** Who a form asks about how things went, or null when it does something else. */
export function audienceOf(form) {
  if (!form || form.updates_child || (form.creates_record && form.creates_record !== 'none')) return null
  // Explicit intake and consent purposes take precedence over a word in the title.
  if (/^(registration|register_.*|medical information|emergency contacts|consent)$/i.test(form.purpose || '')) return null
  const exact = AUDIENCES.find(a => a.purpose === form.purpose)
  if (exact) return exact.key
  // The QR-code survey on Home: anyone who was there, in three taps.
  if (form.purpose === 'Quick review') return 'quick'
  const name = String(form.name || '').toLowerCase()
  if (form.purpose !== 'Feedback' && form.purpose !== 'feedback' && !ASKS.test(name)) return null
  for (const [pattern, key] of WHO) if (pattern.test(name)) return key
  return 'young'
}

// A draft, a closed form or a sign-in-only one opens as "not available" for
// whoever is sent it, so none of them can be picked.
const canSend = (form, today) =>
  (form.status || (form.is_active ? 'active' : 'draft')) === 'active'
  && (form.visibility || 'public') === 'public'
  && (!form.closing_date || form.closing_date >= today)

/** Live forms for one audience: the ones made for this first, then the newest. */
export function formsFor(audience, forms = [], today = londonDate()) {
  const purpose = audienceByKey(audience)?.purpose
  const stamp = f => f.updated_at || f.created_at || ''
  return forms
    .filter(f => canSend(f, today) && audienceOf(f) === audience)
    .sort((a, b) => (b.purpose === purpose) - (a.purpose === purpose) || stamp(b).localeCompare(stamp(a)))
}

/** The row to insert when a ready-made form is used straight away. */
export function formFromTemplate(audience, { orgId, userId, now = new Date() }) {
  const a = audienceByKey(audience)
  return {
    org_id: orgId, name: a.template.name, description: a.template.desc, purpose: a.purpose, tag: 'Survey',
    fields: a.template.fields.map((f, i) => ({ ...f, id: `f_${now.getTime()}_${i}` })),
    visibility: 'public', status: 'active', is_active: true, updated_by: userId || null,
  }
}

// ─── sessions that have run ──────────────────────────────────────────

/** Sessions that have finished, newest first. Cancelled and draft ones never ran. */
export function sessionsThatRan(sessions = [], now = new Date()) {
  return sessions
    .filter(s => s.session_date && sessionPhase(s, now) === 'completed')
    .sort((a, b) => `${b.session_date}${b.start_time || ''}`.localeCompare(`${a.session_date}${a.start_time || ''}`))
}

export function sessionDay(session, now = new Date()) {
  const date = session?.session_date
  if (!date) return ''
  const days = Math.round((new Date(`${londonDate(now)}T12:00:00Z`) - new Date(`${date}T12:00:00Z`)) / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
    ...(days > 300 ? { year: 'numeric' } : {}),
  })
}

/**
 * Per session: how many replies came back, and whether anyone was asked.
 * A form attached while the session was being planned is not "asked": only a
 * link made on or after the day counts.
 */
export function askedBySession({ sessions = [], forms = [], sent = [], submissions = [], canView = () => true }) {
  const audience = Object.fromEntries(forms.map(f => [f.id, audienceOf(f)]))
  const out = Object.fromEntries(sessions.map(s => [s.id, { asked: [], replies: 0 }]))
  const unseen = new Set(forms.filter(f => !canView(f)).map(f => f.id))
  const day = Object.fromEntries(sessions.map(s => [s.id, s.session_date || '']))
  for (const row of sent) {
    const to = out[row.session_id]
    const who = audience[row.form_id]
    if (!to || !who) continue
    if (row.created_at && row.created_at.slice(0, 10) < day[row.session_id]) continue
    if (unseen.has(row.form_id)) to.hidden = true
    if (!to.asked.includes(who)) to.asked.push(who)
  }
  for (const s of submissions) if (s.session_id && out[s.session_id]) out[s.session_id].replies += 1
  return out
}

// ─── the link, and who to send it to ─────────────────────────────────

export const sessionFormLink = (origin, org, form, session) => `${origin}/forms/${org?.slug}/${form.id}?s=${session.id}`

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const fullName = p => [p?.first_name, p?.last_name].filter(Boolean).join(' ')

/**
 * Who was there, as people to email ([{ id, name, email }]) or, with `by` set
 * to 'phone', to WhatsApp ([{ id, name, phone }]). Two children with one parent
 * are one message. Young people are reached through a parent, so both use the
 * same list.
 */
export function recipientsFor(audience, { session, attendance = [], staff = [], people = [], volunteers = [], by = 'email' }) {
  const rows = []
  if (audience === 'young' || audience === 'parents') {
    for (const a of attendance) {
      if (!['signed_in', 'signed_out'].includes(a.status) || !a.children) continue
      const child = fullName(a.children)
      rows.push({ name: a.children.parent_name ? `${a.children.parent_name} (${child})` : `${child}'s parent or carer`, email: a.children.parent_email, phone: a.children.parent_phone })
    }
  } else {
    const person = Object.fromEntries(people.map(p => [p.id, p]))
    const vol = Object.fromEntries(volunteers.map(v => [v.id, v]))
    const team = [...staff]
    if (session?.lead_staff_id && !staff.some(r => r.user_id === session.lead_staff_id)) team.push({ user_id: session.lead_staff_id })
    for (const r of team) {
      const p = person[r.user_id]
      const isVolunteer = r.role === 'volunteer' || p?.role === 'volunteer' || (!r.user_id && !!r.volunteer_id)
      if (isVolunteer !== (audience === 'volunteers') || r.attended === false) continue
      const v = vol[r.volunteer_id]
      if (p || v) rows.push({ name: p?.full_name || fullName(v) || 'Unnamed', email: p?.email || v?.email, phone: p?.phone || v?.phone })
    }
  }
  const seen = new Map()
  const missing = []
  for (const r of rows) {
    const email = String(r.email || '').trim().toLowerCase()
    const to = by === 'phone' ? toWaNumber(r.phone) : EMAIL.test(email) ? email : null
    if (!to) { missing.push(r.name); continue }
    if (!seen.has(to)) seen.set(to, { id: to, [by]: to, name: r.name })
  }
  return { people: [...seen.values()], missing }
}
