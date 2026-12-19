import React from 'react'
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react'
import Hub, { SessionQuickActions } from './Hub'
import { supabase } from '../../lib/supabase'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { SESSION_RISK_SELECT } from '../riskassessments/SessionRiskRow'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../../lib/useRealtimeTable', () => ({ useRealtimeTable: () => {} }))
jest.mock('../../lib/storageUrl', () => ({ signRows: rows => Promise.resolve(rows), signedUrl: () => Promise.resolve('') }))
jest.mock('../../lib/hrAccess', () => ({ useHrAttention: () => ({ show: false }) }))
jest.mock('../../context/ModuleAccessContext', () => ({ useModuleAccess: jest.fn() }))
jest.mock('../../services/pushNotifications', () => ({ isPushSupported: () => false }))
jest.mock('../safeguarding/CauseForConcernForm', () => () => null)
jest.mock('../registers/LiveRegister', () => () => null)
jest.mock('../children/ChildrenDirectory', () => ({ InviteParentModal: () => null }))
jest.mock('../volunteers/AddVolunteersToSessionModal', () => () => null)
jest.mock('../shared/HistoricalAttendanceModal', () => () => null)
jest.mock('../incidents/ReportChips', () => () => null)

beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  useModuleAccess.mockReturnValue({ levels: {} })
  supabase.from.mockImplementation(() => {
    const query = { then: resolve => Promise.resolve({ data: [], error: null }).then(resolve) }
    for (const method of ['select', 'eq', 'order', 'range', 'is', 'in', 'not', 'limit', 'gte', 'lte', 'single']) query[method] = () => query
    return query
  })
})

const org = { id: 'test-org', name: 'Community Club', modules: ['reports', 'registers'], primary_color: '#315B46' }

test('risk assessment picker escapes the card and has no session photo upload', async () => {
  const openCard = jest.fn()
  const { container } = render(<div onClick={openCard} style={{ overflow: 'hidden', transform: 'translateY(-2px)' }}>
    <SessionQuickActions session={{ id: 'session-1', title: 'Sports' }} org={org} orgId={org.id} />
  </div>)
  fireEvent.click(await screen.findByRole('button', { name: /Attach one/ }))
  const search = await screen.findByPlaceholderText('Search risk assessments…')
  expect(container).not.toContainElement(search)
  fireEvent.click(search)
  expect(openCard).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: /Add Photo/ })).not.toBeInTheDocument()
  expect(container.querySelector('input[type="file"]')).toBeNull()
})

test('Home opens the organisation sign-up codes without navigating away, even on an empty day', async () => {
  const onNavigate = jest.fn()
  render(<Hub org={{ ...org, slug: 'community-club' }} userProfile={{ role: 'admin' }} onNavigate={onNavigate} />)
  const trigger = await screen.findByRole('button', { name: 'Sign-up QR code' })
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: 'Sign-up QR code' })
  expect(dialog).toHaveTextContent('/register-child/community-club')
  fireEvent.click(within(dialog).getByRole('button', { name: /An adult/ }))
  expect(dialog).toHaveTextContent('/register-child/community-club?self=1')
  fireEvent.click(within(dialog).getByRole('button', { name: /A volunteer/ }))
  expect(dialog).toHaveTextContent('/register-volunteer/community-club')
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(dialog).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
  expect(onNavigate).not.toHaveBeenCalled()
})

