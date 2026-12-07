import React from 'react'
import { render, fireEvent } from '@testing-library/react'
import Orbit, { ORBIT_MOODS } from './Orbit'
import { ORBIT_ART } from './orbitArt'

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
})
