import React from 'react'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import ShareTodayCard, { staffLine, numbersLine, shareRows, buildShareMessage, drawShareCard } from './ShareTodayCard'
import { sessionPhase } from '../../lib/sessionPhase'

jest.mock('../../lib/sessionPhase', () => ({ ...jest.requireActual('../../lib/sessionPhase'), sessionPhase: jest.fn() }))

const org = { id: 'org-1', name: 'Solidarity Sports', primary_color: '#0e7490' }
const terms = { Sessions: 'Sessions' }
const today = '2026-12-08'

const football = {
  id: 's1', title: 'After-School Football', session_date: today,
  start_time: '16:00:00', end_time: '17:30:00', location: 'Fulham Hub',
  child_ids: Array.from({ length: 12 }, (_, i) => `c${i}`),
}
const cook = {
  id: 's2', title: 'Cook and Create', session_date: today,
  start_time: '17:45:00', end_time: '19:00:00', location: 'Fulham Hub',
  child_ids: [], allow_walk_ins: true,
}
const cancelled = { ...football, id: 's3', title: 'Cancelled Club', cancelled_at: '2026-12-07T10:00:00Z' }
const draft = { ...football, id: 's4', title: 'Draft Club', status: 'draft' }

const staff = { s1: [{ id: 'u1', name: 'Mohammed Elkateep' }, { id: 'u2', name: 'Priya Shah' }, { id: 'u3', name: 'Tom Baker' }] }

beforeEach(() => {
  sessionPhase.mockImplementation(s => (s.id === 's1' ? 'upcoming' : 'upcoming'))
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } })
})

test('staffLine uses first names and stays short', () => {
  expect(staffLine([])).toBe('')
  expect(staffLine([{ name: 'Sarah Donnelly' }])).toBe('Led by Sarah')
  expect(staffLine([{ name: 'Sarah Donnelly' }, { name: 'Tom Baker' }])).toBe('Led by Sarah & Tom')
  expect(staffLine([{ name: 'Sarah Donnelly' }, { name: 'Tom Baker' }, { name: 'Priya Shah' }])).toBe('Led by Sarah + 2')
})

test('numbersLine says the honest thing for each phase', () => {
  expect(numbersLine(football, 0, 'upcoming')).toBe('12 expected')
  expect(numbersLine(football, 9, 'live')).toBe('9 signed in so far')
  expect(numbersLine(football, 0, 'live')).toBe('On now')
  expect(numbersLine(football, 11, 'completed')).toBe('11 came along')
  expect(numbersLine(cook, 0, 'upcoming')).toBe('Walk-ins welcome')
  expect(numbersLine({ ...cook, allow_walk_ins: false }, 0, 'upcoming')).toBe('')
})

test('shareRows drops cancelled and draft sessions and orders by start time', () => {
  const rows = shareRows([cook, cancelled, football, draft], staff, { s1: 0 })
  expect(rows.map(r => r.session.id)).toEqual(['s1', 's2'])
  expect(rows[0].staff).toHaveLength(3)
})

test('buildShareMessage: friendly carries staff and numbers, short stays one line each', () => {
  const rows = shareRows([football, cook], staff, {})
  const friendly = buildShareMessage({ org, terms, today, rows, greeting: 'See you there!', tone: 'friendly', showStaff: true, showNumbers: true, showVenues: true })
  expect(friendly).toContain("today's sessions at Solidarity Sports (Tue 8 Dec)")
  expect(friendly).toContain('• 16:00–17:30 After-School Football — Fulham Hub')
  expect(friendly).toContain('Led by Mohammed + 2 · 12 expected')
  expect(friendly).toContain('Walk-ins welcome')
  expect(friendly.endsWith('See you there!')).toBe(true)

  const short = buildShareMessage({ org, terms, today, rows, greeting: 'See you there!', tone: 'short', showStaff: true, showNumbers: true, showVenues: true })
  expect(short).not.toContain('Led by')
  expect(short).not.toContain('See you there!')

  const noStaff = buildShareMessage({ org, terms, today, rows, greeting: '', tone: 'friendly', showStaff: false, showNumbers: true, showVenues: false })
  expect(noStaff).not.toContain('Mohammed')
  expect(noStaff).not.toContain('Fulham Hub')
  expect(noStaff).toContain('12 expected')
})

