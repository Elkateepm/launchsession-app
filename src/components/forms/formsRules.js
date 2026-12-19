// The rules behind the Forms library, kept out of the screen so they are tested
// here rather than by clicking.
//
// Three things the old list could not tell anyone:
//   - what a form is for. `tag` is set by whichever route created the form (a
//     template always wrote 'Registration', a blank form 'Other'), and the
//     builder never lets anyone change it, so grouping by tag filed an expense
//     claim under Registration and a volunteer application under "Other".
//   - who has replied since you last looked. The sidebar and Office badges count
//     replies nobody has opened (`viewed_at` is null); the list only showed a
//     monthly total, so the number on the badge appeared nowhere on the page.
//   - that two forms are the same form. A copy left as a draft beside the live
//     one looks identical in a list, and people fill in the wrong one.

import { CHILD_TAG } from './FormBuilder'
import { relative } from '../office/officeHub'
import { AUDIENCES, isSessionForm } from './sessionFeedback'

const DAY = 86400000

export const statusOf = f => f.status || (f.is_active ? 'active' : 'draft')

// Keep the stored workflow status for editing. A form past its closing day
// is still published, but it can no longer accept replies.
export const libraryStatus = (f, today) => statusOf(f) === 'active' && (f.is_active === false || (today && f.closing_date && f.closing_date < today))
  ? 'closed' : statusOf(f)
export const STATUS_LABEL = { active: 'Live', draft: 'Draft', archived: 'Archived' }

// ─── what a form is for ──────────────────────────────────────────────

// Order is the order sections appear in. Record-keeping forms lead: they are
// the ones staff come here to chase.
export const GROUPS = [
  { key: 'records',      label: terms => `${terms.Person} details` },
  { key: 'registration', label: () => 'Sign-ups & registration' },
  { key: 'consent',      label: () => 'Consent' },
  { key: 'safety',       label: () => 'Safety & health' },
  { key: 'people',       label: () => 'Staff & volunteers' },
  { key: 'feedback',     label: () => 'Feedback & surveys' },
  { key: 'trips',        label: terms => `${terms.Sessions} & trips` },
  { key: 'requests',     label: () => 'Requests & claims' },
  { key: 'general',      label: () => 'General' },
]
const GROUP_RANK = Object.fromEntries(GROUPS.map((g, i) => [g.key, i]))

// `purpose` holds either a builder choice ('Medical Information') or a
// template id ('register_volunteer'). Both are deliberate, so they win.
const PURPOSE_GROUP = {
  'Registration': 'registration', 'Consent': 'consent',
  'Medical Information': 'safety', 'Emergency Contacts': 'safety',
  'Feedback': 'feedback', 'Survey': 'feedback',
  'Session / Trip': 'trips', 'Staff / Volunteer': 'people', 'General': 'general',
  register_young_person: 'registration', register_parent: 'registration',
  register_volunteer: 'people', register_staff: 'people',
  consent: 'consent', medical: 'safety', emergency_contacts: 'safety', feedback: 'feedback',
  ...Object.fromEntries(AUDIENCES.map(a => [a.purpose, 'feedback'])),
}

// Tags that do mean something. 'Registration' and 'Other' are left out: they
// are what the create routes wrote by default, so they say nothing.
const TAG_GROUP = {
  Consent: 'consent', Application: 'people', Survey: 'feedback',
  Report: 'safety', Safety: 'safety', Request: 'requests',
}

// Checked in order, so the first match wins: "volunteer consent" is about
// consent, "staff expenses claim" is a claim.
const NAME_RULES = [
  [/consent|permission/, 'consent'],
  [/safeguard|concern|injur|incident|accident|first aid|medical|medication|allerg|emergency|risk|body map|missing/, 'safety'],
  [/expense|claim|reimburse|request|booking|leave|absence/, 'requests'],
  [/volunteer|staff|applica|reference|appraisal|supervision|recruit|dbs/, 'people'],
  [/feedback|survey|reflection|evaluation|review|voice|wellbeing|questionnaire/, 'feedback'],
  [/\btrips?\b|residential|outing|excursion|\bvisits?\b|\bevents?\b|\bsessions?\b/, 'trips'],
  [/regist|sign.?up|enrol|join|membership|onboard/, 'registration'],
]

export function groupOf(form) {
  if (!form) return 'general'
  if (form.tag === CHILD_TAG || form.updates_child) return 'records'
  if (form.creates_record === 'injury' || form.creates_record === 'concern') return 'safety'
  if (form.purpose && PURPOSE_GROUP[form.purpose]) return PURPOSE_GROUP[form.purpose]
  const name = String(form.name || '').toLowerCase()
  for (const [pattern, group] of NAME_RULES) if (pattern.test(name)) return group
  if (TAG_GROUP[form.tag]) return TAG_GROUP[form.tag]
  if (form.tag === 'Registration') return 'registration'
  return 'general'
}

