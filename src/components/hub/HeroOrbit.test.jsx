import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import HeroOrbit, { HeroOrbitSatellite, heroOrbitLines } from './HeroOrbit'

let mockOrg = { id: 'o1' }
jest.mock('../../context/OrgContext', () => ({ useOrg: () => ({ org: mockOrg }) }))

beforeEach(() => { mockOrg = { id: 'o1' }; jest.useFakeTimers() })
afterEach(() => jest.useRealTimers())

test('tapping Orbit says hello by name, and the next tap says something else', () => {
  render(<HeroOrbit firstName="Mohammed" />)
  fireEvent.click(screen.getByRole('button', { name: 'Say hello to Orbit' }))
  expect(screen.getByRole('status')).toHaveTextContent('Hi Mohammed!')
  fireEvent.click(screen.getByRole('button', { name: 'Say hello to Orbit' }))
  expect(screen.getByRole('status')).toHaveTextContent('You’ve got this!')
  act(() => { jest.advanceTimersByTime(2700) })
  expect(screen.queryByRole('status')).toBeNull()
})

test('in December he talks Christmas', () => {
  expect(heroOrbitLines('Sam', true)[0]).toMatch(/Ho ho ho/)
  render(<HeroOrbit firstName="Sam" christmas icon="christmas" />)
  fireEvent.click(screen.getByRole('button', { name: 'Say hello to Orbit' }))
  expect(screen.getByRole('status')).toHaveTextContent('Ho ho ho!')
  expect(document.querySelector('[data-orbit-icon="christmas"]')).toBeTruthy()
})

test('he waves and hops on his own after arriving', () => {
  const { container } = render(<HeroOrbit />)
  act(() => { jest.advanceTimersByTime(1700) })
  expect(container.querySelector('.ls-hero-orbit-wave')).toBeTruthy()
})

test('an organisation that turned Orbit off sees neither Orbit', () => {
  mockOrg = { id: 'o1', show_orbit: false }
  const { container } = render(<><HeroOrbit /><HeroOrbitSatellite ring={{ width: 300, height: 300 }} /></>)
  expect(container.innerHTML).toBe('')
})

test('the rocket Orbit flies the ring', () => {
  render(<HeroOrbitSatellite ring={{ width: 300, height: 300, right: -60, top: -170 }} />)
  const sat = screen.getByTestId('hero-orbit-satellite')
  expect(sat).toHaveClass('ls-hero-orbit-lap')
  expect(sat.style.width).toBe('300px')
  expect(sat.querySelector('[data-orbit-icon="launching"]')).toBeTruthy()
})
