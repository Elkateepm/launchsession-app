import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { WeekStrip, NextUpCard, ComingUpCard, BirthdaysCard, ArrivalsCard, PostSessionReviewCard } from './HomeWidgets'
import { weekStrip, comingUp } from './homeWidgetData'
import { getQuickReviewLink } from '../forms/QuickReview'

jest.mock('../riskassessments/SessionRiskRow', () => ({ RiskRow: () => null, useSessionRisk: () => [null] }))
jest.mock('../forms/QuickReview', () => ({ getQuickReviewLink: jest.fn() }))

const terms = { session: 'session', sessions: 'sessions', Session: 'Session', people: 'young people', People: 'Young People' }
const org = { id: 'o1', slug: 'riverside', name: 'Riverside', primary_color: '#0E7C86' }
const audiences = [{ key: 'young', icon: '🙂', color: '#BE185D', label: () => 'Young people', hint: 'What they enjoyed' }]
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })

const reviewItem = (id, date, extra = {}) => {
  const { session: sessionExtra, ...rest } = extra
  return {
    session: { id, title: id, session_date: date, start_time: '18:00', end_time: '20:00', session_type: 'activity', location: 'Hays Business Centre', ...sessionExtra },
    hasReflection: false, reflectionDue: true, sent: 0, replies: 0, todo: 2, ...rest,
  }
}

test('this week: each day opens the calendar on that date', () => {
  const onPick = jest.fn()
  render(<WeekStrip days={weekStrip([{ id: 'a', session_date: '2026-11-18', start_time: '16:00:00', status: 'scheduled' }], '2026-11-20')} terms={terms} onPick={onPick} />)
  fireEvent.click(screen.getByRole('listitem', { name: /Wednesday 18 November: 1 session/ }))
  expect(onPick).toHaveBeenCalledWith('2026-11-18')
})

test('next up counts down and opens the plan; with nothing booked it offers to plan one', () => {
  const far = { id: 's1', title: 'Coast trip', session_date: '2099-06-01', start_time: '09:00:00', status: 'scheduled', session_type: 'trip' }
  const onViewPlan = jest.fn()
  const { unmount } = render(<NextUpCard org={org} sessions={[far]} attendance={[{ session_id: 's1' }, { session_id: 's1' }]} terms={terms} canPlan hasRegisters onViewPlan={onViewPlan} onOpenRegister={jest.fn()} onPlan={jest.fn()} />)
  expect(screen.getByText('Coast trip')).toBeInTheDocument()
  expect(screen.getByLabelText(/^Starts in \d+ days/)).toBeInTheDocument()
  expect(screen.getByText('2')).toBeInTheDocument() // booked
  fireEvent.click(screen.getByRole('button', { name: 'View plan' }))
  expect(onViewPlan).toHaveBeenCalledWith(far)
  unmount()
  const onPlan = jest.fn()
  render(<NextUpCard org={org} sessions={[]} attendance={[]} terms={terms} canPlan onPlan={onPlan} onViewPlan={jest.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /Plan a session/ }))
  expect(onPlan).toHaveBeenCalled()
})

test('worth planning for sends the date to the planner', () => {
  const onPlan = jest.fn()
  render(<ComingUpCard data={comingUp('2026-11-20')} terms={terms} today="2026-11-20" canPlan onPlan={onPlan} />)
  fireEvent.click(screen.getByRole('button', { name: /Plan a holiday session/ }))
  expect(onPlan).toHaveBeenCalledWith('2026-12-21')
  fireEvent.click(screen.getByRole('button', { name: /Plan something for it/ }))
  expect(onPlan).toHaveBeenCalledWith('2026-12-25')
})

test('birthdays and arrivals stay out of the way when there is nothing to show', () => {
  const { container } = render(<><BirthdaysCard items={[]} terms={terms} /><ArrivalsCard weeks={[{ weekStart: '2026-11-16', count: 0 }]} terms={terms} /></>)
  expect(container).toBeEmptyDOMElement()
})

test('a birthday today is called out', () => {
  render(<BirthdaysCard items={[{ person: { id: 'c1', first_name: 'Amara' }, date: '2026-11-20', age: 12, isToday: true }]} terms={terms} onOpen={jest.fn()} />)
  expect(screen.getByText('Turns 12 today 🎉')).toBeInTheDocument()
})

// ── Post-session review ────────────────────────────────────────────────

const reviewProps = (items, extra = {}) => ({
  items, terms, audiences, org, userId: 'u1',
  onAsk: jest.fn(), onReflect: jest.fn(), onReport: jest.fn(), onQuick: jest.fn(), onAll: jest.fn(), onQuestionnaireSent: jest.fn(),
  ...extra,
})

