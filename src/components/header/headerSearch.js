// The rules behind the header's search, on every page: one box that finds
// young people, sessions, pages and actions, ranks them, says which letters
// matched, and leans towards what the page you are on is about.
//
// Pure, so it is tested without a browser. The header (AppHeader.jsx) turns
// a picked result into navigation; nothing here knows about the screen.

import { NAV_SECTIONS, NAV_GROUPS, ORG_ITEMS, OFFICE_TABS, isItemVisible } from '../dashboard/sidebar/navConfig'
import { snapshotPhase, PHASES, shiftDay } from '../hub/daySnapshotRules'
import { sessionIcon } from '../../lib/sessionIcon'

/** Lower case, accents off, so "Zoë" is found by "zoe". */
export const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const WORD = /[a-z0-9]+/g

/**
 * How well one piece of text matches the query, and where.
 * Every word of the query has to be found. A whole-text match beats the
 * start of the text, which beats the start of a word, which beats the
 * middle of one. Initials work too: "ad" finds "Amara Diallo".
 * Returns null for no match, else { score, ranges } with [start, end)
 * character ranges into the original text.
 */
export function matchText(text, query) {
  const t = fold(text), q = fold(query).trim()
  if (!q || !t) return null
  if (t === q) return { score: 100, ranges: [[0, t.length]] }
  const words = q.split(/\s+/)
  if (words.length === 1) {
    // Initials, for two or more letters: "ad" → Amara Diallo.
    const starts = [...t.matchAll(WORD)].map(m => m.index)
    if (q.length >= 2 && q.length <= starts.length && /^[a-z]+$/.test(q) && starts.slice(0, q.length).every((i, n) => t[i] === q[n]) && !t.includes(q)) {
      return { score: 50, ranges: starts.slice(0, q.length).map(i => [i, i + 1]) }
    }
  }
  let score = 0
  const ranges = []
  for (const w of words) {
    const at = t.indexOf(w)
    if (at === -1) return null
    const wordStart = new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).exec(t)
    if (at === 0) { score += 80; ranges.push([0, w.length]) }
    else if (wordStart) { const i = wordStart.index + wordStart[1].length; score += 60; ranges.push([i, i + w.length]) }
    else { score += 30; ranges.push([at, at + w.length]) }
  }
  return { score: Math.round(score / words.length), ranges }
}

/**
 * The best score across several fields. The highlight always comes from the
 * first field (the title) when it matches, even if another field scored more.
 */
function bestOf(fields, query) {
  let score = null
  let ranges = []
  fields.forEach((f, i) => {
    const m = matchText(f, query)
    if (!m) return
    if (i === 0) ranges = m.ranges
    const s = i === 0 ? m.score : m.score - 15
    if (score === null || s > score) score = s
  })
  return score === null ? null : { score, ranges }
}

const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** Words a date answers to: "today", "tomorrow", "sat", "saturday", "12 dec". */
export function dateWords(iso, today) {
  if (!iso) return ''
  const d = new Date(`${iso}T12:00:00Z`)
  const dow = DOW[d.getUTCDay()], mon = MON[d.getUTCMonth()], day = d.getUTCDate()
  const words = [dow, dow.slice(0, 3), `${day} ${mon}`, `${day} ${mon.slice(0, 3)}`]
  if (iso === today) words.push('today')
  if (iso === shiftDay(today, 1)) words.push('tomorrow')
  if (iso === shiftDay(today, -1)) words.push('yesterday')
  return words.join(' ')
}

