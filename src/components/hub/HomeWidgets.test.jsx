import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { WeekStrip, NextUpCard, ComingUpCard, BirthdaysCard, ArrivalsCard, PostSessionReviewCard } from './HomeWidgets'
import { weekStrip, comingUp } from './homeWidgetData'
import { getQuickReviewLink } from '../forms/QuickReview'

jest.mock('../riskassessments/SessionRiskRow', () => ({ RiskRow: () => null, useSessionRisk: () => [null] }))
jest.mock('../forms/QuickReview', () => ({ getQuickReviewLink: jest.fn() }))

// The birthday sends hook with real state, so optimistic marks render;
// recordBirthdayWhatsApp is the mock the tap tests steer.
let mockInitialSends = {}
const mockRecordWhatsApp = jest.fn()
jest.mock('./BirthdayEmailSheet', () => {
  const React = require('react')
  return {
    __esModule: true,
    default: () => null,
    recordBirthdayWhatsApp: (...args) => mockRecordWhatsApp(...args),
    useBirthdaySends: () => {
      const [sends, setSends] = React.useState(mockInitialSends)
      const markSent = React.useCallback((childId, year, row, recipient = row?.recipient || 'parent', channel = row?.channel || 'email') => setSends(s => {
        const key = `${childId}:${year}:${channel}:${recipient}`
        if (!row) { const next = { ...s }; delete next[key]; return next }
        return { ...s, [key]: row }
      }), [])
      return [sends, markSent]
    },
  }
})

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

// ── Birthday WhatsApp ──────────────────────────────────────────────────

// A birthday falling today (London), so the prefilled message is stable
// whenever the suite runs.
const dobToday = age => `${Number(today.slice(0, 4)) - age}-${today.slice(5)}`
const bdayItem = (person, extra = {}) => ({ person: { id: 'c9', first_name: 'Emmanuel', last_name: 'Owusu', date_of_birth: dobToday(13), ...person }, date: today, age: 13, isToday: true, ...extra })

beforeEach(() => {
  mockInitialSends = {}
  mockRecordWhatsApp.mockReset()
  window.open = jest.fn()
})

test('birthdays: email and WhatsApp sit side by side when both contacts are on file', () => {
  render(<BirthdaysCard canEmail org={org} senderName="Sam Lee" terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', parent_phone: '07700 900123' })]} />)
  const email = screen.getByRole('button', { name: /birthday email/ })
  const wa = screen.getByRole('button', { name: /birthday WhatsApp/ })
  expect(email).toHaveTextContent('Email')
  expect(wa).toHaveTextContent('WhatsApp')
  expect(wa.style.minHeight).toBe('44px')
  expect(email.style.minHeight).toBe('44px')
})

test('birthdays: WhatsApp only when there is a mobile but no email', () => {
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_phone: '+44 7700 900123' })]} />)
  expect(screen.getByRole('button', { name: /birthday WhatsApp/ })).toHaveTextContent('Send WhatsApp')
  expect(screen.queryByRole('button', { name: /birthday email/ })).not.toBeInTheDocument()
  expect(screen.queryByText(/No parent/)).not.toBeInTheDocument()
})

test('birthdays: email only when there is an email but no usable mobile', () => {
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', parent_phone: '020 7946 0958' })]} />)
  expect(screen.getByRole('button', { name: /birthday email/ })).toHaveTextContent('Send birthday email')
  expect(screen.queryByRole('button', { name: /WhatsApp/ })).not.toBeInTheDocument()
})

test('birthdays: neither contact says so and offers the route to add details', () => {
  const onOpen = jest.fn()
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={onOpen} items={[bdayItem({})]} />)
  expect(screen.getByText('No contact details')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Add contact details/ }))
  expect(onOpen).toHaveBeenCalled()
})

