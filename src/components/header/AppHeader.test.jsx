import React from 'react'
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react'
import AppHeader, { HeaderClock } from './AppHeader'

jest.mock('../../lib/supabase', () => ({ supabase: {} }))
jest.mock('../shared/OrgPageHero', () => ({ OrgLogo: () => <span data-testid="logo" /> }))

const today = '2026-12-09'
const brand = { primary: '#7C3AED', secondary: '#F6B44B', accent: '#F08A24', ink: '#4C1D95' }
const org = { id: 'o1', name: 'Livity Youth Edinburgh', slogan: 'Free youth sessions in Craigmillar' }
const search = {
  today, terms: { people: 'Young people', sessions: 'Sessions' },
  children: [{ id: 'c1', first_name: 'Amara', last_name: 'Diallo', group_name: 'Juniors' }, { id: 'c2', first_name: 'Kai', last_name: 'Nakamura' }],
  sessions: [{ id: 's1', title: 'Multi-sport', session_date: today, start_time: '23:00:00', end_time: '23:59:00', location: 'Jack Kane Sports Centre' }],
  pages: [{ kind: 'page', id: 'page:calendar', tab: 'calendar', title: 'Calendar', icon: 'calendar', sub: 'Page' }],
  actions: [{ key: 'session', label: 'New session', icon: 'add' }],
}
const box = () => screen.getByRole('combobox', { name: /Search young people/ })

const renderHeader = (props = {}) => {
  const onPick = jest.fn(), onAvatarClick = jest.fn()
  const utils = render(<AppHeader org={org} brand={brand} orgName={org.name} planText="Free trial" trialDaysLeft={3}
    isMobile={false} still userId="u1" userProfile={{ role: 'admin' }} userName="Mohammed Elkateep"
    bell={<button>Notifications</button>} search={search} onPick={onPick} onAvatarClick={onAvatarClick} {...props} />)
  return { ...utils, onPick, onAvatarClick }
}

beforeEach(() => { localStorage.clear() })

