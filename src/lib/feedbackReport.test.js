import { QUICK_TEMPLATE } from './quickReview'
import { ALL_FEEDBACK, reportReplies, defaultPeriod, buildFeedbackReport, feedbackSheets, feedbackFileName } from './feedbackReport'

const quick = {
  id: 'q', name: 'Quick review', purpose: 'Quick review',
  fields: [
    { type: 'select', label: 'How was today?', options: ['Loved it', 'Liked it', 'It was OK', 'Not for me'] },
    { type: 'textarea', label: 'The best bit' },
  ],
}
const parents = {
  id: 'p', name: 'Parent feedback', purpose: 'Parent feedback',
  fields: [
    { type: 'text', label: 'Your name' },
    { type: 'select', label: 'How was it?', options: ['Great', 'Good', 'Poor'] },
  ],
}
const signup = { id: 's', name: 'Sign-up', purpose: 'Registration', creates_record: 'child', fields: [{ type: 'text', label: 'Child name' }] }
const forms = [quick, parents, signup]
const sessions = [
  { id: 'a', title: 'Football', session_date: '2026-11-03' },
  { id: 'b', title: 'Art club', session_date: '2026-11-10' },
]
const subs = [
  { id: '1', form_id: 'q', session_id: 'a', created_at: '2026-11-03T18:00:00Z', data: { 'How was today?': 'Loved it', 'The best bit': 'Scoring a goal' } },
  { id: '2', form_id: 'q', session_id: 'a', created_at: '2026-11-03T18:05:00Z', data: { 'How was today?': 'It was OK' } },
  { id: '3', form_id: 'p', session_id: 'b', created_at: '2026-11-11T09:00:00Z', submitted_name: 'Sam Parent', data: { 'Your name': 'Sam Parent', 'How was it?': 'Great' } },
  { id: '4', form_id: 's', created_at: '2026-11-05T09:00:00Z', data: { 'Child name': 'Kid' } },
  { id: '5', form_id: 'q', session_id: 'b', created_at: '2026-08-01T09:00:00Z', data: { 'How was today?': 'Not for me' } },
]

test('all feedback forms leave out sign-up forms, and the period and session narrow it', () => {
  expect(reportReplies({ forms, submissions: subs }).map(r => r.id)).toEqual(['1', '2', '3', '5'])
  expect(reportReplies({ forms, submissions: subs, from: '2026-11-01', to: '2026-11-30' }).map(r => r.id)).toEqual(['1', '2', '3'])
  expect(reportReplies({ forms, submissions: subs, formId: 's' }).map(r => r.id)).toEqual(['4'])
  expect(reportReplies({ forms, submissions: subs, sessionId: 'a' }).map(r => r.id)).toEqual(['1', '2'])
  // A form this person may not read is not in `forms`, so its replies never count.
  expect(reportReplies({ forms: [quick], submissions: subs }).map(r => r.id)).toEqual(['1', '2', '5'])
})

test('the period opens on the first reply, a year back at most', () => {
  expect(defaultPeriod(subs.slice(0, 2), '2026-12-08')).toEqual({ from: '2026-11-03', to: '2026-12-08' })
  expect(defaultPeriod([{ created_at: '2020-01-01T10:00:00Z' }], '2026-12-08')).toEqual({ from: '2025-12-08', to: '2026-12-08' })
  expect(defaultPeriod([], '2026-12-08').to).toBe('2026-12-08')
})

test('the report counts replies, sessions and mood, and names nobody unless asked', () => {
  const replies = reportReplies({ forms, submissions: subs, from: '2026-11-01', to: '2026-11-30' })
  const r = buildFeedbackReport({ replies, forms, sessions, from: '2026-11-01', to: '2026-11-30', reflections: [{ session_id: 'a', overall_rating: 4 }] })
  expect(r.title).toBe('Feedback report')
  expect(r.subtitle).toBe('1 November 2026 to 30 November 2026 · 3 replies')
  expect(r.figures.map(f => f.value)).toEqual(['3', '2', '7.8', '4.0'])
  expect(r.figures[2].note).toBe('Good')
  expect(r.sessions.map(s => [s.title, s.replies, s.mood])).toEqual([['Art club', 1, 10], ['Football', 2, 6.7]])
  expect(r.tones.find(t => t.label === 'Great').n).toBe(2)
  expect(r.audiences.map(a => a.label)).toEqual(['Quick review', 'Parents'])
  expect(r.groups[0].quotes).toEqual([{ question: 'The best bit', text: 'Scoring a goal', who: '' }])
  // Name questions are not charted or quoted.
  expect(r.groups.flatMap(g => g.counts.map(q => q.question))).not.toContain('Your name')
})