export const groupLabel = (key, terms) => (GROUPS.find(g => g.key === key) || GROUPS[GROUPS.length - 1]).label(terms)

// ─── look-alikes ─────────────────────────────────────────────────────

// Names that differ only by "(Copy)", "Copy of", "(2)", case or punctuation
// are the same form to the person filling it in. Trailing numbers are kept:
// "Under 12s" and "Under 14s" are different forms.
export function nameKey(name) {
  return String(name || '').toLowerCase()
    .replace(/\(\s*copy\s*\)|\bcopy of\b|\(\s*\d+\s*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Groups of two or more forms, archived ones aside, that share a name. */
export function findLookalikes(forms = []) {
  const byKey = new Map()
  for (const f of forms) {
    if (statusOf(f) === 'archived') continue
    const key = nameKey(f.name)
    if (!key) continue
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key).push(f)
  }
  return [...byKey.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => {
      const live = list.filter(f => statusOf(f) === 'active')
      return { key, name: (live[0] || list[0]).name, forms: list, live: live.length, drafts: list.length - live.length }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** What a row says about its look-alikes, from that form's point of view. */
export function lookalikeNote(form, group) {
  if (!group) return null
  const others = group.forms.filter(f => f.id !== form.id)
  const otherLive = others.filter(f => statusOf(f) === 'active').length
  const mine = statusOf(form)
  if (mine === 'active' && otherLive) return otherLive === 1 ? 'Another live form has this name, so people may fill in the wrong one.' : `${otherLive} other live forms have this name, so people may fill in the wrong one.`
  if (mine === 'active') return others.length === 1 ? 'There is also a draft with this name.' : `There are also ${others.length} drafts with this name.`
  if (otherLive) return 'A live form already has this name.'
  return others.length === 1 ? 'Another draft has this name.' : `${others.length} other drafts have this name.`
}

// ─── replies ─────────────────────────────────────────────────────────

/** Per form: every reply loaded, the unopened ones, the flagged ones, the latest. */
export function replyStats(submissions = []) {
  const out = {}
  for (const s of submissions) {
    const r = out[s.form_id] || (out[s.form_id] = { total: 0, unread: 0, review: 0, last: null })
    r.total += 1
    if (!s.viewed_at) r.unread += 1
    if (s.review_status === 'needs_review') r.review += 1
    if (!r.last || s.created_at > r.last) r.last = s.created_at
  }
  return out
}

export const EMPTY_STATS = { total: 0, unread: 0, review: 0, last: null }

// Answers are stored as { [question label]: value } with no fixed schema, and
// public forms often leave `submitted_name` empty. Any answer whose question
// mentions a name is a better label than "Anonymous" every time.
export function replierName(sub) {
  if (sub?.submitted_name && String(sub.submitted_name).trim()) return String(sub.submitted_name).trim()
  const data = sub?.data
  if (data && typeof data === 'object') {
    const hit = Object.entries(data).find(([label, value]) => /name/i.test(label) && typeof value === 'string' && value.trim())
    if (hit) return hit[1].trim()
  }
  return 'Anonymous'
}

// ─── what needs doing ────────────────────────────────────────────────

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const listNames = names => names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`

/**
 * The jobs waiting on this page, most urgent first. Each names what, how
 * many, and where the button goes (`go`). Only forms this person may read
 * replies for count towards replies; only admins are told about drafts and
 * look-alikes, since only they can do anything about them.
 */
export function buildFormsNeeds({ forms = [], submissions = [], canView = () => true, isAdmin = false, today, now = new Date() }) {
  const out = []
  const visible = new Set(forms.filter(canView).map(f => f.id))
  const nameOf = id => forms.find(f => f.id === id)?.name
  const mine = submissions.filter(s => visible.has(s.form_id))

  const unread = mine.filter(s => !s.viewed_at).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  if (unread.length) {
    const names = [...new Set(unread.map(s => nameOf(s.form_id)).filter(Boolean))]
    out.push({ key: 'unread', tone: 'brand', title: plural(unread.length, 'new reply', 'new replies'),
      detail: `${names.length ? `${listNames(names).replace(/([^?!.])$/, '$1.')} ` : ''}Newest ${relative(unread[0].created_at, now)}.`,
      action: 'Read them', go: { section: 'replies', filter: 'new' } })
  }

  const flagged = mine.filter(s => s.review_status === 'needs_review')
  if (flagged.length) out.push({ key: 'review', tone: 'urgent', title: plural(flagged.length, 'reply needs checking', 'replies need checking'),
    detail: 'Medical information, medication or withdrawn consent was given.', action: 'Check them', go: { section: 'replies', filter: 'needs_review' } })

  if (today) {
    const closing = forms.filter(f => !isSessionForm(f))
      .filter(f => statusOf(f) === 'active' && f.closing_date && f.closing_date >= today)
      .map(f => ({ f, days: Math.round((new Date(`${f.closing_date}T12:00:00`) - new Date(`${today}T12:00:00`)) / DAY) }))
      .filter(x => x.days <= 7)
      .sort((a, b) => a.days - b.days)
    if (closing.length) {
      const { f, days } = closing[0]
      const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
      out.push({ key: 'closing', tone: 'soon',
        title: closing.length === 1 ? `"${f.name}" closes ${when}` : `${closing.length} forms close this week`,
        detail: 'Send it again to anyone who has not replied yet.', action: closing.length === 1 ? 'Share it' : 'Show them',
        go: closing.length === 1 ? { share: f.id } : { closing: true } })
    }
  }

  if (isAdmin) {
    // Session feedback forms are kept apart on Feedback; two of them are
    // never "which one should people fill in".
    const lookalikes = findLookalikes(forms.filter(f => !isSessionForm(f)))
    for (const g of lookalikes) {
      const parts = [g.live && plural(g.live, 'live', 'live'), g.drafts && plural(g.drafts, 'draft', 'drafts')].filter(Boolean)
      out.push({ key: `same:${g.key}`, tone: 'soon', title: `${g.forms.length} forms called "${g.name}"`,
        detail: `${parts.join(', ')}. Keep one, so nobody fills in the wrong one.`, action: 'Compare', go: { lookalike: g.key } })
    }
    const inGroup = new Set(lookalikes.flatMap(g => g.forms.map(f => f.id)))
    const drafts = forms.filter(f => !isSessionForm(f) && statusOf(f) === 'draft' && !inGroup.has(f.id))
    if (drafts.length) out.push({ key: 'drafts', tone: 'later', title: plural(drafts.length, 'draft not published', 'drafts not published'),
      detail: 'Nobody can fill in a draft. Publish it when it is ready, or archive it.', action: drafts.length === 1 ? 'Open it' : 'Show drafts',
      go: drafts.length === 1 ? { edit: drafts[0].id } : { status: 'draft' } })
  }

  return out
}

// ─── finding a form ──────────────────────────────────────────────────

export const SORTS = [
  { key: 'smart', label: 'Needs attention first' },
  { key: 'updated', label: 'Recently updated' },
  { key: 'replies', label: 'Most replies' },
  { key: 'name', label: 'Name A–Z' },
  { key: 'newest', label: 'Newest first' },
]

/**
 * Use section order when no explicit sort is requested.
 * `status` is all|active|draft|archived; `group` is a GROUPS key or 'all';
 * `lookalike` narrows to one look-alike set; `closing` to forms closing
 * within a week.
 */
export function visibleForms(forms = [], { query = '', status = 'all', group = 'all', sort = 'group', stats = {}, lookalike = null, closing = false, today = null } = {}) {
  const q = query.trim().toLowerCase()
  const lookalikeIds = lookalike ? new Set((findLookalikes(forms).find(g => g.key === lookalike)?.forms || []).map(f => f.id)) : null
  const weekOut = today ? new Date(new Date(`${today}T12:00:00`).getTime() + 7 * DAY).toLocaleDateString('en-CA', { timeZone: 'Europe/London' }) : null
  const list = forms.filter(f => {
    if (lookalikeIds) return lookalikeIds.has(f.id)
    if (closing) return statusOf(f) === 'active' && f.closing_date && today && f.closing_date >= today && f.closing_date <= weekOut
    if (status !== 'all' && libraryStatus(f, today) !== status) return false
    if (group !== 'all' && groupOf(f) !== group) return false
    if (q && !`${f.name || ''} ${f.description || ''}`.toLowerCase().includes(q)) return false
    return true
  })
  const stamp = f => new Date(f.updated_at || f.created_at || 0).getTime()
  const priority = f => stats[f.id]?.review ? 0 : stats[f.id]?.unread ? 1 : statusOf(f) === 'draft' ? 2 : 3
  const within = {
    smart: (a, b) => priority(a) - priority(b) || stamp(b) - stamp(a),
    group: (a, b) => GROUP_RANK[groupOf(a)] - GROUP_RANK[groupOf(b)] || stamp(b) - stamp(a),
    updated: (a, b) => stamp(b) - stamp(a),
    replies: (a, b) => (stats[b.id]?.total || 0) - (stats[a.id]?.total || 0) || stamp(b) - stamp(a),
    name: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
    newest: (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
  }[sort] || ((a, b) => stamp(b) - stamp(a))
  return list.sort(within)
}

/** Counts for the status tabs. */
export function statusCounts(forms = [], today = null) {
  const c = { all: forms.length, active: 0, draft: 0, archived: 0 }
  for (const f of forms) {
    const key = libraryStatus(f, today)
    c[key] = (c[key] || 0) + 1
  }
  return c
}