describe('AppHeader on Home', () => {
  it('shows who the organisation is, its trial and the person', () => {
    renderHeader()
    expect(screen.getByRole('banner', { name: 'Livity Youth Edinburgh header' })).toBeInTheDocument()
    expect(screen.getByText('“Free youth sessions in Craigmillar”')).toBeInTheDocument()
    expect(screen.getByText('Free trial')).toBeInTheDocument()
    expect(screen.getByText('3d left')).toBeInTheDocument()
    expect(screen.getByText('Mohammed')).toBeInTheDocument()
  })

  it('says Live now when a session is running, and opens its register', () => {
    const onLive = jest.fn()
    renderHeader({ live: true, liveTitle: 'Multi-sport', onLive })
    fireEvent.click(screen.getByRole('button', { name: 'Live now: open the register for Multi-sport' }))
    expect(onLive).toHaveBeenCalled()
  })

  it('offers today and the actions before anything is typed', () => {
    renderHeader()
    fireEvent.focus(box())
    const list = screen.getByRole('listbox', { name: 'Search results' })
    expect(within(list).getByRole('group', { name: 'On today' })).toHaveTextContent('Multi-sport')
    expect(within(list).getByRole('group', { name: 'Jump to' })).toHaveTextContent('New session')
  })

  it('finds a young person, highlights the match, and opens them with Enter', () => {
    const { onPick } = renderHeader()
    fireEvent.change(box(), { target: { value: 'amar' } })
    const option = screen.getByRole('option', { name: /Amara Diallo/ })
    expect(option).toHaveAttribute('aria-selected', 'true')
    expect(box()).toHaveAttribute('aria-activedescendant', option.id)
    expect(within(option).getByText('Amar').tagName).toBe('MARK')
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'child', refId: 'c1' }))
    expect(box()).toHaveValue('')
  })

  it('moves through results with the arrow keys and remembers what was opened, for this login only', () => {
    const { onPick, unmount } = renderHeader()
    fireEvent.change(box(), { target: { value: 'a' } })
    const options = screen.getAllByRole('option')
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('option', { name: /Calendar/ }))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'page', tab: 'calendar' }))
    unmount()

    const again = renderHeader()
    fireEvent.focus(box())
    expect(screen.getByRole('group', { name: 'Recent' })).toHaveTextContent('Calendar')
    again.unmount()

    // Someone else signing in on the same computer starts afresh.
    renderHeader({ userId: 'u2' })
    fireEvent.focus(box())
    expect(screen.queryByRole('group', { name: 'Recent' })).toBeNull()
  })

  it('finds a session by its day and says when nothing matches', () => {
    const { onPick } = renderHeader()
    fireEvent.change(box(), { target: { value: 'today' } })
    fireEvent.click(screen.getByRole('option', { name: /Multi-sport/ }))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session', date: today }))
    fireEvent.change(box(), { target: { value: 'zzzz' } })
    expect(screen.getByRole('status')).toHaveTextContent('Nothing matches “zzzz”')
  })

  it('closes the results when the focus moves on', () => {
    renderHeader()
    fireEvent.focus(box())
    expect(box()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.blur(box(), { relatedTarget: screen.getByRole('button', { name: 'Notifications' }) })
    expect(box()).toHaveAttribute('aria-expanded', 'false')
  })

  it('Esc clears the box first, then closes the results', () => {
    renderHeader()
    fireEvent.change(box(), { target: { value: 'kai' } })
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box()).toHaveValue('')
    expect(box()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box()).toHaveAttribute('aria-expanded', 'false')
  })

  it('⌘K, Ctrl+K and / put you in the search box, at once', async () => {
    renderHeader()
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    expect(box()).toHaveFocus()
    act(() => box().blur())
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await waitFor(() => expect(box()).toHaveFocus())
    act(() => box().blur())
    fireEvent.keyDown(window, { key: '/' })
    await waitFor(() => expect(box()).toHaveFocus())
  })

  it('leaves ⌘K to a page search that takes it, and to an open dialog', async () => {
    renderHeader()
    const own = document.createElement('input')
    document.body.appendChild(own)
    const pageSearch = e => { if (e.metaKey && e.key === 'k') own.focus() }
    window.addEventListener('keydown', pageSearch)
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    await act(async () => { await new Promise(r => setTimeout(r, 5)) })
    expect(own).toHaveFocus()
    expect(box()).toHaveAttribute('aria-expanded', 'false')
    window.removeEventListener('keydown', pageSearch)
    own.remove()

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    document.body.appendChild(dialog)
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    await act(async () => { await new Promise(r => setTimeout(r, 5)) })
    expect(box()).not.toHaveFocus()
    dialog.remove()
  })

  it('on a phone, the search button opens a full-screen search', () => {
    const { onPick } = renderHeader({ isMobile: true })
    expect(screen.queryByRole('combobox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    const dialog = screen.getByRole('dialog', { name: 'Search' })
    const input = within(dialog).getByRole('combobox')
    expect(input).toHaveFocus()
    fireEvent.change(input, { target: { value: 'kai' } })
    fireEvent.click(within(dialog).getByRole('option', { name: /Kai Nakamura/ }))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ refId: 'c2' }))
    expect(screen.queryByRole('dialog', { name: 'Search' })).toBeNull()
  })

  it('a narrow header swaps the box for a Search button that opens a floating panel', async () => {
    const real = global.ResizeObserver
    global.ResizeObserver = class { constructor(cb) { this.cb = cb } observe() { this.cb([{ contentRect: { width: 780 } }]) } disconnect() {} }
    try {
      renderHeader()
      expect(screen.queryByRole('combobox')).toBeNull()
      expect(screen.queryByText('“Free youth sessions in Craigmillar”')).toBeNull()
      fireEvent.keyDown(window, { key: 'k', metaKey: true })
      const dialog = await screen.findByRole('dialog', { name: 'Search' })
      expect(within(dialog).getByRole('combobox')).toHaveFocus()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      expect(screen.queryByRole('dialog', { name: 'Search' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Search' }))
      expect(screen.getByRole('dialog', { name: 'Search' })).toBeInTheDocument()
    } finally { global.ResizeObserver = real }
  })

  it('the profile button opens with Enter', () => {
    const { onAvatarClick } = renderHeader()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Your profile, settings and sign out' }), { key: 'Enter' })
    expect(onAvatarClick).toHaveBeenCalled()
  })
})

describe('AppHeader on other pages', () => {
  const page = { tab: 'children', title: 'Young People', icon: 'children' }
  const onPage = (extra = {}, props = {}) => renderHeader({ page, trialDaysLeft: null, planText: null, search: { ...search, ...extra }, ...props })

  it('says where you are, under the organisation’s name', () => {
    onPage()
    const banner = screen.getByRole('banner', { name: 'Livity Youth Edinburgh, Young People' })
    expect(within(banner).getByText('Livity Youth Edinburgh')).toBeInTheDocument()
    expect(within(banner).getByText('Young People')).toBeInTheDocument()
    expect(within(banner).queryByText('“Free youth sessions in Craigmillar”')).toBeNull()
  })

  it('leads with what the page is about', () => {
    onPage({ focus: 'child', nearby: [{ kind: 'page', id: 'page:team', tab: 'team', title: 'Team', sub: 'Page' }], nearbyLabel: 'Also in People' })
    fireEvent.focus(box())
    expect(screen.getAllByRole('group').map(g => g.getAttribute('aria-label'))).toEqual(['Actions', 'Also in People'])
    // A far better match still comes first: "mu" starts a session's name
    // and is only inside a surname.
    fireEvent.change(box(), { target: { value: 'mu' } })
    expect(screen.getAllByRole('option')[0]).toHaveAccessibleName(/Multi-sport/)
  })

  it('asks for its data the first time the box opens, and says it is looking', () => {
    const onOpen = jest.fn()
    onPage({ children: [], sessions: [], loading: true, onOpen })
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.focus(box())
    expect(onOpen).toHaveBeenCalled()
    fireEvent.change(box(), { target: { value: 'amara' } })
    expect(screen.getByRole('status')).toHaveTextContent('Looking for “amara”…')
  })

  it('keeps the best result highlighted as the page’s data arrives, unless you moved', () => {
    const { rerender, onPick } = onPage({ children: [], sessions: [], focus: 'session' })
    fireEvent.focus(box())
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    const props = extra => ({ org, brand, orgName: org.name, page, isMobile: false, still: true, userId: 'u1', userName: 'Mohammed Elkateep', onPick, search: { ...search, focus: 'session', ...extra } })
    rerender(<AppHeader {...props({})} />)
    const first = screen.getAllByRole('option')[0]
    expect(first).toHaveAccessibleName(/Multi-sport/)
    expect(first).toHaveAttribute('aria-selected', 'true')
    // Moved down, then more arrives: it stays where you put it.
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    const second = screen.getAllByRole('option')[1]
    rerender(<AppHeader {...props({ actions: [...search.actions, { key: 'form', label: 'New form', icon: 'forms' }] })} />)
    expect(screen.getByRole('option', { name: second.getAttribute('aria-label') })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows Live now beside the page’s name', () => {
    onPage({}, { live: true })
    expect(screen.getByText('Live now')).toBeInTheDocument()
  })
})

describe('HeaderClock', () => {
  afterEach(() => jest.useRealTimers())
  it('shows London time and moves on at the next minute', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T00:57:30Z'))
    render(<HeaderClock />)
    expect(screen.getByRole('timer')).toHaveAttribute('aria-label', 'London time 00:57, Wed 9 Dec')
    act(() => { jest.advanceTimersByTime(31000) })
    expect(screen.getByRole('timer')).toHaveAttribute('aria-label', 'London time 00:58, Wed 9 Dec')
  })
})