test('Home respects people access for the sign-up shortcut', async () => {
  useModuleAccess.mockReturnValue({ levels: { people: 'none' } })
  render(<Hub org={{ ...org, slug: 'club' }} userProfile={{ role: 'staff' }} onNavigate={jest.fn()} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  expect(screen.queryByRole('button', { name: 'Sign-up QR code' })).not.toBeInTheDocument()
})

test('Home renders one week-ahead list and routes its actions without the old filler banner', async () => {
  const onNavigate = jest.fn()
  render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={onNavigate} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  expect(screen.getAllByText('Week ahead')).toHaveLength(1)
  expect(screen.queryByText(/Keep making an impact/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByText('View current and past registers →'))
  expect(onNavigate).toHaveBeenCalledWith('registers', undefined)
  fireEvent.click(screen.getByText('Calendar →'))
  expect(onNavigate).toHaveBeenCalledWith('calendar', undefined)
})

test('on day one Home leaves out the panels that would only show zeros', async () => {
  render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  expect(screen.queryByText('Impact snapshot · this month')).not.toBeInTheDocument()
  expect(screen.queryByText('What are we learning?')).not.toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Today at a glance' })).not.toBeInTheDocument()
  // Nothing on today: the hero offers "Plan a session", so Quick actions does not repeat it.
  expect(screen.queryByRole('button', { name: /^New session$/ })).not.toBeInTheDocument()
  // Town setup is still available to admins through the shortcut.
  expect(screen.queryByRole('button', { name: /Add your town in Settings/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Weather' }))
  expect(screen.getByRole('button', { name: /Add your town in Settings/ })).toBeInTheDocument()
})

test('Home shows the five-day forecast only through the Weather shortcut', async () => {
  const originalFetch = global.fetch
  global.fetch = jest.fn(async url => {
    if (url.startsWith('https://geocoding-api.open-meteo.com/')) {
      return { ok: true, json: async () => ({ results: [{ name: 'London', latitude: 51.5, longitude: -0.1 }] }) }
    }
    if (url.startsWith('https://api.open-meteo.com/')) {
      const params = new URL(url).searchParams
      return { ok: true, json: async () => ({
        current: { temperature_2m: 10.2, weather_code: 3, wind_speed_10m: 8, is_day: params.get('current').includes('is_day') ? 0 : undefined },
        daily: {
          time: ['2026-12-06', '2026-12-07'], weather_code: [3, 2],
          temperature_2m_max: [11, 14], temperature_2m_min: [7, 8], precipitation_probability_max: [0, 12],
          wind_speed_10m_max: params.get('daily').includes('wind_speed_10m_max') ? [12, 32] : undefined,
        },
      }) }
    }
    return { ok: false, json: async () => ({}) }
  })
  try {
    render(<Hub org={{ ...org, city: 'London' }} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Weather' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Weather' }))
    const forecast = within(await sheet.findByRole('region', { name: /Weather in London/ }))
    expect(forecast.getByText('After dark')).toBeInTheDocument()
    expect(forecast.getByText('5 mph')).toBeInTheDocument()
    fireEvent.click(forecast.getByRole('button', { name: /^Mon 7 Dec/ }))
    expect(forecast.getByText('Up to 20 mph')).toBeInTheDocument()
    expect(forecast.getByText('Hold on to your hats')).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region', { name: /Weather in London/ })).not.toBeInTheDocument()
  } finally {
    global.fetch = originalFetch
  }
})

test('Home leaves out the learning and impact panels even once sessions have run', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  const earlier = `${today.slice(0, 7)}-01` < today ? `${today.slice(0, 7)}-01` : today
  const delivered = { id: 'd1', org_id: org.id, title: 'Football', session_date: earlier, start_time: '10:00:00', end_time: '11:00:00', closed_at: `${earlier}T11:00:00Z`, status: 'completed' }
  supabase.from.mockImplementation(table => {
    const query = { then: resolve => Promise.resolve({ data: table === 'sessions' ? [delivered] : [], error: null }).then(resolve) }
    for (const method of ['select', 'eq', 'order', 'range', 'is', 'in', 'not', 'limit', 'gte', 'lte', 'single']) query[method] = () => query
    return query
  })
  render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  // Wait for the delivered session to load, so the check below is not just a first render.
  await waitFor(() => expect(supabase.from).toHaveBeenCalledWith('sessions'))
  expect(screen.queryByText('Impact snapshot · this month')).not.toBeInTheDocument()
  expect(screen.queryByText('What are we learning?')).not.toBeInTheDocument()
})

test('restricted staff do not see report widgets or creation shortcuts', async () => {
  useModuleAccess.mockReturnValue({ levels: { reports: 'none', planner: 'view', people: 'none', risk_assessments: 'view' } })
  render(<Hub org={org} userProfile={{ role: 'staff' }} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  expect(screen.queryByText('Impact snapshot · this month')).not.toBeInTheDocument()
  expect(screen.queryByText('What are we learning?')).not.toBeInTheDocument()
  expect(screen.queryByText(/New session/i)).not.toBeInTheDocument()
  expect(screen.queryByText(/Plan a session/i)).not.toBeInTheDocument()
})

function mockAttachment({ saved = false, error = null } = {}) {
  const assessment = { id: 'ra1', name: 'Day trip assessment', status: 'approved' }
  const insert = jest.fn()
  const select = jest.fn()
  supabase.from.mockImplementation(table => {
    let inserting = false
    const query = {
      then: resolve => Promise.resolve(inserting
        ? { data: null, error }
        : { data: table === 'risk_assessments' ? [assessment] : saved ? [{ risk_assessments: assessment }] : [], error: null }).then(resolve),
      insert: value => { inserting = true; insert(table, value); return query },
      select: value => { select(value); return query },
    }
    for (const method of ['eq', 'order', 'limit']) query[method] = () => query
    return query
  })
  return { insert, select }
}

test('existing attachment loads using the explicit organisation relationship', async () => {
  const { select } = mockAttachment({ saved: true })
  render(<SessionQuickActions session={{ id: 's1' }} orgId={org.id} />)
  // Named, with its state, rather than a bare "attached".
  expect(await screen.findByRole('button', { name: /Risk assessment: Day trip assessment/ })).toBeInTheDocument()
  expect(select).toHaveBeenCalledWith(SESSION_RISK_SELECT)
})

test('successful attachment updates the badge and closes the picker', async () => {
  const { insert } = mockAttachment()
  render(<SessionQuickActions session={{ id: 's1', title: 'Day trip' }} orgId={org.id} />)
  fireEvent.click(await screen.findByRole('button', { name: /Attach one/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Day trip assessment/ }))
  expect(await screen.findByRole('button', { name: /Risk assessment: Day trip assessment/ })).toBeInTheDocument()
  expect(screen.queryByPlaceholderText('Search risk assessments…')).not.toBeInTheDocument()
  expect(insert).toHaveBeenCalledWith('risk_assessment_sessions', { assessment_id: 'ra1', session_id: 's1', org_id: org.id })
})

test('failed attachment keeps the picker open and shows the save error', async () => {
  mockAttachment({ error: { message: 'Permission denied' } })
  render(<SessionQuickActions session={{ id: 's1' }} orgId={org.id} />)
  fireEvent.click(await screen.findByRole('button', { name: /Attach one/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Day trip assessment/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied')
  expect(screen.getByPlaceholderText('Search risk assessments…')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Day trip assessment/ })).toBeEnabled()
})

test('an overrun row only reports and offers the register; the rest is on the session card in Sessions', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  const item = { id: 'late', org_id: org.id, title: 'Morning club', session_date: today, start_time: '00:00', end_time: '00:00', location: 'Hall' }
  supabase.storage = { from: () => ({ list: async () => ({ data: [] }) }) }
  supabase.from.mockImplementation(table => {
    const query = { then: resolve => Promise.resolve({ data: table === 'sessions' ? [item] : [], error: null }).then(resolve) }
    for (const method of ['select', 'eq', 'order', 'range', 'is', 'in', 'not', 'limit', 'gte', 'lte', 'single']) query[method] = () => query
    return query
  })
  const onNavigate = jest.fn()
  render(<Hub org={org} userProfile={{ role: 'staff' }} onNavigate={onNavigate} />)
  const row = within(await screen.findByRole('article', { name: 'Morning club open register' }))
  expect(row.getByText('No names on the register yet')).toBeInTheDocument()
  expect(row.queryByRole('button', { name: 'Review & close' })).not.toBeInTheDocument()
  expect(row.queryByRole('button', { name: 'Enter from paper' })).not.toBeInTheDocument()
  fireEvent.click(row.getByRole('button', { name: 'Manage Morning club in Sessions' }))
  expect(onNavigate).toHaveBeenCalledWith('planner', { focusSessionId: 'late' })
  fireEvent.click(row.getByRole('button', { name: 'Open register' }))
  // Paper entry is still there, at the foot of the register itself.
  expect(within(screen.getByRole('dialog', { name: 'Register' })).getByRole('button', { name: /Enter from paper/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Leave the register/ }))
})

test('Home puts This week under the intro, ahead of the command centre, with Explore last', async () => {
  const { container } = render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  const html = container.innerHTML
  // This week sits directly under the intro card, before the grid that holds
  // Needs attention, today's sessions and the review.
  expect(html.indexOf('This week')).toBeLessThan(html.indexOf('Daily command centre'))
  // Coming up comes after the review, and Explore is the last section.
  expect(html.indexOf('Coming up')).toBeGreaterThan(html.indexOf('Daily command centre'))
  expect(html.indexOf('Explore')).toBeGreaterThan(html.indexOf('Coming up'))
})

test('on a trial, Home ends with a small footer strip that opens billing', async () => {
  const trialOrg = { ...org, plan: 'trial', trial_expires_at: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString() }
  const onNavigate = jest.fn()
  render(<Hub org={trialOrg} userProfile={{ role: 'admin' }} onNavigate={onNavigate} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  expect(screen.getByText(/left on your free trial/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Choose a plan →' }))
  expect(onNavigate).toHaveBeenCalledWith('settings', { section: 'billing' })
})

test('quick actions follow the day: open registers, missing staff, oldest reflection', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  const ended = { id: 's1', org_id: org.id, title: 'Running Group', session_date: today, start_time: '00:00', end_time: '00:00', location: 'Hall' }
  const attendanceRows = [
    { id: 'a1', session_id: 's1', child_id: 'c1', status: 'signed_in' },
    { id: 'a2', session_id: 's1', child_id: 'c2', status: 'signed_in' },
  ]
  supabase.from.mockImplementation(table => {
    const data = table === 'sessions' ? [ended] : table === 'attendance' ? attendanceRows : []
    const query = { then: resolve => Promise.resolve({ data, error: null }).then(resolve) }
    for (const method of ['select', 'eq', 'order', 'range', 'is', 'in', 'not', 'limit', 'gte', 'lte', 'single']) query[method] = () => query
    return query
  })
  const fullOrg = { ...org, modules: ['reports', 'registers', 'safeguarding', 'forms'] }
  render(<Hub org={fullOrg} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  expect(screen.getByText('Quick actions')).toBeInTheDocument()
  expect(screen.getByText('3 need you now')).toBeInTheDocument()
  expect(screen.getByText(/1 still open · 2 young people still signed in/)).toBeInTheDocument()
  expect(screen.getByText(/Team on is 0 for all 1 session/)).toBeInTheDocument()
  expect(screen.getByText(/Running Group · waiting since/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Close today\u2019s registers/ }))
  const dialog = await screen.findByRole('dialog', { name: "Close today's registers" })
  expect(within(dialog).getByText('Running Group')).toBeInTheDocument()
  expect(within(dialog).getByText(/2 still signed in/)).toBeInTheDocument()
})

test('a volunteer gets the concern action but no register or injury actions', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  const ended = { id: 's1', org_id: org.id, title: 'Running Group', session_date: today, start_time: '00:00', end_time: '00:00', location: 'Hall' }
  supabase.from.mockImplementation(table => {
    const data = table === 'sessions' ? [ended] : []
    const query = { then: resolve => Promise.resolve({ data, error: null }).then(resolve) }
    for (const method of ['select', 'eq', 'order', 'range', 'is', 'in', 'not', 'limit', 'gte', 'lte', 'single']) query[method] = () => query
    return query
  })
  const fullOrg = { ...org, modules: ['reports', 'registers', 'safeguarding', 'forms'] }
  render(<Hub org={fullOrg} userProfile={{ role: 'volunteer' }} onNavigate={jest.fn()} />)
  await screen.findByRole('region', { name: 'Daily command centre' })
  expect(screen.getByRole('button', { name: /Raise a concern/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Close today\u2019s registers/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Log an injury/ })).not.toBeInTheDocument()
})

// ── Mobile shortcuts bar ────────────────────────────────────────────────────

class MockIO {
  constructor(cb) { this.cb = cb; this.observed = []; MockIO.instances.push(this) }
  observe(el) { this.observed.push(el) }
  unobserve() {}
  disconnect() {}
}
MockIO.instances = []

function setWidth(w) {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
}

describe('mobile Home shortcuts', () => {
  beforeEach(() => {
    MockIO.instances = []
    global.IntersectionObserver = MockIO
    Element.prototype.scrollIntoView = jest.fn()
    setWidth(390)
  })
  afterEach(() => {
    delete global.IntersectionObserver
    delete Element.prototype.scrollIntoView
    setWidth(1024)
  })

  test('on a phone the bar offers the sections that exist, and a tap jumps to one', async () => {
    render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
    const bar = await screen.findByRole('navigation', { name: 'Jump to a section' })
    // Nothing on today and nothing to review: those chips stay away rather
    // than pointing at sections that are not on the page.
    expect(within(bar).getByRole('button', { name: /Attention/ })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /Coming up/ })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /Explore/ })).toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: /^Today/ })).not.toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: /Review/ })).not.toBeInTheDocument()
    fireEvent.click(within(bar).getByRole('button', { name: /Coming up/ }))
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(within(bar).getByRole('button', { name: /Coming up/ })).toHaveAttribute('aria-current', 'true')
  })

  test('on desktop there is no shortcuts bar', async () => {
    setWidth(1280)
    render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
    await screen.findByRole('region', { name: 'Daily command centre' })
    expect(screen.queryByRole('navigation', { name: 'Jump to a section' })).not.toBeInTheDocument()
  })

  test('scroll-spy lights the chip for the section in view', async () => {
    render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
    const bar = await screen.findByRole('navigation', { name: 'Jump to a section' })
    const explore = document.getElementById('home-explore')
    expect(explore).not.toBeNull()
    const spy = MockIO.instances.find(io => io.observed.includes(explore))
    expect(spy).toBeDefined()
    act(() => spy.cb([{ isIntersecting: true, target: explore }]))
    expect(within(bar).getByRole('button', { name: /Explore/ })).toHaveAttribute('aria-current', 'true')
    expect(within(bar).getByRole('button', { name: /Coming up/ })).not.toHaveAttribute('aria-current')
  })

  test('the Review chip badges the reflections still waiting', async () => {
    // Yesterday, not a fixed day of the month: Home reviews only the last
    // REVIEW_WINDOW_DAYS (14) days, so a session on the 1st fell out of the
    // window from the 15th onwards and this test failed for half of every month.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
    const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10)
    const delivered = { id: 'd1', org_id: org.id, title: 'Football', session_date: yesterday, start_time: '10:00:00', end_time: '11:00:00', closed_at: `${yesterday}T11:00:00Z`, status: 'completed' }
    supabase.from.mockImplementation(table => {
      const query = { then: resolve => Promise.resolve({ data: table === 'sessions' ? [delivered] : [], error: null }).then(resolve) }
      for (const method of ['select', 'eq', 'order', 'range', 'is', 'in', 'not', 'limit', 'gte', 'lte', 'single']) query[method] = () => query
      return query
    })
    render(<Hub org={org} userProfile={{ role: 'admin' }} onNavigate={jest.fn()} />)
    const bar = await screen.findByRole('navigation', { name: 'Jump to a section' })
    const reviewChip = await within(bar).findByRole('button', { name: /Review/ })
    expect(within(reviewChip).getByText('1')).toBeInTheDocument()
    // The same reflection is also owed in Attention ("1 reflection to
    // write"), so that chip badges too.
    expect(within(bar).getByRole('button', { name: /Attention/ })).toHaveTextContent('1')
  })
})
