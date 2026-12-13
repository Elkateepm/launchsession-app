// The More sheet's rules, kept pure so search, pins and the badge contract
// can be tested without a phone.
//
// Moe's direction for this sheet: org-orientated and easy to use, org
// colours carrying the design over the navy base. It should feel like the
// organisation's own space, not LaunchSession's -- so the header names the
// organisation, its logo and colours lead, and labels use the org's own
// words (useTerms) wherever a noun varies.
//
// The badge contract is the bottom bar's, unchanged:
//   red   = a job needing you
//   green = live state only, summarised, never counted as a job
// The Needs-you strip is built from the very same counts that badge the
// bar (Home attention, register jobs, the More roll-up's forms and
// volunteer asks), so the strip total and the bar can never disagree.

import { itemLabel, badgeCount } from './mobileNav'
import { orgBrand } from '../../shared/OrgPageHero'
import { hexToRgb } from '../../../lib/brandColors'

export const MAX_PINS = 4

// One plain-English line under each area, saying what is behind it. Live
// state replaces this where Dashboard has a real count; a description is
// honest where a number would be invented.
export const MORE_HINTS = {
  today: () => 'What is on and what needs you',
  calendar: () => 'Everything, by day',
  planner: t => `Plan and review ${t.sessions || 'sessions'}`,
  projects: () => 'Holiday clubs and runs of days',
  registers: () => 'Who is here, live',
  children: t => `${t.People || 'Young People'} profiles, contacts and consents`,
  team: () => 'Staff accounts and access',
  volunteers: () => 'Rota, cover and training',
  office: () => 'Forms, newsletters, HR, payments and policies',
  fundraising: () => 'Donations, Gift Aid and grants',
  safeguarding: () => 'Concerns and cases',
  accident_book: () => 'Injuries and first aid, logged',
  risk_assessments: () => 'Assessments and reviews',
  medical_alerts: () => 'Allergies and conditions',
  reports: () => 'Reports for funders and the team',
  impact_outcomes: () => 'Outcomes you record',
  messaging: () => 'Messages to families and staff',
  broadcast_station: t => `Message families and teams about ${t.sessions || 'sessions'}`,
  messages_log: () => 'Everything sent, in one log',
  signup_qr: t => `Poster and links for ${t.sessions || 'session'} sign-up`,
  settings: () => 'Modules, permissions and billing',
  branding: () => 'Logo, colours and font',
  help: () => 'Guides and how to reach us',
}

// Words people actually type for an area. Search matches these as well as
// the label, the hint and the section name, so "gift aid" finds
// Fundraising and "rota" finds Volunteers. Areas only -- finding a young
// person or a session is the header search's job, and mixing the two
// would make this sheet slower at the one thing it is for.
export const MORE_SYNONYMS = {
  today: 'attention due jobs overview',
  calendar: 'diary dates schedule week month',
  planner: 'sessions plan planning activities clubs',
  projects: 'holiday club scheme run programme program',
  registers: 'attendance sign in signed in who is here roll call',
  children: 'young people members players profiles contacts consents parents carers emergency',
  team: 'staff accounts access roles approvals invites permissions',
  volunteers: 'rota cover training helpers dbs',
  office: 'forms newsletter hr payments policies documents templates resources bookings parent portal',
  fundraising: 'money donations gift aid grants reclaim donors campaigns giving',
  safeguarding: 'concerns cases safety child protection welfare follow up',
  accident_book: 'injury injuries first aid accident incident hurt',
  risk_assessments: 'risk hazards assessments safety checks',
  medical_alerts: 'allergies conditions medication asthma inhaler epi pen health',
  reports: 'funders statistics numbers attendance report',
  impact_outcomes: 'outcomes impact progress goals',
  messaging: 'broadcast message families parents whatsapp text email send',
  broadcast_station: 'communication broadcast email whatsapp sms text families reminder send',
  messages_log: 'sent log history broadcasts birthday wishes audit',
  signup_qr: 'qr poster sign up signup join register link code',
  settings: 'modules permissions billing plan subscription workspace',
  branding: 'logo colours colors font organisation profile name',
  help: 'support guides contact how to',
}

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Does one area answer to this search? Every word must be found. */
export function areaMatches(item, sectionLabel, query, terms = {}) {
  const q = fold(query).trim()
  if (!q) return true
  const haystack = fold([
    itemLabel(item, terms),
    MORE_HINTS[item.id] ? MORE_HINTS[item.id](terms) : '',
    MORE_SYNONYMS[item.id] || '',
    sectionLabel || '',
  ].join(' '))
  return q.split(/\s+/).every(word => haystack.includes(word))
}

/**
 * The sections as search leaves them: matching areas only, empty groups
 * gone, and a count for the "N areas matching" line. Role-hidden areas
 * are absent from `sections` already, so search can never surface one.
 */
export function searchSections(sections = [], query = '', terms = {}) {
  const q = String(query || '').trim()
  if (!q) return { sections, count: sections.reduce((n, s) => n + s.items.length, 0) }
  const filtered = sections
    .map(s => ({ ...s, items: s.items.filter(i => areaMatches(i, s.label, q, terms)) }))
    .filter(s => s.items.length > 0)
  return { sections: filtered, count: filtered.reduce((n, s) => n + s.items.length, 0) }
}

/** Every area in the sheet, flattened, in sheet order. */
export function allAreas(sections = []) {
  return sections.flatMap(s => s.items)
}

