import { buildNarrative, buildCaveats, formatPeriod, funderFeedback, funderDelivery, funderCsvBlocks } from './funderReport'
import { toCsv } from './reportStudio'

const terms = { person: 'young person', people: 'young people', Person: 'Young Person', People: 'Young People' }
const ORG = 'Solidarity Sports'

// Shaped exactly like report_funder_metrics returns, including the numeric
// strings Postgres sends for rounded numerics.
const base = {
  from: '2026-01-01', to: '2026-08-30',
  reach: { people: 47, new_to_us: 47, returning: 0, on_roll: 54, schools: 2, with_sen: 1,
    age_bands: { age_8_11: 25, age_12_15: 19, age_16_18: 2, unknown: 1 } },
  engagement: { attended_once: 6, attended_2_4: 15, attended_5_9: 11, attended_10_plus: 15,
    median_sessions: 6, total_attendances: 307, retained: 0, retention_base: 0 },
  delivery: { sessions_planned: 55, sessions_delivered: 55, contact_hours: 188,
    participant_hours: 555, locations: 22, projects: 2 },
  attendance: { rate: 86, prev_rate: null, absences: 52 },
  outcomes: { measured: 1, tracked: 3, improved: 0, held: 0, declined: 1, avg_delta: '-9.00', by_area: [] },
  goals: { completed: 0, active: 0 },
  safeguarding: { open_concerns: 6 },
}
const with_ = (patch) => ({ ...base, ...patch })

describe('narrative', () => {
  it('opens with reach, delivery and hours', () => {
    const [first] = buildNarrative(base, terms, ORG)
    expect(first).toContain('47 young people')
    expect(first).toContain('55 sessions')
    expect(first).toContain('188 hours')
  })

  it('never claims improvement when scores fell', () => {
    // The regression: a negative average once rendered as
    // "improved, by an average of -9.0 points".
    const text = buildNarrative(base, terms, ORG).join(' ')
    expect(text).not.toMatch(/improved,? by an average of −?-?9/)
    expect(text).toContain('Scores fell by an average of 9.0 points')
  })

  it('says scores rose when they rose', () => {
    const text = buildNarrative(with_({
      outcomes: { measured: 10, tracked: 12, improved: 7, held: 2, declined: 1, avg_delta: '2.30', by_area: [] },
    }), terms, ORG).join(' ')
    expect(text).toContain('7 of the 10 young people')
    expect(text).toContain('Scores rose by an average of 2.3 points')
  })

  it('explains the gap rather than going quiet when nobody has a second score', () => {
    const text = buildNarrative(with_({
      outcomes: { measured: 0, tracked: 4, improved: 0, held: 0, declined: 0, avg_delta: null, by_area: [] },
    }), terms, ORG).join(' ')
    expect(text).toContain('no change can be evidenced')
  })

  it('claims nothing at all when there was no delivery', () => {
    const text = buildNarrative(with_({
      reach: { ...base.reach, people: 0 },
    }), terms, ORG).join(' ')
    expect(text).toContain('No attendance was recorded')
    expect(text).not.toContain('sessions')
  })

  it('reports retention only when there is a group to measure', () => {
    const quiet = buildNarrative(base, terms, ORG).join(' ')
    expect(quiet).not.toContain('still attending')
    const real = buildNarrative(with_({
      engagement: { ...base.engagement, retained: 18, retention_base: 24 },
    }), terms, ORG).join(' ')
    expect(real).toContain('18 (75%) were still attending')
  })
})

describe('caveats', () => {
  it('accounts for people missing a date of birth', () => {
    expect(buildCaveats(base, terms).join(' ')).toContain('no date of birth recorded')
  })

  it('accounts for people excluded from the outcome figures', () => {
    // 3 tracked, 1 measured -> 2 have a single score only.
    expect(buildCaveats(base, terms).join(' ')).toContain('2 young people have only one outcome score')
  })

  it('explains a zero retention base rather than silently omitting it', () => {
    expect(buildCaveats(base, terms).join(' ')).toContain('Nobody attended during the first half')
  })

  it('says the window was too short when retention could not be computed', () => {
    const c = buildCaveats(with_({ engagement: { ...base.engagement, retained: null, retention_base: null } }), terms)
    expect(c.join(' ')).toContain('too short to report retention')
  })

  it('no longer claims demographics are not recorded: the form asks, and gaps are counted under Who they are', () => {
    // A funder who spots a false statement distrusts the whole document.
    expect(buildCaveats(base, terms).join(' ')).not.toMatch(/not recorded in this system/)
  })

  it('always states that scores are staff judgements', () => {
    expect(buildCaveats(base, terms).join(' ')).toContain('not validated instruments')
  })
})

describe('period formatting', () => {
  it('reads as a date range a funder would recognise', () => {
    expect(formatPeriod('2026-01-01', '2026-08-30')).toBe('1 January 2026 to 30 August 2026')
  })
})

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
