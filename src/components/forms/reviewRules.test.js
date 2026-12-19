import {
  headlineField, scoreAnswer, replyScore, toneOf, outOfTen, buildReviews, reviewPulse, commonWords, replyWeeks,
  quickReviewForm, quickReviewRow, QUICK_PURPOSE, reviewChips,
} from './reviewRules'
import { audienceOf, SESSION_TEMPLATES } from './sessionFeedback'

const young = { id: 'fy', purpose: 'Young people feedback', name: 'How was it?', fields: SESSION_TEMPLATES[1].fields }
const parents = { id: 'fp', purpose: 'Parent feedback', name: 'Parents', fields: SESSION_TEMPLATES[2].fields }
const quick = quickReviewRow({ orgId: 'o', now: new Date(0) })
const FORMS = [young, parents, { ...quick, id: 'fq' }]

test('the mood comes from the first scale question, best option first', () => {
  expect(headlineField(young).label).toBe('How much did you enjoy it?')
  expect(scoreAnswer(headlineField(young), 'Loved it')).toBe(1)
  expect(scoreAnswer(headlineField(young), 'Not for me')).toBe(0)
  // "Not sure" is not on the scale, so it neither lifts nor sinks the mood.
  expect(scoreAnswer(headlineField(parents), 'Not sure')).toBeNull()
  expect(scoreAnswer(headlineField(parents), 'Not really')).toBe(0)
  expect(replyScore({ data: {} }, young)).toBeNull()
  expect(headlineField({ fields: [{ type: 'select', label: 'Your name', options: ['A', 'B'] }] })).toBeNull()
})

test('tones and marks out of ten', () => {
  expect(toneOf(1).key).toBe('great')
  expect(toneOf(0.6).key).toBe('good')
  expect(toneOf(0.4).key).toBe('mixed')
  expect(toneOf(0).key).toBe('low')
  expect(toneOf(null)).toBeNull()
  expect(outOfTen(2 / 3)).toBe(6.7)
})

test('the Quick review is found by purpose and counts as its own audience', () => {
  expect(audienceOf({ purpose: QUICK_PURPOSE, name: 'Anything' })).toBe('quick')
  expect(quickReviewForm([{ id: 'a', purpose: QUICK_PURPOSE, status: 'draft' }])).toBeNull()
  expect(quickReviewForm([{ id: 'a', purpose: QUICK_PURPOSE, status: 'active' }]).id).toBe('a')
  expect(quickReviewForm([{ id: 'a', purpose: QUICK_PURPOSE, status: 'active', visibility: 'private' }])).toBeNull()
})

const s1 = { id: 's1', title: 'Football', session_date: '2026-12-02' }
const s2 = { id: 's2', title: 'Art', session_date: '2026-11-28' }
const s3 = { id: 's3', title: 'Cooking', session_date: '2026-11-20' }

test('each session gathers its replies, the lead rating and where it stands', () => {
  const subs = [
    { id: 'r1', form_id: 'fy', session_id: 's1', data: { 'How much did you enjoy it?': 'Loved it', 'What was the best bit?': 'The penalty shoot-out at the end' } },
    { id: 'r2', form_id: 'fq', session_id: 's1', data: { 'How was today?': 'It was OK' } },
    { id: 'r3', form_id: 'fy', session_id: null, data: {} },
  ]
  const [a, b, c] = buildReviews({
    sessions: [s1, s2, s3], forms: FORMS, submissions: subs,
    reflections: [{ session_id: 's1', overall_rating: 5 }],
    asked: { s2: { asked: ['young'] } },
  })
  expect(a.state).toBe('in')
  expect(a.audiences).toEqual({ young: 1, quick: 1 })
  expect(a.voices).toBe(3)
  expect(a.score).toBeCloseTo((1 + 1 / 3 + 1) / 3)
  expect(a.tones.great).toBe(1)
  expect(a.tones.low).toBe(0)
  expect(a.quote).toEqual({ text: 'The penalty shoot-out at the end', who: 'young' })
  expect(b.state).toBe('waiting')
  expect(c.state).toBe('todo')
  expect(c.score).toBeNull()
})

test('the pulse compares the last 30 days with the 30 before', () => {
  const reviews = [
    { session: s1, score: 1, state: 'in', replies: [{}, {}] },
    { session: s2, score: null, state: 'todo', replies: [] },
    { session: { id: 'old', session_date: '2026-10-20' }, score: 0.5, state: 'in', replies: [{}] },
  ]
  const p = reviewPulse(reviews, '2026-12-03')
  expect(p.score).toBe(1)
  expect(p.change).toBe(0.5)
  expect(p.reviewed).toBe(1)
  expect(p.sessions).toBe(2)
  expect(p.replies).toBe(2)
  expect(p.toAsk).toBe(1)
  expect(p.line.map(r => r.session.id)).toEqual(['old', 's1'])
})

test('words people keep using, once per reply', () => {
  const reply = text => ({ form_id: 'fy', data: { 'What was the best bit?': text } })
  const words = commonWords([{ replies: [reply('Football football and the coaches'), reply('The coaches were kind'), reply('pizza')] }], FORMS)
  expect(words).toEqual([{ word: 'coaches', n: 2 }])
})

test('replies per week for the card chart', () => {
  const now = new Date('2026-12-03T12:00:00Z')
  const w = replyWeeks([
    { form_id: 'a', created_at: '2026-12-03T09:00:00Z' },
    { form_id: 'a', created_at: '2026-11-30T09:00:00Z' },
    { form_id: 'a', created_at: '2026-11-20T09:00:00Z' },
    { form_id: 'a', created_at: '2026-01-01T09:00:00Z' },
  ], now, 4)
  expect(w.a).toEqual([0, 0, 1, 2])
})

test('a finished session is labelled in words: mood, who was asked, reflection', () => {
  const text = r => reviewChips(r).map(c => c.text)
  expect(text(undefined)).toEqual(['Not asked yet'])
  expect(text({ replies: [], asked: true })).toEqual(['Asked · no replies yet'])
  // A score from the lead's reflection alone sits beside "Not asked yet", so
  // it no longer reads as replies that never came.
  expect(text({ replies: [], asked: false, score: 0.875, reflection: { overall_rating: 4.5 } }))
    .toEqual(['8.8/10 · Great', 'Not asked yet', 'Reflection written'])
  expect(text({ replies: [{}], asked: true, score: 0.5 })).toEqual(['5/10 · Mixed', '1 reply'])
  expect(reviewChips({ replies: [{}, {}] }).find(c => c.key === 'feedback')).toMatchObject({ text: '2 replies', tone: 'ok' })
})

test('feedback rows ignore unrelated submissions even on the right session', () => {
  const forms = [...FORMS, { id: 'consent', purpose: 'Consent', name: 'Photo consent and feedback' }]
  const submissions = ['fy', 'fq', 'consent', 'unknown'].map(form_id => ({ form_id, session_id: 'run' }))
  const [review] = buildReviews({ forms, sessions: [{ id: 'run' }], submissions })
  expect(review.replies.map(r => r.form_id)).toEqual(['fy', 'fq'])
})