// Sensible first pins: the areas a youth worker opens between sessions.
// Only ones this viewer can actually open are taken, so a staff member's
// defaults never include a manager-only area.
const DEFAULT_PIN_PREFERENCE = [
  'calendar', 'children', 'volunteers', 'fundraising',
  'safeguarding', 'messaging', 'office', 'reports', 'projects', 'planner',
]

export function defaultPins(sections = []) {
  const available = new Set(allAreas(sections).map(i => i.id))
  return DEFAULT_PIN_PREFERENCE.filter(id => available.has(id)).slice(0, MAX_PINS)
}

/**
 * The pins to show. `saved` is the person's stored list (null/undefined
 * means never chosen, so defaults apply; an empty list means they chose
 * none and that is respected). Pins for areas this viewer can no longer
 * open -- a role change, a module switched off -- are dropped rather than
 * left as tappable dead ends.
 */
export function resolvePins(saved, sections = []) {
  if (!Array.isArray(saved)) return defaultPins(sections)
  const available = new Set(allAreas(sections).map(i => i.id))
  const seen = new Set()
  return saved.filter(id => available.has(id) && !seen.has(id) && seen.add(id)).slice(0, MAX_PINS)
}

/**
 * Pin or unpin one area. Returns { pins, changed, full } -- `full` when
 * the tap was refused because four pins already exist, so the sheet can
 * say why instead of silently doing nothing.
 */
export function togglePin(pins = [], id) {
  if (pins.includes(id)) return { pins: pins.filter(p => p !== id), changed: true, full: false }
  if (pins.length >= MAX_PINS) return { pins, changed: false, full: true }
  return { pins: [...pins, id], changed: true, full: false }
}

/**
 * The Needs-you strip: one tappable row per job, from the same counts
 * that badge the bottom bar.
 *
 *   attention     Home's attention count (the bar's red Home badge)
 *   registerJobs  registers not taken + people still signed in (the
 *                 bar's red Registers badge)
 *   badges        the More roll-up counts (forms unread, volunteer asks)
 *   liveCount     sessions live now -- green, summarised, never a job
 *   sections      what this viewer can open, so a job whose area they
 *                 cannot reach is never listed (and never counted)
 *
 * `total` is the red pill: the sum of the job rows, nothing else. The
 * green live row is information, not a job, and stays out of the total.
 */
export function needsYou({ attention = 0, registerJobs = 0, badges = {}, liveCount = 0, sections = [], terms = {} } = {}) {
  const areas = allAreas(sections)
  const byId = Object.fromEntries(areas.map(i => [i.id, i]))
  const jobs = []

  if (attention > 0) {
    jobs.push({
      id: 'attention',
      count: attention,
      title: attention === 1 ? '1 thing needs attention' : `${attention} things need attention`,
      sub: 'On Home, ready when you are',
      target: { id: 'home', tab: 'home' },
    })
  }
  if (registerJobs > 0) {
    jobs.push({
      id: 'registers',
      count: registerJobs,
      title: registerJobs === 1 ? '1 register job' : `${registerJobs} register jobs`,
      sub: 'Registers to take, or people still signed in',
      target: byId.registers || { id: 'registers', tab: 'registers' },
    })
  }
  // The More roll-up's own counts, named for the area they sit behind.
  // badgeCount is the one definition both the sheet rows and the bar's
  // More badge read, so these rows reconcile with that badge by
  // construction.
  const rollUp = [
    {
      id: 'volunteers',
      title: n => (n === 1 ? '1 volunteer waiting for a yes' : `${n} volunteers waiting for a yes`),
      sub: 'Cover asks for sessions still to come',
    },
    {
      id: 'office',
      title: n => (n === 1 ? '1 unread form submission' : `${n} unread form submissions`),
      sub: 'In Office, under Forms',
    },
  ]
  for (const row of rollUp) {
    const item = byId[row.id]
    if (!item) continue
    const n = badgeCount(item, badges)
    if (n > 0) jobs.push({ id: row.id, count: n, title: row.title(n), sub: row.sub, target: item })
  }

  const live = liveCount > 0
    ? {
      id: 'live',
      count: liveCount,
      title: liveCount === 1
        ? `1 ${terms.session || 'session'} live now`
        : `${liveCount} ${terms.sessions || 'sessions'} live now`,
      sub: 'Registers are open',
      target: byId.registers || { id: 'registers', tab: 'registers' },
    }
    : null

  return { jobs, live, total: jobs.reduce((n, j) => n + j.count, 0) }
}

/**
 * The sheet's colours. With branding set, the organisation's colours
 * carry the design: `base` is the header/Needs-you fill (deepened by
 * orgBrand until white text holds on it, however pale the brand colour),
 * `ink` is the readable-on-white version for icon tiles and labels, and
 * `primary` is the colour as chosen, for tints. Without branding, slate
 * -- a neutral that belongs to nobody, rather than LaunchSession teal
 * pretending to be the organisation's.
 */
export function sheetBrand(org) {
  if (!hexToRgb(org?.primary_color)) {
    return {
      branded: false,
      primary: '#64748B',
      ink: '#475569',
      base: '#1E293B',
      secondary: '#64748B',
      accent: '#64748B',
    }
  }
  const brand = orgBrand(org)
  return { branded: true, primary: brand.primary, ink: brand.ink, base: brand.base, secondary: brand.secondary, accent: brand.accent }
}

/** The one line under an area: live state where real, else its hint. */
export function areaSubLine(item, { terms = {}, stateLines = {} } = {}) {
  if (stateLines[item.id]) return stateLines[item.id]
  return MORE_HINTS[item.id] ? MORE_HINTS[item.id](terms) : ''
}
