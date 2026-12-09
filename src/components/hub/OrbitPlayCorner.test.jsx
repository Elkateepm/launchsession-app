import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import OrbitPlayCorner, { accessoryPlacement } from './OrbitPlayCorner'
import { COMPLIMENTS, JOKES, WOULD_YOU_RATHER, splitFor } from './orbitPlayContent'

// Orbit itself is covered by its own tests; here it is a stub that reports
// the mood it was asked for, so the corner's reactions can be asserted.
jest.mock('../orbit/Orbit', () => ({
  __esModule: true,
  // Mirrors the real Orbit's accessory contract: a render prop receives
  // (displayMood, isPlaceholder) and its output sits inside Orbit.
  default: ({ mood, accessory }) => (
    <span data-testid="orbit" data-mood={mood}>
      {typeof accessory === 'function' ? accessory(mood, false) : accessory}
    </span>
  ),
  orbitShown: () => true,
}))
// framer-motion's exit animations never settle in jsdom, which would leave
// the incoming panel unmounted. The tests assert behaviour, not motion, so
// motion components render as plain elements here.
jest.mock('framer-motion', () => {
  const React = require('react')
  const passthrough = ({ children, initial, animate, exit, transition, ...rest }) => React.createElement('div', rest, children)
  return {
    motion: new Proxy({}, { get: () => passthrough }),
    AnimatePresence: ({ children }) => React.createElement(React.Fragment, null, children),
  }
})
jest.mock('../../context/OrgContext', () => ({
  useOrg: () => ({ org: { show_orbit: true } }),
  useTerms: () => ({ session: 'youth session', sessions: 'youth sessions' }),
}))

const today = '2026-12-08'

function renderCorner(props = {}) {
  return render(<OrbitPlayCorner today={today} sessionsToday={1} birthdaysThisWeek={2} {...props} />)
}

beforeEach(() => {
  window.sessionStorage.clear()
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } })
})

test('the vibe strip reads the day: sessions, birthdays and the Christmas countdown', () => {
  renderCorner()
  expect(screen.getByText('1 youth session today')).toBeInTheDocument()
  expect(screen.getByText('2 birthdays this week')).toBeInTheDocument()
  expect(screen.getByText('17 days to Christmas')).toBeInTheDocument()
  expect(screen.getByText(/Festively chaotic \(in a good way\)/)).toBeInTheDocument()
})

test('a quiet day with no birthdays keeps the strip honest', () => {
  renderCorner({ sessionsToday: 0, birthdaysThisWeek: 0 })
  expect(screen.getByText('0 youth sessions today')).toBeInTheDocument()
  expect(screen.queryByText(/birthdays this week/)).not.toBeInTheDocument()
  expect(screen.getByText(/Calm before the festive storm/)).toBeInTheDocument()
})

test('the joke machine hides the punchline until tapped, then Orbit reacts', () => {
  renderCorner()
  const joke = JOKES.winter[0]
  expect(screen.getByText(joke.setup)).toBeInTheDocument()
  expect(screen.queryByText(joke.punchline)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /tap for the punchline/i }))
  expect(screen.getByText(joke.punchline)).toBeInTheDocument()
  expect(screen.getByText('Serious groan')).toBeInTheDocument()
  expect(screen.getByTestId('orbit')).toHaveAttribute('data-mood', 'excited')
  fireEvent.click(screen.getByRole('button', { name: /another one/i }))
  expect(screen.queryByText(joke.punchline)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /tap for the punchline/i })).toBeInTheDocument()
})

test('would you rather votes, shows the split and keeps score', () => {
  renderCorner()
  fireEvent.click(screen.getByRole('tab', { name: /would you rather/i }))
  const q = WOULD_YOU_RATHER.winter[0]
  const split = splitFor(q)
  const winnerSide = split.a >= split.b ? 'a' : 'b'
  fireEvent.click(screen.getByRole('button', { name: new RegExp(q[winnerSide]) }))
  expect(screen.getByText(/wins \d+% to \d+%/)).toBeInTheDocument()
  expect(screen.getByText(`${split.a}%`)).toBeInTheDocument()
  expect(screen.getByText(`${split.b}%`)).toBeInTheDocument()
  expect(screen.getByText('You agree with the club 1 of 1')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /next one/i }))
  expect(screen.queryByText(/wins \d+% to \d+%/)).not.toBeInTheDocument()
})

test('the challenge timer runs, pauses, and We did it! is remembered', () => {
  jest.useFakeTimers()
  try {
    renderCorner()
    fireEvent.click(screen.getByRole('tab', { name: /60-second challenge/i }))
    expect(screen.getByText('Challenges smashed today: 0')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /start the minute/i }))
    expect(screen.getByTestId('orbit')).toHaveAttribute('data-mood', 'thinking')
    act(() => { jest.advanceTimersByTime(5000) })
    expect(screen.getByRole('button', { name: /pause/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /pause/i }))
    fireEvent.click(screen.getByRole('button', { name: /we did it/i }))
    expect(screen.getByText('Challenges smashed today: 1')).toBeInTheDocument()
    expect(JSON.parse(window.sessionStorage.getItem('ls-orbit-play-smashed'))).toEqual({ date: today, count: 1 })
  } finally {
    jest.useRealTimers()
  }
})

