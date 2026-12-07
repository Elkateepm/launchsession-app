import React from 'react'
import { render, fireEvent } from '@testing-library/react'
import OrbitIcon from './OrbitIcon'
import { ORBIT_ICONS, orbitIconSrc } from './orbitIcons'

// The org OrbitIcon sees. null = no provider (sign-in screens), the default.
let mockOrgCtx = null
jest.mock('../../context/OrgContext', () => ({ useOrg: () => mockOrgCtx }))
afterEach(() => { mockOrgCtx = null })

describe('orbitIcons registry', () => {
  it('lists the 24 pack icons and resolves their paths', () => {
    expect(ORBIT_ICONS).toHaveLength(24)
    for (const name of ORBIT_ICONS) expect(orbitIconSrc(name)).toBe(`/orbit/icons/${name}.svg`)
  })

  it('returns null for an unknown icon', () => {
    expect(orbitIconSrc('nope')).toBeNull()
    expect(orbitIconSrc(undefined)).toBeNull()
  })
})

describe('OrbitIcon', () => {
  it('renders the icon artwork at the asked size, decorative by default', () => {
    const { container } = render(<OrbitIcon name="calendar" size={32} />)
    const img = container.querySelector('[data-orbit-icon="calendar"]')
    expect(img.getAttribute('src')).toBe('/orbit/icons/calendar.svg')
    expect(img.getAttribute('alt')).toBe('')
    expect(img.getAttribute('aria-hidden')).toBe('true')
    expect(img.style.width).toBe('32px')
  })

  it('carries a label when one is given', () => {
    const { container } = render(<OrbitIcon name="trophy" label="Orbit holding a trophy" />)
    const img = container.querySelector('img')
    expect(img.getAttribute('alt')).toBe('Orbit holding a trophy')
    expect(img.getAttribute('role')).toBe('img')
    expect(img.getAttribute('aria-hidden')).toBeNull()
  })

  it('floats only when asked, with reduced-motion respected', () => {
    const { container, rerender } = render(<OrbitIcon name="waving" />)
    expect(container.querySelector('img').className).not.toContain('ls-orbit-icon-float')
    rerender(<OrbitIcon name="waving" float />)
    expect(container.querySelector('img').className).toContain('ls-orbit-icon-float')
    expect(container.querySelector('style').textContent).toContain('prefers-reduced-motion')
  })

  it('renders the fallback when Orbit is turned off', () => {
    mockOrgCtx = { org: { id: 'org-1', show_orbit: false } }
    const { container } = render(<OrbitIcon name="calendar" fallback={<span>📅</span>} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('📅')
  })

  it('renders nothing when Orbit is off and there is no fallback', () => {
    mockOrgCtx = { org: { id: 'org-1', show_orbit: false } }
    const { container } = render(<OrbitIcon name="calendar" />)
    expect(container.firstChild).toBeNull()
  })

  it('falls back for an unknown icon and when the image fails', () => {
    const { container, rerender } = render(<OrbitIcon name="nope" fallback={<span>?</span>} />)
    expect(container.textContent).toBe('?')
    rerender(<OrbitIcon name="searching" fallback={<span>🔍</span>} />)
    fireEvent.error(container.querySelector('img'))
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('🔍')
  })

  it('shows the icon when the setting is on, missing, or there is no organisation', () => {
    for (const ctx of [{ org: { show_orbit: true } }, { org: { id: 'org-1' } }, { org: null }, null]) {
      mockOrgCtx = ctx
      const { container, unmount } = render(<OrbitIcon name="idea" />)
      expect(container.querySelector('[data-orbit-icon="idea"]')).not.toBeNull()
      unmount()
    }
  })
})
