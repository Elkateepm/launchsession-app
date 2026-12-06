import React from 'react'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { MobileShortcutsBar, BackToTopPill, Reveal } from './MobileHomeNav'

// IntersectionObserver stand-in: records instances so a test can decide
// when elements "reach the screen".
class MockIO {
  constructor(cb) { this.cb = cb; this.observed = []; MockIO.instances.push(this) }
  observe(el) { this.observed.push(el) }
  unobserve() {}
  disconnect() {}
  fire() { this.cb(this.observed.map(el => ({ isIntersecting: true, target: el }))) }
}
MockIO.instances = []

function mockMotion(reduced) {
  window.matchMedia = (query) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  })
}

beforeEach(() => {
  MockIO.instances = []
  global.IntersectionObserver = MockIO
  mockMotion(false)
})

afterEach(() => {
  delete global.IntersectionObserver
})

const sections = [
  { id: 'home-attention', label: 'Attention', badge: 2 },
  { id: 'home-review', label: 'Review', badge: 5 },
  { id: 'home-coming', label: 'Coming up', badge: 0 },
  { id: 'home-explore', label: 'Explore' },
]

test('shortcuts bar shows a badge only where there is something waiting, and taps jump', () => {
  const onJump = jest.fn()
  render(<MobileShortcutsBar sections={sections} activeId="home-review" pinned={false} onJump={onJump} />)
  const bar = screen.getByRole('navigation', { name: 'Jump to a section' })
  expect(within(bar).getByRole('button', { name: /Attention/ })).toHaveTextContent('2')
  expect(within(bar).getByRole('button', { name: /Review/ })).toHaveTextContent('5')
  expect(within(bar).getByRole('button', { name: /Coming up/ })).not.toHaveTextContent('0')
  expect(within(bar).getByRole('button', { name: /Review/ })).toHaveAttribute('aria-current', 'true')
  expect(within(bar).getByRole('button', { name: /Attention/ })).not.toHaveAttribute('aria-current')
  fireEvent.click(within(bar).getByRole('button', { name: /Explore/ }))
  expect(onJump).toHaveBeenCalledWith('home-explore')
})

test('the bar only takes its pinned styling once it has stuck', () => {
  const { rerender } = render(<MobileShortcutsBar sections={sections} activeId={null} pinned={false} onJump={() => {}} />)
  const bar = screen.getByRole('navigation', { name: 'Jump to a section' })
  expect(bar.style.boxShadow).toBe('none')
  rerender(<MobileShortcutsBar sections={sections} activeId={null} pinned onJump={() => {}} />)
  expect(bar.style.boxShadow).not.toBe('none')
  expect(bar.style.position).toBe('sticky')
})

test('reveal waits for the section to reach the screen, then shows it once', () => {
  render(<Reveal><p>Section body</p></Reveal>)
  const wrapper = screen.getByText('Section body').parentElement
  expect(wrapper.style.opacity).toBe('0')
  act(() => { MockIO.instances.forEach(io => io.fire()) })
  expect(wrapper.style.opacity).toBe('1')
  expect(wrapper.style.transform).toBe('none')
})

test('reveal is a pass-through when disabled, so desktop markup is unchanged', () => {
  render(<Reveal enabled={false}><p>Desktop body</p></Reveal>)
  const el = screen.getByText('Desktop body')
  expect(el.parentElement.style.opacity).toBe('')
})

test('reduced motion shows revealed content immediately, with no transition', () => {
  mockMotion(true)
  render(<Reveal><p>Calm body</p></Reveal>)
  const wrapper = screen.getByText('Calm body').parentElement
  expect(wrapper.style.opacity).toBe('1')
  expect(wrapper.style.transition).toBe('none')
})

test('without IntersectionObserver, content is visible rather than waiting forever', () => {
  delete global.IntersectionObserver
  render(<Reveal><p>Fallback body</p></Reveal>)
  expect(screen.getByText('Fallback body').parentElement.style.opacity).toBe('1')
})

test('back-to-top pill stays out of the way until it is needed', () => {
  const onClick = jest.fn()
  const { rerender } = render(<BackToTopPill visible={false} onClick={onClick} />)
  // Portalled to body and aria-hidden while hidden, so query the DOM
  // directly rather than by role.
  const pill = document.querySelector('button[aria-label="Back to top"]')
  expect(pill).not.toBeNull()
  expect(pill.style.opacity).toBe('0')
  expect(pill.style.pointerEvents).toBe('none')
  expect(pill).toHaveAttribute('tabIndex', '-1')
  rerender(<BackToTopPill visible onClick={onClick} />)
  expect(pill.style.opacity).toBe('1')
  expect(pill.style.pointerEvents).toBe('auto')
  fireEvent.click(pill)
  expect(onClick).toHaveBeenCalled()
})
