import { funderFeedback, funderDelivery, funderCsvBlocks } from './funderReport'
import { toCsv } from './reportStudio'

const forms = [
  { id: 'yp', name: 'How was today?', purpose: 'Feedback', fields: [{ type: 'select', label: 'How was it?', options: ['Brilliant', 'Good', 'OK', 'Hard going'] }] },
  { id: 'par', name: 'Parent feedback', purpose: 'Parent feedback', fields: [{ type: 'select', label: 'How was it?', options: ['Brilliant', 'Good', 'OK', 'Hard going'] }] },
  { id: 'team', name: 'Team reflection', purpose: 'Team reflection', fields: [{ type: 'select', label: 'How did it go overall?', options: ['Brilliant', 'Good', 'OK', 'Hard going'] }] },
  { id: 'inj', name: 'Log an injury', purpose: 'Incident', creates_record: 'injury', fields: [] },
]
const reply = (id, form_id, day, answer, session_id = 's1') => ({
  id, form_id, session_id, created_at: `${day}T12:00:00Z`, data: { 'How was it?': answer, 'How did it go overall?': answer },
})

describe('funderFeedback', () => {
  const submissions = [
    reply('1', 'yp', '2026-03-01', 'Brilliant'),
    reply('2', 'yp', '2026-03-02', 'Hard going', 's2'),
    reply('3', 'par', '2026-03-03', 'Good'),
    reply('4', 'team', '2026-03-01', 'Brilliant'),
    reply('5', 'inj', '2026-03-01', ''),
    reply('6', 'yp', '2025-12-31', 'Brilliant'),
  ]
  const fb = funderFeedback({ forms, submissions, from: '2026-01-01', to: '2026-08-30', terms: { People: 'Young people' } })

  it('leaves out staff reflections, records and replies outside the period', () => {
    expect(fb.replies).toBe(3)
    expect(fb.sessions).toBe(2)
  })

  it('says who replied and how it felt, as counts', () => {
    expect(fb.byWho).toEqual([{ label: 'Young people', n: 2 }, { label: 'Parents and carers', n: 1 }])
    expect(fb.scored).toBe(3)
    expect(fb.positivePct).toBe(67)
    expect(fb.tones.reduce((a, t) => a + t.n, 0)).toBe(3)
  })
})

describe('funderDelivery', () => {
  it('is null without the Insights model', () => {
    expect(funderDelivery(null)).toBeNull()
  })

  it('works out average per session and hides safeguarding from those who cannot see it', () => {
    const d = funderDelivery({ current: { sessions_delivered: 10, attendances: 95, volunteers: 2, volunteer_hours: 12 }, byProject: [], byType: [], canSeeSafeguarding: false })
    expect(d.avgPerSession).toBe(9.5)
    expect(d.volunteers).toBe(2)
    expect(d.safeguarding).toBeNull()
  })
})

describe('funderCsvBlocks', () => {
  it('carries the headline figures and no names', () => {
    const csv = toCsv(funderCsvBlocks({
      m: { reach: { people: 47 }, delivery: { sessions_delivered: 55 }, engagement: { total_attendances: 307 }, safeguarding: { open_concerns: 1 } },
      extra: funderDelivery({ current: { sessions_delivered: 55, attendances: 307, volunteers: 4, volunteer_hours: 62 }, byProject: [{ label: 'Football', sessions: 55, reached: 47, rate: 86 }], byType: [] }),
      feedback: null, org: { name: 'Org' }, from: '2026-01-01', to: '2026-08-30', terms: { People: 'Young people' },
    }))
    expect(csv).toContain('Young people reached,47')
    expect(csv).toContain('Average attendance per session,5.6')
    expect(csv).toContain('Football,55,47,86')
    expect(csv).toContain('Volunteer hours,62')
    expect(csv).toContain('Open when this report was produced,1')
  })
})