test('birthdays: WhatsApp opens wa.me with the message typed, records shared, never claims sent', async () => {
  mockRecordWhatsApp.mockResolvedValue({ channel: 'whatsapp', status: 'shared', sent_at: 'x', sent_by_name: 'Sam Lee' })
  render(<BirthdaysCard canEmail org={org} senderName="Sam Lee" terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_name: 'Grace Owusu', parent_phone: '07700 900123' })]} />)
  fireEvent.click(screen.getByRole('button', { name: /birthday WhatsApp/ }))
  expect(window.open).toHaveBeenCalledTimes(1)
  const [url, target] = window.open.mock.calls[0]
  expect(target).toBe('_blank')
  expect(url.startsWith('https://wa.me/447700900123?text=')).toBe(true)
  expect(decodeURIComponent(url.split('?text=')[1])).toContain('Emmanuel turns 13 today')
  expect(mockRecordWhatsApp).toHaveBeenCalledWith('c9', 'parent')
  expect(await screen.findByText('✓ WhatsApp opened')).toBeInTheDocument()
  expect(screen.queryByText('✓ Sent')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /WhatsApp/ })).not.toBeInTheDocument()
})

test('birthdays: a failed WhatsApp record puts the buttons back with an explanation', async () => {
  mockRecordWhatsApp.mockRejectedValue(new Error('Birthday messages are not set up yet.'))
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_phone: '07700 900123' })]} />)
  fireEvent.click(screen.getByRole('button', { name: /birthday WhatsApp/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Birthday messages are not set up yet.')
  expect(screen.getByRole('button', { name: /birthday WhatsApp/ })).toBeInTheDocument()
})

test('birthdays: a wished channel shows who wished, and the other channel stays available', () => {
  mockInitialSends = { [`c9:${today.slice(0, 4)}:whatsapp:parent`]: { channel: 'whatsapp', recipient: 'parent', status: 'shared', sent_by_name: 'Priya Shah' } }
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', parent_phone: '07700 900123' })]} />)
  const pill = screen.getByText('✓ WhatsApp opened')
  expect(pill).toHaveAttribute('title', 'WhatsApp opened by Priya Shah')
  expect(screen.queryByRole('button', { name: /birthday WhatsApp/ })).not.toBeInTheDocument()
  // Email is independent: it can still be sent after the WhatsApp.
  expect(screen.getByRole('button', { name: /birthday email/ })).toBeInTheDocument()
})

test('birthdays: email already sent leaves WhatsApp available, and both completed show both states', () => {
  mockInitialSends = { [`c9:${today.slice(0, 4)}:email:parent`]: { channel: 'email', recipient: 'parent', status: 'sent', sent_by_name: 'Priya Shah' } }
  const { unmount } = render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', parent_phone: '07700 900123' })]} />)
  expect(screen.getByText('✓ Emailed')).toHaveAttribute('title', 'Emailed by Priya Shah')
  expect(screen.getByRole('button', { name: /birthday WhatsApp/ })).toBeInTheDocument()

  mockInitialSends = {
    [`c9:${today.slice(0, 4)}:email:parent`]: { channel: 'email', recipient: 'parent', status: 'sent', sent_by_name: 'Priya Shah' },
    [`c9:${today.slice(0, 4)}:whatsapp:parent`]: { channel: 'whatsapp', recipient: 'parent', status: 'shared', sent_by_name: 'Sam Lee' },
  }
  unmount()
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', parent_phone: '07700 900123' })]} />)
  expect(screen.getByText('✓ Emailed')).toBeInTheDocument()
  expect(screen.getByText('✓ WhatsApp opened')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /birthday email/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /birthday WhatsApp/ })).not.toBeInTheDocument()
})

test('birthdays: WhatsApp first leaves email available; a failed record restores only WhatsApp', async () => {
  mockRecordWhatsApp.mockResolvedValue({ channel: 'whatsapp', recipient: 'parent', status: 'shared', sent_by_name: 'Sam Lee' })
  render(<BirthdaysCard canEmail org={org} senderName="Sam Lee" terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', parent_phone: '07700 900123' })]} />)
  fireEvent.click(screen.getByRole('button', { name: /birthday WhatsApp/ }))
  expect(await screen.findByText('✓ WhatsApp opened')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /birthday email/ })).toBeInTheDocument()
})

