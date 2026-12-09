import {
  fold, matchText, dateWords, shortDay, searchApp, suggestions, appPages, pageInfo, nearbyPages, pageFocus,
  orderActions, flatten, pushRecent, resolveRecent, highlight, clockParts, placeholderHints,
} from './headerSearch'

jest.mock('../../lib/supabase', () => ({ supabase: {} }))

const today = '2026-12-09' // a Wednesday
const now = new Date('2026-12-09T12:00:00Z')
const children = [
  { id: 'c1', first_name: 'Amara', last_name: 'Diallo', group_name: 'Juniors' },
  { id: 'c2', first_name: 'Zoë', last_name: 'Brown', year_group: 'Year 8' },
  { id: 'c3', first_name: 'Marcus', last_name: 'Amara-Jones' },
  { id: 'c4', first_name: 'Old', last_name: 'Leaver', active: false },
]
const sessions = [
  { id: 's1', title: 'Multi-sport', session_date: today, start_time: '16:00:00', end_time: '18:00:00', location: 'Jack Kane Sports Centre' },
  { id: 's2', title: 'Saturday Football', session_date: '2026-12-12', start_time: '10:00:00', end_time: '12:00:00', location: 'Pitch 2' },
  { id: 's3', title: 'Old Football', session_date: '2026-11-28', start_time: '10:00:00', end_time: '12:00:00', closed_at: '2026-11-28T12:00:00Z' },
  { id: 's4', title: 'Draft idea', session_date: '2026-12-20', status: 'draft' },
]
const actions = [{ key: 'session', label: 'New session', icon: 'add' }, { key: 'weather', label: 'Weather', icon: 'weather' }]
const everything = { hasModule: () => true, isAdmin: true, isManager: true }
const pages = appPages(everything, {})

describe('matchText', () => {
  it('ranks exact, then start, then word start, then middle', () => {
    expect(matchText('Football', 'football').score).toBe(100)
    expect(matchText('Football club', 'foot').score).toBe(80)
    expect(matchText('Saturday Football', 'foot').score).toBe(60)
    expect(matchText('Netball', 'ball').score).toBe(30)
    expect(matchText('Netball', 'xyz')).toBeNull()
  })
  it('needs every word, in any order', () => {
    expect(matchText('Amara Diallo', 'diallo am')).not.toBeNull()
    expect(matchText('Amara Diallo', 'diallo x')).toBeNull()
  })
  it('finds initials', () => {
    expect(matchText('Amara Diallo', 'ad')).toEqual({ score: 50, ranges: [[0, 1], [6, 7]] })
  })
  it('ignores accents and case', () => {
    expect(fold('Zoë')).toBe('zoe')
    expect(matchText('Zoë Brown', 'ZOE')).not.toBeNull()
  })
})

describe('dates', () => {
  it('a session answers to its day', () => {
    expect(dateWords(today, today)).toMatch(/\btoday\b/)
    expect(dateWords('2026-12-10', today)).toMatch(/\btomorrow\b/)
    expect(dateWords('2026-12-12', today)).toMatch(/saturday sat 12 december 12 dec/)
  })
  it('says the day briefly', () => {
    expect(shortDay(today, today)).toBe('Today')
    expect(shortDay('2026-12-12', today)).toBe('Sat 12 Dec')
  })
})

describe('searchApp', () => {
  const run = (query, more = {}) => searchApp({ query, children, sessions, actions, pages, today, now, ...more })
  it('finds young people by name, with the matched letters', () => {
    const [kids] = run('amara')
    expect(kids.key).toBe('child')
    expect(kids.items.map(i => i.refId)).toEqual(['c1', 'c3'])
    expect(kids.items[0]).toMatchObject({ title: 'Amara Diallo', sub: 'Juniors', initials: 'AD', ranges: [[0, 5]] })
    expect(run('zoe')[0].items[0].sub).toBe('Year 8')
  })
  it('names the groups in the organisation’s own words', () => {
    expect(run('amara', { terms: { People: 'Members' } })[0].label).toBe('Members')
  })
  it('leaves out people no longer active, and drafts', () => {
    expect(flatten(run('old')).map(i => i.refId)).toEqual(['s3'])
    expect(flatten(run('draft'))).toEqual([])
  })
  it('finds sessions by day word, nearest first, with status', () => {
    const [sess] = run('football')
    expect(sess.items.map(i => i.refId)).toEqual(['s2', 's3'])
    expect(sess.items[0]).toMatchObject({ sub: 'Sat 12 Dec · 10:00 · Pitch 2', phase: 'upcoming' })
    expect(sess.items[1].phase).toBe('completed')
    expect(flatten(run('today')).filter(i => i.kind === 'session').map(i => i.refId)).toEqual(['s1'])
    expect(flatten(run('saturday'))[0].refId).toBe('s2')
  })
  it('finds pages, the Office ones included, and actions', () => {
    expect(flatten(run('calendar')).find(i => i.kind === 'page')).toMatchObject({ tab: 'calendar', title: 'Calendar' })
    expect(flatten(run('policies')).find(i => i.kind === 'page')).toMatchObject({ tab: 'policies' })
    expect(flatten(run('new sess'))[0]).toMatchObject({ kind: 'action', key: 'session' })
  })
  it('puts the group with the best match first and counts the rest', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `k${i}`, first_name: 'Sam', last_name: `Smith${i}` }))
    const groups = searchApp({ query: 'sam', children: many, today, now })
    expect(groups[0]).toMatchObject({ key: 'child', more: 3 })
    expect(groups[0].items).toHaveLength(5)
  })
  it('on a page about one kind, that kind leads when matches are close', () => {
    // "foot" starts a page's name (80) but only a word in the session's (60):
    // the page leads...
    const shared = { query: 'foot', children: [], sessions, pages: [{ kind: 'page', id: 'page:x', tab: 'x', title: 'Football kit', sub: 'Page' }], today, now }
    expect(searchApp(shared)[0].key).toBe('page')
    // ...but on a session page, the sessions do.
    expect(searchApp({ ...shared, prefer: 'session' })[0].key).toBe('session')
    // A much better match still wins: "calendar" is a page's whole name.
    expect(searchApp({ ...shared, query: 'calendar', pages, prefer: 'session' })[0].key).toBe('page')
  })
  it('returns nothing for an empty query', () => {
    expect(run('  ')).toEqual([])
  })
})

