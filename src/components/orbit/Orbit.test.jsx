import React from 'react'
import { render, fireEvent, act } from '@testing-library/react'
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


  describe('living animation', () => {
    const setReduced = (reduced) => {
      window.matchMedia = (query) => ({
        matches: reduced && query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      })
    }
    beforeEach(() => { jest.useFakeTimers(); setReduced(false) })
    afterEach(() => { jest.useRealTimers(); delete window.matchMedia })

    it('melts between moods instead of hard-swapping, then settles on one layer', () => {
      const { container, rerender } = render(<Orbit mood="happy" />)
      rerender(<Orbit mood="excited" />)
      const imgs = container.querySelectorAll('[data-orbit] img')
      expect(imgs).toHaveLength(2)
      expect(container.querySelector('.ls-orbit-layer-in img').getAttribute('src')).toBe(ORBIT_ART.excited)
      expect(container.querySelector('.ls-orbit-layer-out img').getAttribute('src')).toBe(ORBIT_ART.happy)
      act(() => { jest.advanceTimersByTime(400) })
      expect(container.querySelectorAll('[data-orbit] img')).toHaveLength(1)
      expect(container.querySelector('img').getAttribute('src')).toBe(ORBIT_ART.excited)
    })

    it('latest mood wins on rapid changes, with no stuck half-fade', () => {
      const { container, rerender } = render(<Orbit mood="happy" />)
      rerender(<Orbit mood="excited" />)
      act(() => { jest.advanceTimersByTime(100) })
      rerender(<Orbit mood="love" />)
      act(() => { jest.advanceTimersByTime(400) })
      expect(container.querySelectorAll('[data-orbit] img')).toHaveLength(1)
      expect(container.querySelector('img').getAttribute('src')).toBe(ORBIT_ART.love)
    })

    it('tap triggers a delighted flash with sparkles, then returns to the mood', () => {
      const { container } = render(<Orbit mood="happy" size={72} />)
      fireEvent.click(container.querySelector('[data-orbit]'))
      expect(container.querySelector('.ls-orbit-react-spin')).not.toBeNull()
      expect(container.querySelector('.ls-orbit-spark')).not.toBeNull()
      act(() => { jest.advanceTimersByTime(400) })
      expect(container.querySelector('img').getAttribute('src')).toBe(ORBIT_ART['celebrating-face'])
      act(() => { jest.advanceTimersByTime(1100) })
      act(() => { jest.advanceTimersByTime(400) })
      expect(container.querySelectorAll('[data-orbit] img')).toHaveLength(1)
      expect(container.querySelector('img').getAttribute('src')).toBe(ORBIT_ART.happy)
      expect(container.querySelector('.ls-orbit-spark')).toBeNull()
    })

    it('frantic tapping does not stack reactions (cooldown)', () => {
      const { container } = render(<Orbit mood="happy" size={72} />)
      const root = container.querySelector('[data-orbit]')
      fireEvent.click(root)
      const first = container.querySelector('.ls-orbit-react')
      fireEvent.click(root)
      fireEvent.click(root)
      expect(container.querySelector('.ls-orbit-react')).toBe(first)
    })

    it('small sizes get the squash-hop instead of the spin', () => {
      const { container } = render(<Orbit mood="happy" size={32} />)
      fireEvent.click(container.querySelector('[data-orbit]'))
      expect(container.querySelector('.ls-orbit-react-squash')).not.toBeNull()
      expect(container.querySelector('.ls-orbit-react-spin')).toBeNull()
    })

    it('interactive={false} opts out of the tap reaction', () => {
      const { container } = render(<Orbit mood="happy" interactive={false} />)
      fireEvent.click(container.querySelector('[data-orbit]'))
      expect(container.querySelector('.ls-orbit-spark')).toBeNull()
      expect(container.querySelector('img').getAttribute('src')).toBe(ORBIT_ART.happy)
    })

    it('micro-behaviours arrive on their own timer', () => {
      const { container } = render(<Orbit mood="happy" />)
      // Step in small increments: a behaviour lasts ~1s, so one big jump
      // could land in the quiet gap between two of them.
      let seen = null
      for (let i = 0; i < 80 && !seen; i++) {
        act(() => { jest.advanceTimersByTime(250) })
        seen = container.querySelector('.ls-orbit-life-hop, .ls-orbit-life-glance-l, .ls-orbit-life-glance-r')
      }
      expect(seen).not.toBeNull()
    })

    it('reduced motion: no tap reaction, no micro-behaviours, instant mood swap', () => {
      setReduced(true)
      const { container, rerender } = render(<Orbit mood="happy" />)
      fireEvent.click(container.querySelector('[data-orbit]'))
      expect(container.querySelector('.ls-orbit-spark')).toBeNull()
      act(() => { jest.advanceTimersByTime(60000) })
      expect(container.querySelector('.ls-orbit-life-hop, .ls-orbit-life-glance-l, .ls-orbit-life-glance-r, .ls-orbit-life-droop, .ls-orbit-life-tilt')).toBeNull()
      rerender(<Orbit mood="excited" />)
      expect(container.querySelectorAll('[data-orbit] img')).toHaveLength(1)
      expect(container.querySelector('img').getAttribute('src')).toBe(ORBIT_ART.excited)
    })
  })

  describe('accessory', () => {
    it('renders a node accessory inside the transformed layers, above the art', () => {
      const { container } = render(<Orbit mood="happy" accessory={<span data-testid="acc" />} />)
      const acc = container.querySelector('[data-testid="acc"]')
      expect(acc).not.toBeNull()
      expect(container.querySelector('.ls-orbit-react')).toContainElement(acc)
      expect(container.querySelector('.ls-orbit-idle')).toContainElement(acc)
    })

    it('calls a render-prop accessory with the display mood and placeholder flag', () => {
      const seen = []
      const { container, rerender } = render(
        <Orbit mood="happy" accessory={(m, ph) => { seen.push([m, ph]); return <span data-testid="acc" data-mood={m} data-ph={String(ph)} /> }} />)
      expect(container.querySelector('[data-testid="acc"]')).toHaveAttribute('data-mood', 'happy')
      expect(container.querySelector('[data-testid="acc"]')).toHaveAttribute('data-ph', 'false')
      rerender(
        <Orbit mood="excited" accessory={(m, ph) => { seen.push([m, ph]); return <span data-testid="acc" data-mood={m} data-ph={String(ph)} /> }} />)
      expect(container.querySelector('[data-testid="acc"]')).toHaveAttribute('data-mood', 'excited')
      // Artwork failure flips the flag so dressing can seat on the placeholder head.
      fireEvent.error(container.querySelector('.ls-orbit-layer-in img'))
      expect(container.querySelector('[data-testid="acc"]')).toHaveAttribute('data-ph', 'true')
      expect(seen.length).toBeGreaterThan(0)
    })

    it('renders no accessory by default', () => {
      const { container } = render(<Orbit mood="happy" />)
      expect(container.querySelector('[data-testid="acc"]')).toBeNull()
    })
  })

  it('only an explicit false hides him', () => {
    expect(orbitShown({ show_orbit: false })).toBe(false)
    expect(orbitShown({ show_orbit: true })).toBe(true)
    expect(orbitShown({ show_orbit: null })).toBe(true)
    expect(orbitShown({})).toBe(true)
    expect(orbitShown(undefined)).toBe(true)
  })
})