test('post-session review: progress, oldest first, Start here on the oldest unfinished session', () => {
  const items = [
    reviewItem('alpha', '2026-11-28', { session: { title: 'Alpha Session' } }),
    reviewItem('beta', '2026-12-02', { session: { title: 'Beta Session' } }),
    reviewItem('gamma', '2026-12-01', { session: { title: 'Gamma Session' }, hasReflection: true, reflectionDue: false, sent: 1, replies: 2, todo: 0 }),
  ]
  const { container } = render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.getByRole('img', { name: '1 of 3 reflections done' })).toBeInTheDocument()
  expect(screen.getByText(/2 reflections still to write/)).toBeInTheDocument()
  expect(screen.getByText(/2 questionnaires to send/)).toBeInTheDocument()
  expect(screen.getByText(/oldest waiting Sat 28 Nov/)).toBeInTheDocument()
  expect(screen.getAllByText('Start here')).toHaveLength(1)
  const html = container.innerHTML
  expect(html.indexOf('Alpha Session')).toBeLessThan(html.indexOf('Beta Session'))
  expect(html.indexOf('Beta Session')).toBeLessThan(html.indexOf('Gamma Session'))
})

test('post-session review: titles show without the Day number on recurring sessions', () => {
  const items = [
    reviewItem('venchie', '2026-12-01', { session: { title: 'Venchie Youth Sessions — Day 46' } }),
    reviewItem('trip', '2026-12-02', { session: { title: 'PGL Summer Residential — Day 2', session_type: 'residential' } }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.getByText('Venchie Youth Sessions')).toBeInTheDocument()
  expect(screen.queryByText(/Day 46/)).not.toBeInTheDocument()
  expect(screen.getByText('PGL Summer Residential — Day 2')).toBeInTheDocument()
})

test('post-session review: one status pill per session, questionnaire as quiet text', () => {
  const items = [
    reviewItem('due', '2026-12-01', { session: { title: 'Due Session' } }),
    reviewItem('done', '2026-12-02', { session: { title: 'Done Session' }, hasReflection: true, reflectionDue: false, sent: 1, replies: 3, todo: 0 }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.getByText('Reflection due')).toBeInTheDocument()
  expect(screen.getByText('Reflected')).toBeInTheDocument()
  expect(screen.getByText('No questionnaire sent yet')).toBeInTheDocument()
  expect(screen.getByText('Questionnaire sent · 3 replies')).toBeInTheDocument()
})

test('post-session review: Reflect opens the reflection, reflected sessions offer an update', () => {
  const onReflect = jest.fn()
  const items = [
    reviewItem('due', '2026-12-01', { session: { title: 'Due Session' } }),
    reviewItem('done', '2026-12-02', { session: { title: 'Done Session' }, hasReflection: true, reflectionDue: false, sent: 1, todo: 0 }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items, { onReflect })} />)
  fireEvent.click(screen.getByRole('button', { name: 'Reflect' }))
  expect(onReflect).toHaveBeenCalledWith(items[0].session)
  fireEvent.click(screen.getByRole('button', { name: 'Update reflection' }))
  expect(onReflect).toHaveBeenCalledWith(items[1].session)
})

test('post-session review: filters and search narrow the list', () => {
  const items = [
    reviewItem('alpha', '2026-11-28', { session: { title: 'Alpha Session' } }),
    reviewItem('beta', '2026-12-02', { session: { title: 'Beta Session', location: 'Jack Kane Sports Centre' } }),
    reviewItem('gamma', '2026-12-01', { session: { title: 'Gamma Session' }, hasReflection: true, reflectionDue: false, sent: 1, todo: 0 }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  fireEvent.click(screen.getByRole('button', { name: /Needs reflection/ }))
  expect(screen.queryByText('Gamma Session')).not.toBeInTheDocument()
  expect(screen.getByText('Alpha Session')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /All · 3/ }))
  fireEvent.change(screen.getByPlaceholderText(/Search sessions/), { target: { value: 'jack kane' } })
  expect(screen.queryByText('Alpha Session')).not.toBeInTheDocument()
  expect(screen.getByText('Beta Session')).toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText(/Search sessions/), { target: { value: 'zzz' } })
  expect(screen.getByText(/Nothing matches/)).toBeInTheDocument()
})