describe('suggestions, per page', () => {
  const recent = resolveRecent(
    [{ kind: 'child', id: 'child:c1', refId: 'c1' }, { kind: 'page', id: 'page:forms', tab: 'forms' }],
    { children, sessions, pages, actions, today, now },
  )
  const nearby = [{ kind: 'page', id: 'page:planner', tab: 'planner', title: 'Sessions' }]
  it('Home: today’s sessions, recent, then actions', () => {
    const groups = suggestions({ focus: 'home', sessions, today, now, recent, actions })
    expect(groups.map(g => g.label)).toEqual(['On today', 'Recent', 'Jump to'])
    expect(groups[0].items.map(i => i.refId)).toEqual(['s1'])
  })
  it('a session page: sessions, its actions, recent, and the pages beside it', () => {
    const groups = suggestions({ focus: 'session', sessions, today, now, recent, actions, nearby, nearbyLabel: 'Also in Delivery' })
    expect(groups.map(g => g.label)).toEqual(['On today', 'Actions', 'Recent', 'Also in Delivery'])
  })
  it('a page about young people: the ones opened lately come first', () => {
    const groups = suggestions({ focus: 'child', sessions, today, now, recent, actions, nearby, nearbyLabel: 'Also in People' })
    expect(groups.map(g => g.label)).toEqual(['Recently opened', 'Actions', 'Also in People'])
    expect(groups[0].items.map(i => i.title)).toEqual(['Amara Diallo'])
  })
  it('any other page: its actions first', () => {
    const groups = suggestions({ focus: null, sessions, today, now, recent, actions, nearby, nearbyLabel: 'Also in Office' })
    expect(groups.map(g => g.label)).toEqual(['Actions', 'Recent', 'Also in Office'])
  })
  it('never shows the same result twice', () => {
    const again = resolveRecent([{ kind: 'session', id: 'session:s1', refId: 's1' }, { kind: 'action', id: 'action:weather', key: 'weather' }], { sessions, actions, today, now })
    const ids = flatten(suggestions({ focus: 'home', sessions, today, now, recent: again, actions })).map(i => i.id)
    expect(ids).toEqual(['session:s1', 'action:weather', 'action:session'])
  })
  it('falls back to what is coming up on a quiet day', () => {
    const groups = suggestions({ focus: 'home', sessions, today: '2026-12-10', now })
    expect(groups[0]).toMatchObject({ label: 'Coming up' })
    expect(groups[0].items.map(i => i.refId)).toEqual(['s2'])
  })
})

