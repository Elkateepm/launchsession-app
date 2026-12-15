import React from 'react'
import { render, waitFor } from '@testing-library/react'
import FunderReport from './FunderReport'
import { getFunderMetrics } from '../../lib/funderReport'

// Plain functions, not jest.fn: the test setup resets mocks between tests.
jest.mock('../../lib/peopleMapService', () => ({
  loadMapPeople: async () => [],
  loadMapVisits: async () => new Map(),
  loadMapSessions: async () => ({ sessions: [], venues: [], locations: [] }),
  geocodePostcodes: async () => new Map(),
  loadMapNames: async () => new Map(),
}))
jest.mock('../../lib/funderReport', () => ({
  ...jest.requireActual('../../lib/funderReport'),
  getFunderMetrics: jest.fn(),
  getFunderFeedbackRows: async () => ({
    forms: [
      { id: 'yp', name: 'How was today?', purpose: 'Feedback', fields: [{ type: 'select', label: 'How was it?', options: ['Brilliant', 'Good', 'OK', 'Hard going'] }] },
      { id: 'team', name: 'Team reflection', purpose: 'Team reflection', fields: [{ type: 'select', label: 'How did it go overall?', options: ['Brilliant', 'Good', 'OK', 'Hard going'] }, { type: 'textarea', label: 'What worked well?' }] },
    ],
    submissions: [
      { id: 's1', form_id: 'yp', session_id: 'a', created_at: '2026-03-01T12:00:00Z', data: { 'How was it?': 'Brilliant' } },
      { id: 's2', form_id: 'yp', session_id: 'b', created_at: '2026-03-08T12:00:00Z', data: { 'How was it?': 'Good' } },
      { id: 's3', form_id: 'team', session_id: 'a', created_at: '2026-03-01T12:00:00Z', data: { 'How did it go overall?': 'Hard going', 'What worked well?': 'LEAD REFLECTION TEXT' } },
    ],
  }),
}))
jest.mock('../../lib/insightsService', () => ({
  ...jest.requireActual('../../lib/insightsService'),
  loadInsights: async () => ({
    current: { sessions_delivered: 55, attendances: 307, volunteers: 4, volunteer_hours: 62, concerns_raised: 3 },
    byProject: [{ id: 'p1', label: 'Saturday Football', sessions: 40, reached: 30, rate: 88 }],
    byType: [{ label: 'Football', sessions: 40 }, { label: 'Boxing', sessions: 15 }],
    canSeeSafeguarding: true,
    safeguarding: { openNow: 6, resolvedInPeriod: 2, followUpOverdue: 0 },
  }),
}))

// The real shape report_funder_metrics returns for Solidarity Sports.
const METRICS = {
  from: '2026-01-01', to: '2026-08-30', generated_at: '2026-08-30T22:46:55Z',
  reach: { people: 47, new_to_us: 47, returning: 0, on_roll: 54, schools: 2, with_sen: 1,
    age_bands: { age_8_11: 25, age_12_15: 19, age_16_18: 2, unknown: 1 } },
  engagement: { attended_once: 6, attended_2_4: 15, attended_5_9: 11, attended_10_plus: 15,
    median_sessions: 6, total_attendances: 307, retained: 0, retention_base: 0 },
  delivery: { sessions_planned: 55, sessions_delivered: 55, contact_hours: 188,
    participant_hours: 555, locations: 22, projects: 2 },
  attendance: { rate: 86, prev_rate: null, absences: 52 },
  outcomes: { measured: 1, tracked: 3, improved: 0, held: 0, declined: 1, avg_delta: '-9.00',
    by_area: [{ area: 'education', people: 1, baseline: '10.00', latest: '1.00', delta: '-9.00' }] },
  goals: { completed: 0, active: 0 },
  safeguarding: { open_concerns: 6 },
}

const org = { id: 'o1', name: 'Solidarity Sports' }

describe('FunderReport document', () => {
  beforeEach(() => getFunderMetrics.mockResolvedValue(METRICS))

  it('renders every section a grant report is expected to carry', async () => {
    render(
      <FunderReport org={org} range={{ from: '2026-01-01', to: '2026-08-30' }} onClose={() => {}} />)
    await waitFor(() => expect(document.body.textContent).toContain('Impact and delivery report'))
    const t = document.body.textContent
    for (const heading of ['Summary', 'Who we reached', 'How much they got',
      'What we delivered', 'What changed', 'Safeguarding', 'What this report does not cover']) {
      expect(t).toContain(heading)
    }
  })

  it('carries the org, the period and the real figures', async () => {
    render(
      <FunderReport org={org} range={{ from: '2026-01-01', to: '2026-08-30' }} onClose={() => {}} />)
    await waitFor(() => expect(document.body.textContent).toContain('Solidarity Sports'))
    const t = document.body.textContent
    expect(t).toContain('1 January 2026 to 30 August 2026')
    expect(t).toContain('47')   // reached
    expect(t).toContain('307')  // attendances
    expect(t).toContain('86%')  // attendance rate
    expect(t).toContain('555h') // participant hours
  })

  it('never claims an improvement that did not happen', async () => {
    render(
      <FunderReport org={org} range={{ from: '2026-01-01', to: '2026-08-30' }} onClose={() => {}} />)
    await waitFor(() => expect(document.body.textContent).toContain('Summary'))
    expect(document.body.textContent).toContain('Scores fell by an average of 9.0 points')
  })

  it('states its own gaps on the document', async () => {
    render(
      <FunderReport org={org} range={{ from: '2026-01-01', to: '2026-08-30' }} onClose={() => {}} />)
    await waitFor(() => expect(document.body.textContent).toContain('does not cover'))
    // The old blanket "not recorded in this system" is gone: the form asks, and
    // Who they are says how many answered.
    expect(document.body.textContent).not.toContain('not recorded in this system')
    expect(document.body.textContent).toContain('not validated instruments')
  })

  it('adds projects, volunteers, feedback and safeguarding counts', async () => {
    render(
      <FunderReport org={org} range={{ from: '2026-01-01', to: '2026-08-30' }} onClose={() => {}} />)
    await waitFor(() => expect(document.body.textContent).toContain('What people told us'))
    const t = document.body.textContent
    expect(t).toContain('Saturday Football')
    expect(t).toContain('Boxing')
    expect(t).toContain('Who gave their time')
    expect(t).toContain('62h')
    expect(t).toContain('5.6') // 307 attendances / 55 sessions
    expect(t).toContain('concerns raised in the period')
  })

  it('never uses the lead\'s reflections', async () => {
    render(
      <FunderReport org={org} range={{ from: '2026-01-01', to: '2026-08-30' }} onClose={() => {}} />)
    await waitFor(() => expect(document.body.textContent).toContain('What people told us'))
    const t = document.body.textContent
    expect(t).not.toContain('LEAD REFLECTION TEXT')
    expect(t).toContain('2feedback replies') // the team reflection reply is not counted
    expect(t).toContain('Staff reflections on how sessions ran are not used')
  })

  it('surfaces the failure rather than an empty document', async () => {
    getFunderMetrics.mockRejectedValue(new Error('Not authorised'))
    render(
      <FunderReport org={org} range={{ from: '2026-01-01', to: '2026-08-30' }} onClose={() => {}} />)
    await waitFor(() => expect(document.body.textContent).toContain('Could not build the report'))
  })
})
