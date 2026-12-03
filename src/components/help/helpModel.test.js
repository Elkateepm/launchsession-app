import { HELP_ARTICLES, HELP_TOPICS } from './helpArticles'
import { canRead, fill, helpFor, richText, searchHelp } from './helpModel'
import { getTerms } from '../../lib/terminology'
import { SETTINGS_NAV } from '../settings/SettingsWorkspace'
import { SAFEGUARDING_VIEWS } from '../dashboard/sidebar/navConfig'

jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))

const ctx = (over = {}) => ({ hasModule: () => true, isAdmin: true, isManager: true, moduleLevel: () => 'edit', hiddenItems: [], ...over })
const terms = getTerms(null)
const ids = c => helpFor(ctx(c), terms).articles.map(a => a.id)
const find = q => searchHelp(helpFor(ctx(), terms).articles, q).map(a => a.id)

describe('the articles', () => {
  it('each have an id of their own, a topic, words and something to do', () => {
    expect(new Set(HELP_ARTICLES.map(a => a.id)).size).toBe(HELP_ARTICLES.length)
    HELP_ARTICLES.forEach(a => {
      expect(HELP_TOPICS.map(t => t.id)).toContain(a.topic)
      expect(a.title && a.summary && a.keywords).toBeTruthy()
      expect((a.steps || a.more || []).length).toBeGreaterThan(0)
    })
  })
  it('only point at articles, settings sections and safeguarding views that exist', () => {
    const all = HELP_ARTICLES.map(a => a.id)
    HELP_ARTICLES.forEach(a => {
      (a.related || []).forEach(id => expect(all).toContain(id))
      const { section, subTab } = a.open?.payload || {}
      if (section) expect(SETTINGS_NAV.map(n => n.key)).toContain(section)
      if (subTab) expect(SAFEGUARDING_VIEWS.map(v => v.key)).toContain(subTab)
    })
  })
  it('leave no placeholder or stray mark behind, for any organisation type', () => {
    ;[null, 'sports_club', 'education', 'community_centre'].forEach(type => {
      const text = JSON.stringify(helpFor(ctx(), getTerms(type)))
      expect(text).not.toMatch(/\{(person|people|session|sessions|group|groups)\}/i)
    })
    HELP_ARTICLES.forEach(a => [...(a.steps || []), a.tip, ...(a.more || []).flatMap(m => [m.text, ...(m.steps || [])])]
      .filter(Boolean).forEach(t => expect(t.split('**').length % 2).toBe(1)))
  })
})

describe('who sees what', () => {
  it('keeps admin jobs from staff, and keeps the everyday ones', () => {
    const staff = ids({ isAdmin: false, isManager: false })
    expect(staff).toEqual(expect.arrayContaining(['take-register', 'plan-session', 'reset-password']))
    ;['billing', 'team-access', 'invite-team', 'make-form', 'get-paid'].forEach(id => expect(staff).not.toContain(id))
  })
  it('gives managers the team articles but not the settings ones', () => {
    const manager = ids({ isAdmin: false })
    expect(manager).toContain('invite-team')
    expect(manager).not.toContain('branding')
  })
  it('leaves out modules the organisation does not have, or has hidden', () => {
    expect(ids({ hasModule: k => k !== 'payments' })).not.toContain('take-payment')
    expect(ids({ hiddenItems: ['registers'] })).not.toContain('take-register')
  })
  it('tells everyone how to report a concern, whatever their access', () => {
    const noAccess = { isAdmin: false, isManager: false, moduleLevel: k => (k === 'safeguarding' ? 'none' : 'edit') }
    expect(ids(noAccess)).toContain('report-concern')
    expect(ids(noAccess)).not.toContain('follow-up-concern')
    expect(canRead(HELP_ARTICLES.find(a => a.id === 'report-concern'), ctx({ hasModule: () => false }))).toBe(false)
  })
  it('drops a topic with nothing left in it', () => {
    expect(helpFor(ctx({ isAdmin: false }), terms).topics.map(t => t.id)).not.toContain('settings')
  })
})

describe('wording', () => {
  it('uses the organisation\'s own words, with the right a or an', () => {
    expect(fill('Plan a {session}', getTerms('community_centre'))).toBe('Plan an activity')
    expect(fill('Plan a {session}', getTerms('sports_club'))).toBe('Plan a training session')
    expect(fill('Add a **{person}**', terms)).toBe('Add a **young person**')
  })
  it('splits out the bold parts', () => {
    expect(richText('Press **Save**.')).toEqual([{ text: 'Press ', bold: false }, { text: 'Save', bold: true }, { text: '.', bold: false }])
  })
})

describe('search', () => {
  it('finds the article people mean, in the words they would use', () => {
    expect(find('forgot password')[0]).toBe('reset-password')
    expect(find('how do I take a register')[0]).toBe('take-register')
    expect(find('whatsapp')).toEqual(expect.arrayContaining(['form-whatsapp', 'connect-whatsapp']))
    expect(find('accident')[0]).toBe('log-injury')
    expect(find('Stripe')[0]).toBe('get-paid')
    expect(find('inviting staff')[0]).toBe('invite-team')
  })
  it('offers partial matches before nothing, and nothing for nonsense', () => {
    expect(find('holiday zzzz')).toContain('project')
    expect(find('zzzz')).toEqual([])
    expect(find('  ')).toEqual([])
  })
})