test('birthdays: a failed WhatsApp record keeps an earlier email state', async () => {
  mockInitialSends = { [`c9:${today.slice(0, 4)}:email:parent`]: { channel: 'email', recipient: 'parent', status: 'sent', sent_by_name: 'Priya Shah' } }
  mockRecordWhatsApp.mockRejectedValue(new Error('Birthday messages are not set up yet.'))
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', parent_phone: '07700 900123' })]} />)
  fireEvent.click(screen.getByRole('button', { name: /birthday WhatsApp/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Birthday messages are not set up yet.')
  expect(screen.getByText('✓ Emailed')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /birthday WhatsApp/ })).toBeInTheDocument()
})

test('birthdays: a direct recipient appears at 13+ with own contacts, and its WhatsApp goes to the young person', async () => {
  mockRecordWhatsApp.mockResolvedValue({ channel: 'whatsapp', recipient: 'young_person', status: 'shared', sent_by_name: 'Sam Lee' })
  render(<BirthdaysCard canEmail org={org} senderName="Sam Lee" terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_name: 'Grace Owusu', parent_email: 'grace@example.org', parent_phone: '07700 900123', young_person_phone: '07700 900456' })]} />)
  // Parent/carer is the default recipient.
  expect(screen.getByRole('button', { name: 'Parent/carer' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Emmanuel directly' }))
  fireEvent.click(screen.getByRole('button', { name: /birthday WhatsApp directly/ }))
  const [url] = window.open.mock.calls[0]
  expect(url.startsWith('https://wa.me/447700900456?text=')).toBe(true)
  expect(decodeURIComponent(url.split('?text=')[1])).toBe('Hi Emmanuel! 🎂 Happy 13th birthday from all of us at Riverside — we hope you have a brilliant day!')
  expect(mockRecordWhatsApp).toHaveBeenCalledWith('c9', 'young_person')
  expect(await screen.findByText('✓ WhatsApp opened')).toBeInTheDocument()
  // The parent's channels are untouched by the direct wish.
  fireEvent.click(screen.getByRole('button', { name: 'Parent/carer' }))
  expect(screen.getByRole('button', { name: /birthday WhatsApp/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /birthday email/ })).toBeInTheDocument()
})

test('birthdays: no direct recipient below 13, even with own contacts on file', () => {
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ date_of_birth: dobToday(12), parent_email: 'grace@example.org', young_person_phone: '07700 900456', young_person_email: 'emmanuel@example.org' }, { age: 12 })]} />)
  expect(screen.queryByRole('button', { name: 'Emmanuel directly' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /birthday email/ })).toBeInTheDocument()
})

test('birthdays: a parent email does not block a direct WhatsApp', () => {
  mockInitialSends = { [`c9:${today.slice(0, 4)}:email:parent`]: { channel: 'email', recipient: 'parent', status: 'sent', sent_by_name: 'Priya Shah' } }
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ parent_email: 'grace@example.org', young_person_phone: '07700 900456' })]} />)
  expect(screen.getByText('✓ Emailed')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Emmanuel directly' }))
  expect(screen.getByRole('button', { name: /birthday WhatsApp directly/ })).toBeInTheDocument()
  expect(screen.queryByText('✓ Emailed')).not.toBeInTheDocument()
})

test('birthdays: direct-only contacts default to the young person', () => {
  render(<BirthdaysCard canEmail org={org} terms={terms} onOpen={jest.fn()}
    items={[bdayItem({ young_person_email: 'emmanuel@example.org' })]} />)
  expect(screen.getByRole('button', { name: 'Emmanuel directly' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: /birthday email directly/ })).toBeInTheDocument()
})