/** "Today", "Tomorrow", "Sat 12 Dec". */
export function shortDay(iso, today) {
  if (iso === today) return 'Today'
  if (iso === shiftDay(today, 1)) return 'Tomorrow'
  if (iso === shiftDay(today, -1)) return 'Yesterday'
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

const fullName = c => [c.first_name, c.last_name].filter(Boolean).join(' ').trim()
const initialsOf = name => name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()

/** One young person as a result. */
export function childResult(c) {
  const name = fullName(c) || 'Unnamed'
  return { kind: 'child', id: `child:${c.id}`, refId: c.id, title: name, sub: c.group_name || c.year_group || '', initials: initialsOf(name) }
}

/** One session as a result, with its day and status. */
export function sessionResult(s, today, now) {
  const phase = snapshotPhase(s, now)
  const time = s.start_time ? String(s.start_time).slice(0, 5) : ''
  return {
    kind: 'session', id: `session:${s.id}`, refId: s.id, date: s.session_date, session: s,
    title: s.title || 'Untitled session', icon: sessionIcon(s),
    sub: [shortDay(s.session_date, today), time, s.location].filter(Boolean).join(' · '),
    phase, phaseLabel: PHASES[phase].label,
  }
}

/** One action ({ key, label, icon }) as a result. */
export const actionResult = a => ({ kind: 'action', id: `action:${a.key}`, key: a.key, title: a.label, icon: a.icon, sub: 'Action' })

// ── Pages ────────────────────────────────────────────────────────────────────
// Pages the side bar draws by hand rather than from its data.
const CORE_PAGES = [
  { id: 'home', label: 'Home', icon: 'home', tab: 'home' },
  { id: 'today', label: 'Today', icon: 'today', tab: 'today', adminOnly: true },
  { id: 'help', label: 'Help & support', icon: 'help', tab: 'help' },
]
// Routes with no side bar row that can still be open.
const OTHER_TITLES = { events_trips: { label: 'Events & Trips', icon: 'calendar' }, mentoring: { label: 'Mentoring', icon: 'team' }, __no_access: { label: 'No access', icon: 'settings' } }

const ALL_ITEMS = [...CORE_PAGES, ...NAV_SECTIONS.flatMap(s => s.items), ...NAV_GROUPS.flatMap(g => g.items), ...OFFICE_TABS, ...ORG_ITEMS]
const itemLabel = (i, terms) => i.label || terms[i.termKey] || 'Young People'

/** The pages this person can open, from the side bar's own definition. */
export function appPages(ctx, terms = {}) {
  const seen = new Set()
  return ALL_ITEMS.filter(i => isItemVisible(i, ctx)).filter(i => !seen.has(i.tab) && seen.add(i.tab)).map(i => ({
    kind: 'page', id: `page:${i.id}`, tab: i.tab, icon: i.icon, title: itemLabel(i, terms), sub: 'Page',
  }))
}

// The parts of the side bar a page can sit in, each with its pages' tabs.
const SECTIONS = [
  { label: 'Office', items: [...NAV_SECTIONS.find(s => s.id === 'office').items, ...OFFICE_TABS] },
  ...NAV_SECTIONS.filter(s => s.id !== 'office'),
  ...NAV_GROUPS,
  { label: 'Organisation', items: ORG_ITEMS },
]
const tabsOf = i => [i.tab, ...(i.matchTabs || [])]

/**
 * The page a tab shows: its title and icon in the side bar's own words, and
 * the part of the side bar it sits in. An Office page ("Forms") is itself,
 * not the Office row that also lights up for it.
 */
export function pageInfo(tab, terms = {}) {
  const exact = ALL_ITEMS.find(i => i.tab === tab) || ALL_ITEMS.find(i => (i.matchTabs || []).includes(tab))
  const section = SECTIONS.find(s => s.items.some(i => i.tab === tab)) || SECTIONS.find(s => s.items.some(i => tabsOf(i).includes(tab)))
  if (!exact) {
    const other = OTHER_TITLES[tab]
    const title = other?.label || String(tab || '').replace(/[_-]+/g, ' ').replace(/^\w/, c => c.toUpperCase())
    return { tab, title, icon: other?.icon || null, tabs: [tab], section: null }
  }
  return {
    // The tabs that are this very page: Projects answers to two. (Office's
    // own list of tabs is the pages inside it, which are not Office.)
    tab, title: itemLabel(exact, terms), icon: exact.icon, tabs: [...new Set([tab, exact.tab])],
    section: section ? { label: section.label, tabs: section.items.flatMap(tabsOf) } : null,
  }
}

/** The other pages in the same part of the side bar, for the empty box. */
export function nearbyPages(info, pages = []) {
  if (!info?.section) return []
  return pages.filter(p => info.section.tabs.includes(p.tab) && !info.tabs.includes(p.tab))
}

// What a page is about, so its search leads with that: young people on the
// pages about them, sessions on the pages about those.
const FOCUS = {
  children: 'child', safeguarding: 'child', medical_alerts: 'child',
  calendar: 'session', planner: 'session', projects: 'session', projects_list: 'session',
  today: 'session', events_trips: 'session', registers: 'session',
}
export const pageFocus = tab => (tab === 'home' ? 'home' : FOCUS[tab] || null)

// The page's own actions, by Create menu id, ahead of every other action.
const PAGE_ACTIONS = {
  calendar: ['session'], planner: ['session'], today: ['register', 'session'],
  projects: ['project'], projects_list: ['project'], children: ['child'],
  safeguarding: ['concern'], risk_assessments: ['risk'], forms: ['form'], payments: ['payment'],
}
/** Actions in the order a page wants them: its own first. */
export function orderActions(actions = [], tab) {
  const mine = PAGE_ACTIONS[tab] || []
  const rank = a => { const i = mine.indexOf(a.key); return i === -1 ? mine.length : i }
  return [...actions].sort((a, b) => rank(a) - rank(b))
}

// ── Searching ────────────────────────────────────────────────────────────────
const usable = s => s && s.session_date && !s.archived_at && s.status !== 'draft'

/**
 * Everything that matches, in groups, best first. `actions` are
 * { key, label, icon }; the header runs them. `prefer` ('child' or
 * 'session') gives the page's own kind a head start when matches are close.
 */
export function searchApp({ query, children = [], sessions = [], pages = [], actions = [], today, now = new Date(), limits = {}, prefer = null, terms = {} }) {
  const q = String(query || '').trim()
  if (!q) return []
  const lim = { child: 5, session: 5, page: 4, action: 4, ...limits }
  const rank = (list, fields, make) => list
    .map(x => ({ x, m: bestOf(fields(x), q) }))
    .filter(r => r.m)
    .sort((a, b) => b.m.score - a.m.score)
    .map(r => ({ ...make(r.x), score: r.m.score, ranges: r.m.ranges }))

  const kids = rank(children.filter(c => c.active !== false), c => [fullName(c), c.first_name, c.group_name], childResult)
  // A session is found by its name, its place or its day ("saturday").
  // Nearest first when the match is as good: today, then the days after,
  // then the past, newest first.
  const near = s => (s.session_date >= today ? 0 : 1)
  const sess = rank(sessions.filter(usable), s => [s.title, s.location, dateWords(s.session_date, today)], s => sessionResult(s, today, now))
    .sort((a, b) => b.score - a.score || near(a.session) - near(b.session) || (near(a.session) ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)))
  const pg = rank(pages, p => [p.title], p => p)
  const act = rank(actions, a => [a.label], actionResult)

  const groups = [
    { key: 'child', label: terms.People || 'Young people', items: kids.slice(0, lim.child), more: Math.max(0, kids.length - lim.child) },
    { key: 'session', label: terms.Sessions || 'Sessions', items: sess.slice(0, lim.session), more: Math.max(0, sess.length - lim.session) },
    { key: 'action', label: 'Actions', items: act.slice(0, lim.action), more: 0 },
    { key: 'page', label: 'Pages', items: pg.slice(0, lim.page), more: 0 },
  ].filter(g => g.items.length)
  // The group holding the single best result goes first; on a page about
  // young people or sessions, that kind gets a head start.
  const top = g => g.items[0].score + (g.key === prefer ? 20 : 0)
  return groups.sort((a, b) => top(b) - top(a))
}

