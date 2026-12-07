import React from 'react'
import { render, fireEvent } from '@testing-library/react'
import Orbit, { ORBIT_MOODS, orbitShown } from './Orbit'
import { ORBIT_ART } from './orbitArt'

// The org Orbit sees. null = no provider (sign-in screens), the default.
let mockOrgCtx = null
jest.mock('../../context/OrgContext', () => ({ useOrg: () => mockOrgCtx }))
afterEach(() => { mockOrgCtx = null })

describe('Orbit', () => {
  it('shows artwork or a placeholder for every mood', () => {
    for (const mood of ORBIT_MOODS) {
      const { container, unmount } = render(<Orbit mood={mood} />)
      const art = ORBIT_ART[mood]
      if (art) expect(container.querySelector(`[data-orbit="${mood}"] img`).getAttribute('src')).toBe(art)
      else expect(container.querySelector(`[data-orbit="${mood}"] svg`)).not.toBeNull()
      unmount()
    }
  })

  it('falls back to the placeholder if the image fails to load', () => {
    const { container } = render(<Orbit mood="happy" />)
    fireEvent.error(container.querySelector('img'))
    expect(container.querySelector('svg')).not.toBeNull()
  })

  it('is hidden from screen readers unless given a label', () => {
    const { container, rerender } = render(<Orbit />)
    expect(container.firstChild.getAttribute('aria-hidden')).toBe('true')
    rerender(<Orbit label="Orbit waving" />)
    expect(container.firstChild.getAttribute('role')).toBe('img')
    expect(container.firstChild.getAttribute('aria-label')).toBe('Orbit waving')
  })

  it('draws the placeholder for a mood with no artwork', () => {
    const { container } = render(<Orbit mood="nope" size={40} />)
    expect(container.querySelector('svg')).not.toBeNull()
    expect(container.firstChild.style.width).toBe('40px')
  })

  it('renders nothing when the organisation has turned Orbit off', () => {
    mockOrgCtx = { org: { id: 'org-1', show_orbit: false } }
    const { container } = render(<Orbit mood="weather" label="Orbit with an umbrella" bob />)
    expect(container.firstChild).toBeNull()
    expect(container.querySelector('[data-orbit]')).toBeNull()
  })

  it('shows Orbit when the setting is on, missing, or there is no organisation', () => {
    for (const ctx of [{ org: { show_orbit: true } }, { org: { id: 'org-1' } }, { org: null }, null]) {
      mockOrgCtx = ctx
      const { container, unmount } = render(<Orbit mood="happy" />)
      expect(container.querySelector('[data-orbit="happy"]')).not.toBeNull()
      unmount()
    }
  })

  it('gives every mood its idle motion, with or without bob', () => {
    const idle = { happy: '.ls-orbit-float', excited: '.ls-orbit-bounce', celebrating: '.ls-orbit-bounce', thinking: '.ls-orbit-sway', weather: '.ls-orbit-sway', sleepy: '.ls-orbit-drift', love: '.ls-orbit-pulse', focused: '.ls-orbit-steady', working: '.ls-orbit-steady' }
    for (const [mood, selector] of Object.entries(idle)) {
      const { container, unmount } = render(<Orbit mood={mood} />)
      expect(container.querySelector(selector)).not.toBeNull()
      expect(container.querySelector('.ls-orbit-bob')).toBeNull()
      unmount()
    }
  })

  it('nests the bob inside the idle motion so both compose', () => {
    const { container } = render(<Orbit mood="happy" bob />)
    expect(container.querySelector('.ls-orbit-idle .ls-orbit-bob')).not.toBeNull()
  })

  it('animates the placeholder extras for moods that have them', () => {
    const cases = { thinking: '.ls-orbit-q', sleepy: '.ls-orbit-zz', celebrating: '.ls-orbit-confetti', weather: '.ls-orbit-drop', love: '.ls-orbit-heart' }
    for (const [mood, selector] of Object.entries(cases)) {
      const { container, unmount } = render(<Orbit mood={mood} />)
      fireEvent.error(container.querySelector('img'))
      expect(container.querySelector(selector)).not.toBeNull()
      unmount()
    }
  })

  it('ships reduced-motion rules covering the idle animations', () => {
    const { container } = render(<Orbit mood="excited" />)
    const css = container.querySelector('style').textContent
    expect(css).toContain('lsOrbitBounce')
    expect(css).toContain('prefers-reduced-motion')
    expect(css).toContain('.ls-orbit-idle')
  })

  it('only an explicit false hides him', () => {
    expect(orbitShown({ show_orbit: false })).toBe(false)
    expect(orbitShown({ show_orbit: true })).toBe(true)
    expect(orbitShown({ show_orbit: null })).toBe(true)
    expect(orbitShown({})).toBe(true)
    expect(orbitShown(undefined)).toBe(true)
  })
})