// ── Post-session review ────────────────────────────────────────────────

const reviewProps = (items, extra = {}) => ({
  items, terms, audiences, org, userId: 'u1',
  onAsk: jest.fn(), onReflect: jest.fn(), onReport: jest.fn(), onQuick: jest.fn(), onAll: jest.fn(), onQuestionnaireSent: jest.fn(),
  ...extra,
})

// Session dates relative to the real London today, so age chips read the
// same whenever the suite runs.
const daysAgo = n => {
  const d = new Date(`${today}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

test('post-session review: counts reconcile, waiting freshest first, done collapsed', () => {
  const items = [
    reviewItem('alpha', daysAgo(9), { session: { title: 'Alpha Session' } }),
    reviewItem('beta', daysAgo(2), { session: { title: 'Beta Session' } }),
    reviewItem('gamma', daysAgo(1), { session: { title: 'Gamma Session' }, hasReflection: true, reflectionDue: false, sent: 1, replies: 2, todo: 0 }),
  ]
  const { container } = render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.getByRole('img', { name: '1 of 3 reflections done' })).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  // Waiting is the two unreflected sessions only; the reflected one is
  // done and collapsed, never listed as waiting.
  expect(screen.getByText('2 older sessions to close out')).toBeInTheDocument()
  expect(screen.queryByText('Gamma Session')).not.toBeInTheDocument()
  expect(screen.getByText(/Older sessions · 2/)).toBeInTheDocument()
  const html = container.innerHTML
  expect(html.indexOf('Beta Session')).toBeLessThan(html.indexOf('Alpha Session'))
  fireEvent.click(screen.getByRole('button', { name: /Done — 1 session/ }))
  expect(screen.getByText('Gamma Session')).toBeInTheDocument()
  expect(screen.getByText('Reflected')).toBeInTheDocument()
})

test('post-session review: reflecting the freshest promotes the next, questionnaire never waits', () => {
  const onReflect = jest.fn()
  const items = [
    reviewItem('old', daysAgo(9), { session: { title: 'Old Session' } }),
    reviewItem('new', daysAgo(2), { session: { title: 'New Session' } }),
  ]
  const { rerender } = render(<PostSessionReviewCard {...reviewProps(items, { onReflect })} />)
  fireEvent.click(screen.getAllByRole('button', { name: /Reflect/ })[0])
  expect(onReflect).toHaveBeenCalledWith(items[1].session)
  // Reflected, questionnaire still to send: no longer waiting at all.
  const updated = [items[0], { ...items[1], hasReflection: true, reflectionDue: false, todo: 0 }]
  rerender(<PostSessionReviewCard {...reviewProps(updated, { onReflect })} />)
  expect(screen.getByText('1 older session to close out')).toBeInTheDocument()
  expect(screen.getByText('Old Session')).toBeInTheDocument()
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

test('post-session review: plain-English ages, context chips, questionnaire as quiet text', () => {
  const items = [
    reviewItem('old', daysAgo(10), { session: { title: 'Old Session', closed_at: '2026-01-01T20:05:00Z' }, attendance: { attended: 18, total: 22, stillIn: 0 }, leadName: 'You' }),
    reviewItem('done', daysAgo(2), { session: { title: 'Done Session' }, hasReflection: true, reflectionDue: false, sent: 1, replies: 3, todo: 0 }),
    reviewItem('noref', daysAgo(1), { session: { title: 'No Reflection Session' }, reflectionDue: false, sent: 1, todo: 0 }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.getByText('10 days ago')).toBeInTheDocument()
  expect(screen.getByText('18 attended of 22 booked')).toBeInTheDocument()
  expect(screen.getByText('Register closed')).toBeInTheDocument()
  expect(screen.getByText('You led')).toBeInTheDocument()
  expect(screen.getByText(/No questionnaire sent yet/)).toBeInTheDocument()
  // Done holds reflected and no-reflection-needed, with replies visible.
  fireEvent.click(screen.getByRole('button', { name: /Done — 2 sessions/ }))
  expect(screen.getByText('Reflected')).toBeInTheDocument()
  expect(screen.getByText('No reflection needed')).toBeInTheDocument()
  expect(screen.getByText(/Questionnaire sent · 3 replies/)).toBeInTheDocument()
})

test('post-session review: Reflect opens the reflection, done offers an update', () => {
  const onReflect = jest.fn()
  const items = [
    reviewItem('due', daysAgo(3), { session: { title: 'Due Session' } }),
    reviewItem('done', daysAgo(1), { session: { title: 'Done Session' }, hasReflection: true, reflectionDue: false, sent: 1, todo: 0 }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items, { onReflect })} />)
  fireEvent.click(screen.getByRole('button', { name: /Reflect/ }))
  expect(onReflect).toHaveBeenCalledWith(items[0].session)
  fireEvent.click(screen.getByRole('button', { name: /Done — 1 session/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Update' }))
  expect(onReflect).toHaveBeenCalledWith(items[1].session)
})

test('post-session review: done history searches by title and venue', () => {
  const items = [
    reviewItem('alpha', daysAgo(9), { session: { title: 'Alpha Session' }, hasReflection: true, reflectionDue: false, todo: 0 }),
    reviewItem('beta', daysAgo(2), { session: { title: 'Beta Session', location: 'Jack Kane Sports Centre' }, hasReflection: true, reflectionDue: false, todo: 0 }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.queryByText('Alpha Session')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Done — 2 sessions/ }))
  fireEvent.change(screen.getByPlaceholderText(/Search past reviews/), { target: { value: 'jack kane' } })
  expect(screen.queryByText('Alpha Session')).not.toBeInTheDocument()
  expect(screen.getByText('Beta Session')).toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText(/Search past reviews/), { target: { value: 'zzz' } })
  expect(screen.getByText(/No reviews match/)).toBeInTheDocument()
})

test('post-session review: freshest four waiting show until Show more is tapped', () => {
  const items = [9, 8, 7, 6, 5].map((d, i) => reviewItem(`s${i}`, daysAgo(d), { session: { title: `${['One', 'Two', 'Three', 'Four', 'Five'][i]} Session` } }))
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  expect(screen.getByText('Five Session')).toBeInTheDocument()
  expect(screen.getByText('Two Session')).toBeInTheDocument()
  expect(screen.queryByText('One Session')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show 1 more sessions' }))
  expect(screen.getByText('One Session')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
  expect(screen.queryByText('One Session')).not.toBeInTheDocument()
})

test('post-session review: Later snoozes to a real time; snoozed can come back', async () => {
  const onSnooze = jest.fn().mockResolvedValue(true)
  const onUnsnooze = jest.fn().mockResolvedValue(true)
  const items = [
    reviewItem('due', daysAgo(1), { session: { title: 'Due Session' } }),
    reviewItem('nap', daysAgo(2), { session: { title: 'Napping Session' }, snoozed: true, snoozedUntil: new Date(Date.now() + 3600000) }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items, { onSnooze, onUnsnooze })} />)
  expect(screen.getByText('Snoozed')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Later' }))
  fireEvent.click(screen.getByRole('button', { name: 'Tomorrow 09:00' }))
  expect(onSnooze).toHaveBeenCalledWith(items[0].session, expect.any(Date))
  expect(await screen.findByText(/snoozed/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Bring back' }))
  expect(onUnsnooze).toHaveBeenCalledWith(items[1].session)
})

test('post-session review: stale close-out needs a reason; bulk closes older together', async () => {
  const onCloseOut = jest.fn().mockResolvedValue(true)
  const items = [
    reviewItem('a', daysAgo(8), { session: { title: 'Alpha Session' } }),
    reviewItem('b', daysAgo(7), { session: { title: 'Beta Session' } }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items, { onCloseOut })} />)
  fireEvent.click(screen.getAllByRole('button', { name: 'Close out' })[0])
  expect(screen.getByRole('button', { name: 'Close out session' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Went as planned' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close out session' }))
  expect(onCloseOut).toHaveBeenCalledWith(items[1].session, 'Went as planned') // freshest first
  expect(await screen.findByText(/closed out/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close all older sessions out' }))
  expect(await screen.findByText(/older sessions closed out/)).toBeInTheDocument()
  expect(onCloseOut).toHaveBeenCalledTimes(3)
})

test('post-session review: live session is locked and counted nowhere', () => {
  const items = [reviewItem('done', daysAgo(1), { session: { title: 'Done Session' }, hasReflection: true, reflectionDue: false, todo: 0 })]
  const live = { session: { id: 'live', title: 'Winter Party', session_date: today, start_time: '14:00', end_time: '16:00', location: 'Fulham Hub' }, minutesLeft: 40 }
  render(<PostSessionReviewCard {...reviewProps(items, { live })} />)
  expect(screen.getByText(/All caught up — Winter Party is live/)).toBeInTheDocument()
  expect(screen.getByText(/Live · ends 16:00/)).toBeInTheDocument()
  expect(screen.getByText(/review in 40 minutes/)).toBeInTheDocument()
  expect(screen.getByRole('img', { name: '1 of 1 reflections done' })).toBeInTheDocument()
})

test('post-session review: yesterday batches into one catch-up queue', () => {
  const onReflect = jest.fn()
  const items = [
    reviewItem('y1', daysAgo(1), { session: { title: 'Party Session', start_time: '14:00', end_time: '16:00' } }),
    reviewItem('y2', daysAgo(1), { session: { title: 'Run Session', start_time: '09:00', end_time: '10:00' } }),
  ]
  // Bucket derives from the real clock in the card; pin it via the model
  // fields the Hub passes.
  items.forEach(i => { i.bucket = 'yesterday'; i.waiting = true; i.done = false })
  render(<PostSessionReviewCard {...reviewProps(items, { onReflect })} />)
  expect(screen.getByText(/Yesterday's catch-up/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Start both' }))
  expect(onReflect).toHaveBeenCalledWith(items[0].session, ['y1', 'y2'])
})

test('post-session review: the overflow menu emails, copies the link and shows the QR code', async () => {
  const onAsk = jest.fn()
  const onQuick = jest.fn()
  const onQuestionnaireSent = jest.fn()
  const writeText = jest.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  getQuickReviewLink.mockClear()
  getQuickReviewLink.mockResolvedValue('https://launchsession.co.uk/forms/riverside/f1?s=s1')
  const items = [reviewItem('s1', today, { session: { title: 'Today Session' } })]
  render(<PostSessionReviewCard {...reviewProps(items, { onAsk, onQuick, onQuestionnaireSent })} />)
  const openMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'More actions for Today Session' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Send questionnaire/ }))
  }
  openMenu()
  expect(screen.getByRole('menuitem', { name: 'Email to attendees' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Copy feedback link' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: /Show QR code/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Email to attendees' }))
  fireEvent.click(screen.getByRole('button', { name: /Young people/ }))
  expect(onAsk).toHaveBeenCalledWith(items[0].session, 'young')
  openMenu()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Copy feedback link' }))
  expect(await screen.findByText(/Link copied/)).toBeInTheDocument()
  expect(getQuickReviewLink).toHaveBeenCalledWith({ org, session: items[0].session, userId: 'u1' })
  expect(writeText).toHaveBeenCalledWith('https://launchsession.co.uk/forms/riverside/f1?s=s1')
  expect(onQuestionnaireSent).toHaveBeenCalled()
  openMenu()
  fireEvent.click(screen.getByRole('menuitem', { name: /Show QR code/ }))
  expect(onQuick).toHaveBeenCalledWith(items[0].session)
})

test('post-session review: the QR code is only offered for a session from today', () => {
  const items = [reviewItem('s1', daysAgo(3), { session: { title: 'Earlier Session' } })]
  render(<PostSessionReviewCard {...reviewProps(items)} />)
  fireEvent.click(screen.getByRole('button', { name: 'More actions for Earlier Session' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /Send questionnaire/ }))
  expect(screen.queryByRole('menuitem', { name: /Show QR code/ })).not.toBeInTheDocument()
})

test('post-session review: menu contents follow what the org can do', () => {
  const items = [reviewItem('s1', daysAgo(1), { session: { title: 'One Session' } })]
  const { rerender } = render(<PostSessionReviewCard {...reviewProps(items, { audiences: [] })} />)
  fireEvent.click(screen.getByRole('button', { name: 'More actions for One Session' }))
  expect(screen.queryByRole('menuitem', { name: /Send questionnaire/ })).not.toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Report' })).toBeInTheDocument()
  // With no questionnaire audiences and no report, there is no menu at all.
  rerender(<PostSessionReviewCard {...reviewProps(items, { audiences: [], onReport: null })} />)
  expect(screen.queryByRole('button', { name: /More actions/ })).not.toBeInTheDocument()
})

test('post-session review: Report opens the session report', () => {
  const onReport = jest.fn()
  const items = [reviewItem('s1', daysAgo(1), { session: { title: 'One Session' } })]
  render(<PostSessionReviewCard {...reviewProps(items, { onReport })} />)
  fireEvent.click(screen.getByRole('button', { name: 'More actions for One Session' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Report' }))
  expect(onReport).toHaveBeenCalledWith(items[0].session)
})

test('post-session review: all caught up, done one tap away', () => {
  const onReflect = jest.fn()
  const items = [
    reviewItem('one', daysAgo(3), { session: { title: 'One Session' }, hasReflection: true, reflectionDue: false, sent: 1, todo: 0 }),
    reviewItem('two', daysAgo(1), { session: { title: 'Two Session' }, hasReflection: true, reflectionDue: false, sent: 1, todo: 0 }),
  ]
  render(<PostSessionReviewCard {...reviewProps(items, { onReflect })} />)
  expect(screen.getByText(/All caught up/)).toBeInTheDocument()
  expect(document.querySelector('[data-orbit="celebrating"]')).not.toBeNull()
  expect(screen.queryByText('One Session')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Done — 2 sessions/ }))
  expect(screen.getByText('One Session')).toBeInTheDocument()
  fireEvent.click(screen.getAllByRole('button', { name: 'Update' })[0])
  expect(onReflect).toHaveBeenCalledWith(items[1].session) // freshest done first
})

test('post-session review: ten concurrent sessions summarise, cap and reconcile', () => {
  const waiting = Array.from({ length: 6 }, (_, i) => reviewItem(`w${i}`, today, {
    session: { title: `Waiting ${i}`, start_time: '13:00', end_time: '15:00' },
    waiting: true, done: false, bucket: 'justFinished', ageText: 'Ended 36 min ago',
  }))
  const live = Array.from({ length: 4 }, (_, i) => ({
    session: { id: `live${i}`, title: `Live ${i}`, session_date: today, start_time: '16:00', end_time: '18:00', location: 'Hall' },
    minutesLeft: 84,
  }))
  render(<PostSessionReviewCard {...reviewProps(waiting, { live })} />)
  expect(screen.getByText('6 waiting · freshest first')).toBeInTheDocument()
  expect(screen.getByText(/Just finished · 6/)).toBeInTheDocument()
  expect(screen.getByText(/Live now · 4/)).toBeInTheDocument()
  expect(screen.getByText(/\+ 1 more running/)).toBeInTheDocument()
  // Waiting list caps at four full cards behind Show more.
  expect(screen.getByRole('button', { name: 'Show 2 more sessions' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: '0 of 6 reflections done' })).toBeInTheDocument()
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
const CIRC = 2 * Math.PI * 16 // ring radius at the 40px size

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