/**
 * What the box offers before anything is typed, for the page you are on.
 * Home and the session pages lead with today's sessions (or the next ones);
 * the pages about young people with the ones opened lately; every other
 * page with its own actions. Then what was opened lately and the pages
 * beside this one. `recent` is already resolved (resolveRecent).
 */
export function suggestions({ focus = null, sessions = [], today, now = new Date(), recent = [], actions = [], nearby = [], nearbyLabel = 'Nearby' }) {
  const seen = new Set()
  // Each result once: the arrow keys and the screen reader follow ids.
  const take = (list, n) => {
    const items = list.filter(r => !seen.has(r.id)).slice(0, n)
    items.forEach(r => seen.add(r.id))
    return items
  }
  const group = (key, label, items) => items.length > 0 && { key, label, items }
  const ahead = sessions.filter(usable).filter(s => s.session_date >= today && !s.cancelled_at && s.status !== 'cancelled')
    .sort((a, b) => a.session_date.localeCompare(b.session_date) || String(a.start_time || '').localeCompare(String(b.start_time || '')))
  const todays = ahead.filter(s => s.session_date === today)
  const coming = n => group('coming', todays.length ? 'On today' : 'Coming up', take((todays.length ? todays : ahead).map(s => sessionResult(s, today, now)), n))
  const acts = (label, n) => group('action', label, take(actions.map(actionResult), n))
  const lately = n => group('recent', 'Recent', take(recent, n))
  const beside = n => group('nearby', nearbyLabel, take(nearby, n))

  let groups
  if (focus === 'home') groups = [coming(3), lately(4), acts('Jump to', 4)]
  else if (focus === 'session') groups = [coming(4), acts('Actions', 3), lately(3), beside(4)]
  else if (focus === 'child') groups = [group('recent', 'Recently opened', take(recent.filter(r => r.kind === 'child'), 5)), acts('Actions', 3), beside(4)]
  else groups = [acts('Actions', 3), lately(4), beside(4)]
  return groups.filter(Boolean)
}

