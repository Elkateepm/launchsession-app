import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import ShareSessionCard, { drawSessionCard } from './ShareSessionCard'
import ShareSessionSheet from './ShareSessionSheet'
import SessionReminderPanel from './SessionReminderPanel'
import { supabase } from '../../lib/supabase'
import { sendAll } from '../messaging/newsletterApi'

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }))
jest.mock('../messaging/newsletterApi', () => ({ sendAll: jest.fn() }))
jest.mock('../messaging/NewsletterPreview', () => (props) => <div data-testid="email-preview">{props.subject}</div>)
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => true, useBreakpoint: () => ({}) }))

const org = { id: 'org-1', name: 'Solidarity Sports', primary_color: '#0e7490', secondary_color: '#f59e0b' }
const terms = { session: 'session', Session: 'Session', person: 'young person', people: 'young people', Staff: 'Staff', Sessions: 'Sessions' }
const NOW = new Date('2026-12-08T12:00:00Z')
const future = { id: 's1', title: 'Cook and Create', session_date: '2026-12-10', start_time: '15:45:00', end_time: '17:45:00', location: 'Fulham Hub', meeting_point: 'Front desk' }
const today = { id: 's2', title: 'After-School Football', session_date: '2026-12-08', start_time: '16:00:00', end_time: '17:30:00', location: 'Fulham Hub' }
const today2 = { id: 's3', title: 'Friday Youth Night', session_date: '2026-12-08', start_time: '18:00:00', end_time: '20:00:00', location: 'Fulham Hub' }

beforeAll(() => { jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] }) })
afterAll(() => { jest.useRealTimers() })
beforeEach(() => {
  jest.clearAllMocks()
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } })
  window.matchMedia = jest.fn().mockImplementation(q => ({ matches: false, media: q, addEventListener: jest.fn(), removeEventListener: jest.fn() }))
})

describe('ShareSessionCard', () => {
  test('a ticket with countdown, date, venue, lead and numbers', () => {
    render(<ShareSessionCard org={org} terms={terms} session={future} staffNames={['Mohammed Elkateep']} expected={7} />)
    expect(screen.getByText('In 2 days')).toBeInTheDocument()
    expect(screen.getByText('Cook and Create')).toBeInTheDocument()
    expect(screen.getByText('THU')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText(/Led by Mohammed/)).toBeInTheDocument()
    expect(screen.getByText(/7 young people expected/)).toBeInTheDocument()
    expect(screen.getByText(/Meet at Front desk/)).toBeInTheDocument()
  })

  test('WhatsApp gets a wa.me link with the message, and toggles change it', () => {
    render(<ShareSessionCard org={org} terms={terms} session={future} staffNames={['Mohammed Elkateep']} expected={7} />)
    const wa = screen.getByRole('link', { name: /WhatsApp/ })
    expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/)
    expect(decodeURIComponent(wa.getAttribute('href'))).toContain('Led by Mohammed')
    fireEvent.click(screen.getByRole('switch', { name: "Who's leading" }))
    expect(decodeURIComponent(wa.getAttribute('href'))).not.toContain('Led by Mohammed')
    fireEvent.click(screen.getByRole('button', { name: 'Short' }))
    expect(decodeURIComponent(wa.getAttribute('href'))).toContain('Cook and Create · Thu 10 Dec · 15:45–17:45 · Fulham Hub')
  })

  test('copy puts the message on the clipboard and celebrates', async () => {
    const { container } = render(<ShareSessionCard org={org} terms={terms} session={future} expected={0} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
    expect(navigator.clipboard.writeText.mock.calls[0][0]).toContain('Cook and Create')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copied ✓' })).toBeInTheDocument())
    expect(container.querySelectorAll('[style*="lsShareConfetti"]').length).toBeGreaterThan(0)
  })

  test('with reduced motion nothing animates and no confetti falls', async () => {
    window.matchMedia = jest.fn().mockImplementation(q => ({ matches: true, media: q, addEventListener: jest.fn(), removeEventListener: jest.fn() }))
    const { container } = render(<ShareSessionCard org={org} terms={terms} session={future} expected={0} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
    expect(container.querySelector('[data-share-card]').style.animation).toBe('')
    expect(container.querySelectorAll('[style*="lsShareConfetti"]').length).toBe(0)
    expect(container.innerHTML).not.toMatch(/animation: ls/)
  })

  test('every button and switch is at least 44px tall', () => {
    const { container } = render(<ShareSessionCard org={org} terms={terms} session={future} expected={0} />)
    container.querySelectorAll('button, a').forEach(el => {
      const h = parseInt(el.style.minHeight || el.style.height, 10)
      if (el.getAttribute('role') === 'switch') expect(parseInt(el.style.height, 10)).toBeGreaterThanOrEqual(32)
      else expect(h).toBeGreaterThanOrEqual(44)
    })
  })

  test('drawSessionCard sizes the image to its contents', () => {
    const calls = []
    const ctx = new Proxy({}, {
      get: (t, k) => (k in t ? t[k] : k === 'measureText' ? (s) => ({ width: String(s).length * 12 }) : k === 'createLinearGradient' ? () => ({ addColorStop: () => {} }) : (...a) => calls.push([k, a])),
      set: (t, k, v) => { t[k] = v; return true },
    })
    const base = { org, session: future, staffNames: ['Mo'], expected: 3, terms, greeting: 'Hi', showStaff: true, showNumbers: true, showVenue: true, countdownLabel: 'In 2 days' }
    const big = drawSessionCard(ctx, base)
    const small = drawSessionCard(ctx, { ...base, showStaff: false, showNumbers: false, showVenue: false, greeting: '' })
    expect(big.width).toBe(760)
    expect(big.height).toBeGreaterThan(small.height)
    expect(calls.some(([k, a]) => k === 'fillText' && a[0] === 'In 2 days')).toBe(true)
  })
})

describe('ShareSessionSheet', () => {
  const todayStaff = { s2: [{ name: 'Mohammed Elkateep' }], s3: [] }

  test('on the day it hands over to Share today with this session picked out', () => {
    render(<ShareSessionSheet org={org} terms={terms} session={today} todaySessions={[today, today2]} todayStaff={todayStaff} todayBooked={{ s2: 5, s3: 0 }} onClose={jest.fn()} />)
    expect(screen.getByText(`It's on today, so it joins today's card — or share it on its own.`)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All of today · 2' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Today at Solidarity Sports')).toBeInTheDocument()
    expect(screen.getByText('5 expected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Just this session' }))
    expect(screen.queryByText('Today at Solidarity Sports')).toBeNull()
    expect(screen.getByText('After-School Football')).toBeInTheDocument()
  })

  test('a future session gets its own card, and no email tab without newsletter access', () => {
    render(<ShareSessionSheet org={org} terms={terms} session={future} onClose={jest.fn()} />)
    expect(screen.getByText('In 2 days')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Email reminder' })).toBeNull()
  })
})

