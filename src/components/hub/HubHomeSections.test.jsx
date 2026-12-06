import React from 'react'
import { render, screen, waitFor, act } from '@testing-library/react'
import { CountUp, GlanceStats } from './HubHomeSections'

class MockIO {
  constructor(cb) { this.cb = cb; this.observed = []; MockIO.instances.push(this) }
  observe(el) { this.observed.push(el) }
  unobserve() {}
  disconnect() {}
  fire() { this.cb(this.observed.map(el => ({ isIntersecting: true, target: el }))) }
}
MockIO.instances = []

beforeEach(() => {
  MockIO.instances = []
  global.IntersectionObserver = MockIO
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
})

afterEach(() => {
  delete global.IntersectionObserver
})

const stats = [{ key: 'people', value: 44, label: 'Young People reached', bg: '#eee', colour: '#111', onClick: () => {} }]

test('on mobile the impact numbers wait until their tile is seen, then count up', async () => {
  render(<GlanceStats stats={stats} isMobile />)
  expect(screen.getByText('Young People reached').previousElementSibling).toHaveTextContent('0')
  act(() => { MockIO.instances.forEach(io => io.fire()) })
  await waitFor(() => expect(screen.getByText('Young People reached').previousElementSibling).toHaveTextContent('44'))
})

test('on desktop the impact numbers count on mount, as before', async () => {
  render(<GlanceStats stats={stats} isMobile={false} />)
  await waitFor(() => expect(screen.getByText('Young People reached').previousElementSibling).toHaveTextContent('44'))
})

test('CountUp renders the plain value when animation is off', () => {
  render(<CountUp value={12} animate={false} />)
  expect(screen.getByText('12')).toBeInTheDocument()
})

test('CountUp counts to the value once seen', async () => {
  render(<CountUp value={30} animate />)
  act(() => { MockIO.instances.forEach(io => io.fire()) })
  await waitFor(() => expect(screen.getByText('30')).toBeInTheDocument())
})