/** Results in reading order, for the arrow keys. */
export const flatten = groups => groups.flatMap(g => g.items)

/**
 * Remember an opened result by reference only, newest first, no repeats,
 * six at most. No names are kept in the browser: resolveRecent finds them
 * again in what this login can see.
 */
export function pushRecent(list, item) {
  const ref = { kind: item.kind, id: item.id, refId: item.refId, tab: item.tab, key: item.key }
  return [ref, ...(list || []).filter(r => r.id !== item.id)].slice(0, 6)
}

/**
 * Recent picks as results again, from the data loaded now. A person or
 * session this login cannot see (or that has gone) simply drops out.
 */
export function resolveRecent(recent = [], { children = [], sessions = [], pages = [], actions = [], today, now = new Date() } = {}) {
  const kids = new Map(children.map(c => [c.id, c]))
  const sess = new Map(sessions.map(s => [s.id, s]))
  return (Array.isArray(recent) ? recent : []).map(r => {
    if (r?.kind === 'child') { const c = kids.get(r.refId); return c && c.active !== false ? childResult(c) : null }
    if (r?.kind === 'session') { const s = sess.get(r.refId); return usable(s) ? sessionResult(s, today, now) : null }
    if (r?.kind === 'page') return pages.find(p => p.tab === r.tab) || null
    if (r?.kind === 'action') { const a = actions.find(x => x.key === r.key); return a ? actionResult(a) : null }
    return null
  }).filter(Boolean)
}

/** Text split into plain and matched pieces, for highlighting. */
export function highlight(text, ranges = []) {
  const s = String(text || '')
  if (!ranges.length) return [{ text: s, hit: false }]
  const out = []
  let at = 0
  for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) {
    if (a < at) continue
    if (a > at) out.push({ text: s.slice(at, a), hit: false })
    out.push({ text: s.slice(a, b), hit: true })
    at = b
  }
  if (at < s.length) out.push({ text: s.slice(at), hit: false })
  return out
}

/** London wall-clock parts for the header: "12", "57", "Wed 9 Dec". */
export function clockParts(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', weekday: 'short', day: 'numeric', month: 'short', hourCycle: 'h23' })
    .formatToParts(now).map(x => [x.type, x.value]))
  return { hh: p.hour, mm: p.minute, day: `${p.weekday} ${p.day} ${p.month}`, label: `${p.hour}:${p.minute}, ${p.weekday} ${p.day} ${p.month}` }
}

/** Placeholders the empty box cycles through, for the page and the org. */
export function placeholderHints({ children = [], sessions = [], today, terms = {}, focus = 'home' }) {
  const people = String(terms.people || 'young people').toLowerCase()
  const sess = String(terms.sessions || 'sessions').toLowerCase()
  const kid = children.find(c => c.first_name)
  const next = sessions.find(s => usable(s) && s.session_date >= today && s.title)
  const nextHint = next && `Try “${next.title.split(/\s+/).slice(0, 2).join(' ')}”`
  if (focus === 'child') {
    return [`Search ${people} by name…`, kid && `Try “${kid.first_name}”`, kid && `Try initials, like “${initialsOf(fullName(kid))}”`, 'Or a page, like “calendar”'].filter(Boolean)
  }
  if (focus === 'session') {
    return [`Search ${sess}…`, 'Try “today” or “saturday”', nextHint, `Try “new ${String(terms.session || 'session').toLowerCase()}”`].filter(Boolean)
  }
  return [
    `Search ${people}, ${sess}, pages…`,
    kid && `Try “${kid.first_name}”`,
    nextHint,
    'Try “today” or “saturday”',
    'Try “new session” or “calendar”',
  ].filter(Boolean)
}