test('post-session review: only three sessions show until Show more is tapped', () => {
  const items = [
    reviewItem('one', '2026-11-28', { session: { title: 'One Session' } }),
    reviewItem('two', '2026-11-29', { session: { title: 'Two Session' } }),
    reviewItem('three', '2026-11-30', { session: { title: 'Three Session' } }),
    reviewItem('four', '2026-12-01', { session: { title: 'Four Session' } }),
    reviewItem('five', '2026-12-02', { session: { title: 'Five Session' } }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.getByText('One Session')).toBeInTheDocument()
  expect(screen.getByText('Three Session')).toBeInTheDocument()
  expect(screen.queryByText('Four Session')).not.toBeInTheDocument()
  expect(screen.queryByText('Five Session')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show 2 more sessions' }))
  expect(screen.getByText('Four Session')).toBeInTheDocument()
  expect(screen.getByText('Five Session')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
  expect(screen.queryByText('Four Session')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Show 2 more sessions' })).toBeInTheDocument()
})

test('post-session review: the questionnaire menu emails, copies the link and shows the QR code', async () => {
  const onAsk = jest.fn()
  const onQuick = jest.fn()
  const onQuestionnaireSent = jest.fn()
  const writeText = jest.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  getQuickReviewLink.mockClear()
  getQuickReviewLink.mockResolvedValue('https://launchsession.co.uk/forms/riverside/f1?s=s1')
  const items = [reviewItem('s1', today, { session: { title: 'Today Session' } })]
  render(<PostSessionReviewCard {...reviewProps(items, { onAsk, onQuick, onQuestionnaireSent })} />)
  fireEvent.click(screen.getByRole('button', { name: /Send questionnaire/ }))
  expect(screen.getByRole('menuitem', { name: 'Email to attendees' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Copy feedback link' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: /Show QR code/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Email to attendees' }))
  fireEvent.click(screen.getByRole('button', { name: /Young people/ }))
  expect(onAsk).toHaveBeenCalledWith(items[0].session, 'young')
  fireEvent.click(screen.getByRole('button', { name: /Send questionnaire/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Copy feedback link' }))
  expect(await screen.findByText(/Link copied/)).toBeInTheDocument()
  expect(getQuickReviewLink).toHaveBeenCalledWith({ org, session: items[0].session, userId: 'u1' })
  expect(writeText).toHaveBeenCalledWith('https://launchsession.co.uk/forms/riverside/f1?s=s1')
  expect(onQuestionnaireSent).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /Send questionnaire/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: /Show QR code/ }))
  expect(onQuick).toHaveBeenCalledWith(items[0].session)
})

test('post-session review: Report opens the session report', () => {
  const onReport = jest.fn()
  const items = [reviewItem('s1', '2026-12-01', { session: { title: 'One Session' } })]
  render(<PostSessionReviewCard {...reviewProps(items, { onReport })} />)
  fireEvent.click(screen.getByRole('button', { name: 'Report' }))
  expect(onReport).toHaveBeenCalledWith(items[0].session)
})

// ── Review ring sweep (mobile) ──────────────────────────────────────────

class MockIO {
  constructor(cb) { this.cb = cb; this.observed = []; MockIO.instances.push(this) }
  observe(el) { this.observed.push(el) }
  unobserve() {}
  disconnect() {}
  fire() { this.cb(this.observed.map(el => ({ isIntersecting: true, target: el }))) }
}
MockIO.instances = []

const ringArc = () => screen.getByRole('img', { name: /reflections done/ }).querySelectorAll('circle')[1]
const CIRC = 2 * Math.PI * 24 // ring radius at the default 56px size

describe('review ring sweep', () => {
  beforeEach(() => {
    MockIO.instances = []
    global.IntersectionObserver = MockIO
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  })
  afterEach(() => { delete global.IntersectionObserver })

  const halfDone = () => [
    reviewItem('done', '2026-12-01', { session: { title: 'Done Session' }, hasReflection: true, reflectionDue: false, sent: 1, todo: 0 }),
    reviewItem('due', '2026-12-02', { session: { title: 'Due Session' } }),
  ]

  test('with animateRing the arc starts empty and sweeps to the real fraction when seen', () => {
    render(<PostSessionReviewCard {...reviewProps(halfDone(), { animateRing: true })} />)
    expect(Number(ringArc().getAttribute('stroke-dashoffset'))).toBeCloseTo(CIRC)
    act(() => { MockIO.instances.forEach(io => io.fire()) })
    expect(Number(ringArc().getAttribute('stroke-dashoffset'))).toBeCloseTo(CIRC * 0.5)
    expect(ringArc().style.transition).toContain('stroke-dashoffset')
  })

  test('without animateRing the arc renders settled, with no sweep', () => {
    render(<PostSessionReviewCard {...reviewProps(halfDone())} />)
    expect(Number(ringArc().getAttribute('stroke-dashoffset'))).toBeCloseTo(CIRC * 0.5)
    expect(ringArc().style.transition).toBe('')
  })

  test('reduced motion settles the arc immediately even when animateRing is on', () => {
    window.matchMedia = (query) => ({ matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
    render(<PostSessionReviewCard {...reviewProps(halfDone(), { animateRing: true })} />)
    expect(Number(ringArc().getAttribute('stroke-dashoffset'))).toBeCloseTo(CIRC * 0.5)
    expect(ringArc().style.transition).toBe('')
  })
})