test('one form and one session name the report after them', () => {
  const replies = reportReplies({ forms, submissions: subs, formId: 'q', sessionId: 'a' })
  const r = buildFeedbackReport({ replies, forms, sessions, formId: 'q', sessionId: 'a' })
  expect(r.title).toBe('Quick review')
  expect(r.subtitle).toBe('Football · 2 replies')
  expect(buildFeedbackReport({ replies: [], forms, sessions }).summary).toEqual(['No replies came in for this selection.'])
})

test('the spreadsheet carries the heading, the questions in order, and names only on the internal copy', () => {
  const replies = reportReplies({ forms, submissions: subs, from: '2026-11-01', to: '2026-11-30' })
  const org = { name: 'Livity' }
  const at = new Date('2026-12-08T12:00:00Z')
  const shared = buildFeedbackReport({ replies, forms, sessions, from: '2026-11-01', to: '2026-11-30' })
  const sheet = feedbackSheets({ report: shared, replies, forms, sessions, org, generatedAt: at })
  expect(sheet.replies[0]).toEqual(['Livity'])
  expect(sheet.replies[3][0]).toMatch(/^Produced on 8 December 2026\. Shareable copy/)
  expect(sheet.columns).toEqual(['Date', 'Time', 'Form', 'Session', 'Session date', 'Mood /10', 'How was today?', 'The best bit', 'How was it?'])
  const rows = sheet.replies.slice(sheet.headerRow + 1)
  expect(rows[0]).toEqual(['3 Nov 2026', '18:00', 'Quick review', 'Football', '3 Nov 2026', 10, 'Loved it', 'Scoring a goal', ''])
  expect(JSON.stringify(sheet)).not.toContain('Sam Parent')
  expect(sheet.summary.some(r => r[0] === 'Quick review: How was today?')).toBe(true)

  const internal = buildFeedbackReport({ replies, forms, sessions, includeNames: true })
  const named = feedbackSheets({ report: internal, replies, forms, sessions, org, generatedAt: at })
  expect(named.columns).toContain('Name')
  expect(named.columns).toContain('Your name')
  expect(named.replies[3][0]).toMatch(/INTERNAL COPY/)
  expect(JSON.stringify(named.replies)).toContain('Sam Parent')
})

test('the file name is the organisation, the report and the dates, with nothing a file system refuses', () => {
  expect(feedbackFileName({ name: 'Livity: Edinburgh' }, { title: 'Feedback/report' }, '2026-11-01', '2026-11-30'))
    .toBe('Livity- Edinburgh Feedback-report 1 Nov 2026 to 30 Nov 2026.xlsx')
  expect(ALL_FEEDBACK).toBe('feedback')
})

test('the new QR keeps past comments and mood, counts outcomes and omits names from shared copies', () => {
  const forms = [{ ...quick, fields: QUICK_TEMPLATE.fields }]
  const replies = [
    { id: 'old', form_id: 'q', created_at: '2026-12-01T16:00:00Z', data: {
      'How was today?': 'Loved it', 'The best bit, or one thing to change (optional)': 'The races',
    } },
    { id: 'new', form_id: 'q', created_at: '2026-12-09T16:00:00Z', submitted_name: 'ExampleName', data: {
      'Your first name or nickname (optional)': 'ExampleName', 'How was today?': 'Loved it',
      'Did you feel included?': 'No', 'What did today help you do most?': 'Try something new',
      'What should we change or try next time?': 'Smaller groups',
    } },
  ]
  const report = buildFeedbackReport({ forms, replies })
  const sheet = feedbackSheets({ report, forms, replies })
  expect(report.tones[0].n).toBe(2)
  expect(report.groups[0].quotes.map(q => q.text)).toEqual(expect.arrayContaining(['The races', 'Smaller groups']))
  expect(report.groups[0].counts.find(q => q.question === 'Did you feel included?').answered).toBe(1)
  expect(JSON.stringify([report, sheet])).not.toContain('ExampleName')
  expect(JSON.stringify(sheet.summary)).toContain('Try something new')
  expect(JSON.stringify(buildFeedbackReport({ forms, replies, includeNames: true }))).toContain('ExampleName')
})

test('keeps renamed QR identity and contact fields out of both default exports', () => {
  const form = { ...quick, fields: [
    ...quick.fields,
    { type: 'text', label: 'Who are you?', quickReview: 'name' },
    { type: 'text', label: 'Email address' },
  ] }
  const replies = [{ ...subs[0], data: { ...subs[0].data, 'Who are you?': 'Test person', 'Email address': 'test@example.org' } }]
  const report = buildFeedbackReport({ replies, forms: [form], sessions })
  const sheets = feedbackSheets({ report, replies, forms: [form], sessions })
  expect(JSON.stringify([report.groups, sheets])).not.toMatch(/Test person|test@example.org/)
  expect(JSON.stringify(sheets)).toContain('Scoring a goal')
})