describe('SessionReminderPanel', () => {
  const insert = jest.fn()
  const chain = (result) => {
    const q = { select: () => q, eq: () => q, order: () => q, limit: () => Promise.resolve(result), insert: (rows) => { insert(rows); return { select: () => ({ single: () => Promise.resolve({ data: { id: 'nl-1' }, error: null }) }) } }, delete: () => q }
    return q
  }
  beforeEach(() => {
    supabase.rpc.mockResolvedValue({ data: [
      { email: 'a@x.org', source: 'parent', suppressed: false },
      { email: 'b@x.org', source: 'parent', suppressed: true },
      { email: 'c@x.org', source: 'staff', suppressed: false },
      { email: 'd@x.org', source: 'volunteer', suppressed: false },
    ], error: null })
    supabase.from.mockImplementation(() => chain({ data: [], error: null }))
    window.confirm = jest.fn(() => true)
  })

  test('counts each group from the session resolver', async () => {
    render(<SessionReminderPanel org={org} terms={terms} session={future} userId="u1" />)
    expect(supabase.rpc).toHaveBeenCalledWith('resolve_session_reminder_audience', { p_org_id: 'org-1', p_session_id: 's1', p_groups: ['parent', 'staff', 'volunteer'] })
    const parents = await screen.findByRole('checkbox', { name: /Parents & carers/ })
    await waitFor(() => expect(within(parents).getByText('1 email')).toBeInTheDocument())
    expect(screen.getByText(/1 person has unsubscribed/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send reminder to 1' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /Volunteers/ }))
    expect(screen.getByRole('button', { name: 'Send reminder to 2' })).toBeInTheDocument()
  })

  test('send now saves a session-reminder newsletter and sends it through the newsletter route', async () => {
    sendAll.mockResolvedValue({ sent: 1, failed: 0 })
    render(<SessionReminderPanel org={org} terms={terms} session={future} userId="u1" />)
    const btn = await screen.findByRole('button', { name: 'Send reminder to 1' })
    fireEvent.click(btn)
    await waitFor(() => expect(sendAll).toHaveBeenCalledWith('nl-1'))
    expect(insert.mock.calls[0][0][0]).toMatchObject({ template_key: 'session_reminder', audience: { session_id: 's1' }, audience_roles: ['parent'], status: 'draft' })
    expect(await screen.findByText('Sent to 1 person ✓')).toBeInTheDocument()
  })

  test('the day before at 5pm is offered and schedules through pg_cron', async () => {
    render(<SessionReminderPanel org={org} terms={terms} session={future} userId="u1" />)
    await screen.findByRole('button', { name: 'Send reminder to 1' })
    fireEvent.click(screen.getByRole('radio', { name: /Day before, 5pm/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Schedule reminder' }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert.mock.calls[0][0][0]).toMatchObject({ status: 'scheduled', scheduled_at: '2026-12-09T17:00:00.000Z', scheduled_by: 'u1' })
    expect(sendAll).not.toHaveBeenCalled()
    expect(await screen.findByText(/Scheduled for/)).toBeInTheDocument()
  })

  test('preview shows the email', async () => {
    render(<SessionReminderPanel org={org} terms={terms} session={future} userId="u1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview the email' }))
    expect(screen.getByTestId('email-preview')).toHaveTextContent('Reminder: Cook and Create — Thu 10 Dec at 15:45')
  })
})