test('the card shows the day and the toggles change what gets copied', async () => {
  render(
    <ShareTodayCard
      org={org} terms={terms} today={today} sessions={[football, cook]}
      sessionStaffList={staff} signedInBySession={{}} onReportShare={jest.fn()} isMobile={false}
    />,
  )
  expect(screen.getByText('Today at Solidarity Sports')).toBeInTheDocument()
  expect(screen.getByText('Tuesday 8 December')).toBeInTheDocument()
  expect(screen.getByText('16:00–17:30')).toBeInTheDocument()
  expect(screen.getByText('Led by Mohammed + 2')).toBeInTheDocument()
  expect(screen.getByText('12 expected')).toBeInTheDocument()
  expect(screen.getByText('Walk-ins welcome')).toBeInTheDocument()

  // WhatsApp carries the same message, encoded.
  const wa = screen.getByRole('link', { name: /WhatsApp/ })
  expect(decodeURIComponent(wa.getAttribute('href'))).toContain('After-School Football')

  // Staff off: card and copied text both drop the names.
  fireEvent.click(screen.getByRole('switch', { name: 'Staff names' }))
  expect(screen.queryByText('Led by Mohammed + 2')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
  expect(navigator.clipboard.writeText.mock.calls[0][0]).not.toContain('Mohammed')
  expect(navigator.clipboard.writeText.mock.calls[0][0]).toContain('12 expected')
})

test('a live session shows the On now countdown and who is in', () => {
  sessionPhase.mockImplementation(s => (s.id === 's1' ? 'live' : 'upcoming'))
  render(
    <ShareTodayCard
      org={org} terms={terms} today={today} sessions={[football]}
      sessionStaffList={staff} signedInBySession={{ s1: 9 }} onReportShare={jest.fn()} isMobile
    />,
  )
  expect(screen.getByText('On now')).toBeInTheDocument()
  expect(screen.getByText('9 signed in so far')).toBeInTheDocument()
})

test('expected numbers come from the register when the caller has them', () => {
  const { child_ids, ...noIds } = football
  expect(numbersLine(noIds, 0, 'upcoming', 5)).toBe('5 expected')
  expect(numbersLine(noIds, 0, 'upcoming', 0)).toBe('')
  const rows = shareRows([noIds], staff, {}, new Date(), { s1: 5 })
  expect(rows[0].booked).toBe(5)
})

test('a highlighted session stands out when Share session hands over on the day', () => {
  render(
    <ShareTodayCard
      org={org} terms={terms} today={today} sessions={[football, cook]} highlightId="s2"
      sessionStaffList={staff} signedInBySession={{}} isMobile
    />,
  )
  expect(screen.getByText('Cook and Create').parentElement).toHaveAttribute('aria-current', 'true')
  expect(screen.getByText('After-School Football').parentElement).not.toHaveAttribute('aria-current')
  // No report link without a handler (the Sessions page has none).
  expect(screen.queryByText(/Report link/)).toBeNull()
})

test('the greeting is editable and lands in the message preview', () => {
  render(
    <ShareTodayCard
      org={org} terms={terms} today={today} sessions={[football]}
      sessionStaffList={staff} signedInBySession={{}} onReportShare={jest.fn()} isMobile={false}
    />,
  )
  fireEvent.change(screen.getByLabelText('Friendly line'), { target: { value: 'Bring boots if you have them!' } })
  expect(screen.getByText('Bring boots if you have them!')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Preview message text' }))
  const preview = document.querySelector('pre')
  expect(preview.textContent).toContain('Bring boots if you have them!')
  expect(preview.textContent).toContain('After-School Football')
})

test('report link & QR still hands over to the existing share flow', () => {
  const onReportShare = jest.fn()
  render(
    <ShareTodayCard
      org={org} terms={terms} today={today} sessions={[football]}
      sessionStaffList={staff} signedInBySession={{}} onReportShare={onReportShare} isMobile={false}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Report link & QR code' }))
  expect(onReportShare).toHaveBeenCalled()
})

test('when the browser cannot draw the image, the card says so instead of failing silently', async () => {
  render(
    <ShareTodayCard
      org={org} terms={terms} today={today} sessions={[football]}
      sessionStaffList={staff} signedInBySession={{}} onReportShare={jest.fn()} isMobile={false}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Save card image/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn't create the image/)
})

test('drawShareCard paints the org, sessions and footer', () => {
  const texts = []
  const ctx = {
    font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
    measureText: t => ({ width: String(t).length * 10 }),
    fillRect() {}, beginPath() {}, arc() {}, arcTo() {}, moveTo() {}, closePath() {},
    fill() {}, stroke() {}, createLinearGradient: () => ({ addColorStop() {} }),
    fillText: t => texts.push(t),
  }
  const rows = shareRows([football, cook], staff, {})
  const { height } = drawShareCard(ctx, { org, today, rows, greeting: 'See you there!', showStaff: true, showNumbers: true, showVenues: true })
  expect(height).toBeGreaterThan(400)
  expect(texts).toContain('Today at Solidarity Sports')
  expect(texts).toContain('After-School Football')
  expect(texts.some(t => t.includes('Shared from LaunchSession'))).toBe(true)
})
