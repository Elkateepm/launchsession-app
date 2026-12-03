import { saveDraft, loadDraft, clearDraft, pruneDrafts, draftHasContent, DRAFT_TTL_MS } from './reflectionDraft'

const form = { overall_rating: 4, engagement_rating: 0, what_went_well: 'Good game', learning_tags: [], safeguarding_flag: false }

beforeEach(() => window.localStorage.clear())

describe('reflection drafts', () => {
  it('keeps and returns a draft for one org and session', () => {
    saveDraft('o1', 's1', { form, actions: [], mode: 'quick' }, 1000)
    expect(loadDraft('o1', 's1', { now: 2000 })).toMatchObject({ form, mode: 'quick', savedAt: 1000 })
    expect(loadDraft('o1', 's2', { now: 2000 })).toBeNull()
    expect(loadDraft('o2', 's1', { now: 2000 })).toBeNull()
  })

  it('does not keep an empty draft', () => {
    saveDraft('o1', 's1', { form: { overall_rating: 0, what_went_well: '  ', learning_tags: [] }, actions: [{ title: '' }] }, 1000)
    expect(window.localStorage.length).toBe(0)
    expect(draftHasContent({}, [{ title: 'Call home' }])).toBe(true)
  })

  it('drops a draft after a week, or once a newer reflection is saved elsewhere', () => {
    saveDraft('o1', 's1', { form, actions: [] }, 1000)
    expect(loadDraft('o1', 's1', { now: 1000 + DRAFT_TTL_MS + 1 })).toBeNull()
    expect(window.localStorage.length).toBe(0)

    saveDraft('o1', 's1', { form, actions: [] }, Date.parse('2026-12-01T10:00:00Z'))
    expect(loadDraft('o1', 's1', { existingUpdatedAt: '2026-12-01T11:00:00Z', now: Date.parse('2026-12-01T12:00:00Z') })).toBeNull()
  })

  it('keeps a draft newer than the saved reflection', () => {
    saveDraft('o1', 's1', { form, actions: [] }, Date.parse('2026-12-01T12:00:00Z'))
    expect(loadDraft('o1', 's1', { existingUpdatedAt: '2026-12-01T11:00:00Z', now: Date.parse('2026-12-01T12:05:00Z') })).not.toBeNull()
  })

  it('clears one draft and prunes expired ones', () => {
    saveDraft('o1', 's1', { form, actions: [] }, 1000)
    saveDraft('o1', 's2', { form, actions: [] }, 1000 + DRAFT_TTL_MS)
    window.localStorage.setItem('other-key', 'x')
    pruneDrafts(1000 + DRAFT_TTL_MS + 10)
    expect(window.localStorage.getItem('ls-reflect-draft:o1:s1')).toBeNull()
    expect(window.localStorage.getItem('ls-reflect-draft:o1:s2')).not.toBeNull()
    expect(window.localStorage.getItem('other-key')).toBe('x')
    clearDraft('o1', 's2')
    expect(window.localStorage.getItem('ls-reflect-draft:o1:s2')).toBeNull()
  })
})