describe('pages', () => {
  it('follow the side bar: modules off and admin-only pages stay hidden', () => {
    const titles = appPages({ hasModule: k => k !== 'fundraising', isAdmin: false, isManager: false }, { People: 'Members' }).map(p => p.title)
    expect(titles).toContain('Members')
    expect(titles).toContain('Help & support')
    expect(titles).not.toContain('Fundraising')
    expect(titles).not.toContain('Settings')
    expect(titles).not.toContain('Team')
    expect(titles).not.toContain('Templates')
    expect(titles).not.toContain('Today')
  })
  it('say what a tab is, in the side bar’s words', () => {
    expect(pageInfo('children', { People: 'Members' })).toMatchObject({ title: 'Members', icon: 'children', section: { label: 'People' } })
    expect(pageInfo('planner')).toMatchObject({ title: 'Sessions', section: { label: 'Delivery' } })
    expect(pageInfo('projects')).toMatchObject({ title: 'Projects', tabs: ['projects', 'projects_list'] })
    // An Office page is itself, in Office.
    expect(pageInfo('forms')).toMatchObject({ title: 'Forms', section: { label: 'Office' } })
    expect(pageInfo('events_trips')).toMatchObject({ title: 'Events & Trips', section: null })
    expect(pageInfo('some_new_tab').title).toBe('Some new tab')
  })
  it('know their neighbours', () => {
    expect(nearbyPages(pageInfo('calendar'), pages).map(p => p.tab)).toEqual(['planner', 'projects_list', 'registers'])
    expect(nearbyPages(pageInfo('projects'), pages).map(p => p.tab)).toEqual(['calendar', 'planner', 'registers'])
    expect(nearbyPages(pageInfo('forms'), pages).map(p => p.tab)).toEqual(['office', 'newsletter', 'hr', 'payments', 'resource_booking', 'templates', 'policies', 'parent_portal'])
    expect(nearbyPages(pageInfo('office'), pages).map(p => p.tab)).toContain('forms')
    expect(nearbyPages(pageInfo('home'), pages)).toEqual([])
  })
  it('know what they are about', () => {
    expect(pageFocus('home')).toBe('home')
    expect(pageFocus('children')).toBe('child')
    expect(pageFocus('safeguarding')).toBe('child')
    expect(pageFocus('calendar')).toBe('session')
    expect(pageFocus('forms')).toBeNull()
  })
  it('put their own actions first', () => {
    const acts = [{ key: 'session' }, { key: 'child' }, { key: 'form' }, { key: 'register' }]
    expect(orderActions(acts, 'children').map(a => a.key)).toEqual(['child', 'session', 'form', 'register'])
    expect(orderActions(acts, 'forms').map(a => a.key)).toEqual(['form', 'session', 'child', 'register'])
    expect(orderActions(acts, 'today').map(a => a.key)).toEqual(['register', 'session', 'child', 'form'])
    expect(orderActions(acts, 'settings').map(a => a.key)).toEqual(['session', 'child', 'form', 'register'])
  })
})

describe('recent picks', () => {
  it('are kept newest first, without repeats, and without names', () => {
    const a = { kind: 'child', id: 'child:c1', refId: 'c1', title: 'Amara Diallo', sub: 'Juniors', initials: 'AD', score: 80, ranges: [[0, 1]] }
    const b = { kind: 'page', id: 'page:forms', tab: 'forms', title: 'Forms' }
    const list = pushRecent(pushRecent(pushRecent([], a), b), a)
    expect(list.map(r => r.id)).toEqual(['child:c1', 'page:forms'])
    expect(JSON.stringify(list)).not.toMatch(/Amara|Diallo|Juniors|AD/)
  })
  it('come back from what this login can see now', () => {
    const refs = [{ kind: 'child', id: 'child:c1', refId: 'c1' }, { kind: 'child', id: 'child:c4', refId: 'c4' }, { kind: 'session', id: 'session:s2', refId: 's2' }, { kind: 'page', id: 'page:gone', tab: 'gone' }, null, 'junk']
    expect(resolveRecent(refs, { children, sessions, pages, today, now }).map(r => r.title)).toEqual(['Amara Diallo', 'Saturday Football'])
    // No access to young people: they drop out.
    expect(resolveRecent(refs, { children: [], sessions, pages, today, now }).map(r => r.title)).toEqual(['Saturday Football'])
    expect(resolveRecent('junk', {})).toEqual([])
  })
})

describe('highlight, clock, hints', () => {
  it('splits text around matches', () => {
    expect(highlight('Amara Diallo', [[6, 7], [0, 1]])).toEqual([
      { text: 'A', hit: true }, { text: 'mara ', hit: false }, { text: 'D', hit: true }, { text: 'iallo', hit: false },
    ])
  })
  it('tells London time, summer and winter', () => {
    expect(clockParts(new Date('2026-12-09T00:57:00Z'))).toMatchObject({ hh: '00', mm: '57', day: 'Wed 9 Dec' })
    expect(clockParts(new Date('2026-07-01T12:05:00Z'))).toMatchObject({ hh: '13', mm: '05' })
  })
  it('builds placeholder hints for the page, in the org’s own names', () => {
    const terms = { people: 'Members', sessions: 'Clubs', session: 'club' }
    const home = placeholderHints({ children, sessions, today, terms })
    expect(home[0]).toBe('Search members, clubs, pages…')
    expect(home).toContain('Try “Amara”')
    expect(home).toContain('Try “Multi-sport”')
    expect(placeholderHints({ children, sessions, today, terms, focus: 'child' })).toEqual(['Search members by name…', 'Try “Amara”', 'Try initials, like “AD”', 'Or a page, like “calendar”'])
    expect(placeholderHints({ children, sessions, today, terms, focus: 'session' })).toEqual(['Search clubs…', 'Try “today” or “saturday”', 'Try “Multi-sport”', 'Try “new club”'])
  })
})