test('a finished minute announces itself and celebrates', () => {
  jest.useFakeTimers()
  try {
    renderCorner()
    fireEvent.click(screen.getByRole('tab', { name: /60-second challenge/i }))
    fireEvent.click(screen.getByRole('button', { name: /start the minute/i }))
    act(() => { jest.advanceTimersByTime(61000) })
    expect(screen.getByRole('status')).toHaveTextContent('Time is up.')
    expect(screen.getByTestId('orbit')).toHaveAttribute('data-mood', 'celebrating')
    expect(screen.getByRole('button', { name: /go again/i })).toBeInTheDocument()
  } finally {
    jest.useRealTimers()
  }
})

test('the compliment cannon fires and copies for the team chat', async () => {
  renderCorner()
  fireEvent.click(screen.getByRole('tab', { name: /compliment cannon/i }))
  fireEvent.click(screen.getByRole('button', { name: /fire the cannon/i }))
  const fired = COMPLIMENTS.winter.find(c => screen.queryByText(c))
  expect(fired).toBeTruthy()
  expect(screen.getByTestId('orbit')).toHaveAttribute('data-mood', 'love')
  fireEvent.click(screen.getByRole('button', { name: /copy for the team chat/i }))
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(fired)
  expect(await screen.findByRole('button', { name: /copied/i })).toBeInTheDocument()
})

test('calm mode is a real toggle and the games still work in it', () => {
  renderCorner()
  const toggle = screen.getByRole('button', { name: /calm mode/i })
  expect(toggle).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(toggle)
  expect(screen.getByRole('button', { name: /calm mode on/i })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: /tap for the punchline/i }))
  expect(screen.getByText(JOKES.winter[0].punchline)).toBeInTheDocument()
})

test('tabs switch panels and report their selection', () => {
  renderCorner()
  expect(screen.getByRole('tab', { name: /joke machine/i })).toHaveAttribute('aria-selected', 'true')
  fireEvent.click(screen.getByRole('tab', { name: /compliment cannon/i }))
  expect(screen.getByRole('tab', { name: /compliment cannon/i })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText(/cannon is loaded/i)).toBeInTheDocument()
})

describe('seasonal accessory', () => {
  test('winter dresses Orbit in the Santa hat, inside Orbit itself', () => {
    renderCorner()
    const acc = screen.getByTestId('orbit-accessory')
    expect(acc).toHaveAttribute('data-season', 'winter')
    expect(screen.getByTestId('orbit')).toContainElement(acc)
  })

  test('the season swaps the dressing', () => {
    const { unmount } = renderCorner({ today: '2026-04-15' })
    expect(screen.getByTestId('orbit-accessory')).toHaveAttribute('data-season', 'spring')
    unmount()
    renderCorner({ today: '2026-07-15' })
    expect(screen.getByTestId('orbit-accessory')).toHaveAttribute('data-season', 'summer')
  })

  test('calm mode keeps the dressing, just still', () => {
    renderCorner()
    fireEvent.click(screen.getByRole('button', { name: /calm mode/i }))
    expect(screen.getByTestId('orbit-accessory')).toHaveAttribute('data-season', 'winter')
    expect(screen.getByText(JOKES.winter[0].setup)).toBeInTheDocument()
  })

  test('placement is measured per mood, because the artwork heads differ', () => {
    // Close-up moods share the big head; the full-body celebrating art
    // needs a smaller, lower hat; the SVG placeholder head sits elsewhere.
    expect(accessoryPlacement('happy')).toEqual(accessoryPlacement('excited'))
    expect(accessoryPlacement('celebrating').w).toBeLessThan(accessoryPlacement('happy').w)
    expect(accessoryPlacement('celebrating-face').w).toBeLessThan(accessoryPlacement('happy').w)
    expect(accessoryPlacement('thinking').cx).not.toBe(accessoryPlacement('happy').cx)
    expect(accessoryPlacement('happy', true)).not.toEqual(accessoryPlacement('happy'))
  })

  test('the hat follows the mood: celebrating seats it smaller than happy', () => {
    jest.useFakeTimers()
    try {
      renderCorner()
      const seat = () => screen.getByTestId('orbit-accessory').querySelector('g').style.transform
      const happySeat = seat()
      fireEvent.click(screen.getByRole('tab', { name: /60-second challenge/i }))
      fireEvent.click(screen.getByRole('button', { name: /start the minute/i }))
      act(() => { jest.advanceTimersByTime(61000) })
      expect(screen.getByTestId('orbit')).toHaveAttribute('data-mood', 'celebrating')
      expect(seat()).not.toBe(happySeat)
      expect(seat()).toContain('scale(0.46)')
    } finally {
      jest.useRealTimers()
    }
  })
})
