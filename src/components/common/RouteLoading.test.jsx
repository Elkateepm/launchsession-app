import React from 'react'
import { render } from '@testing-library/react'
import RouteLoading from './RouteLoading'
import { useOrg } from '../../context/OrgContext'

jest.mock('../../context/OrgContext', () => ({ useOrg: jest.fn() }))

const orbitImg = container => container.querySelector('img[src="/orbit/focused.webp"]')

test('public pages (no organisation app around them) get a plain spinner, no Orbit', () => {
  useOrg.mockReturnValue(undefined)
  const { container, getByRole } = render(<RouteLoading />)
  expect(getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  expect(orbitImg(container)).toBeNull()
})

test('inside the app, Orbit shows unless the organisation switched him off', () => {
  useOrg.mockReturnValue({ org: { id: 'o1' } })
  const { container } = render(<RouteLoading />)
  expect(orbitImg(container)).not.toBeNull()
  expect(container.querySelectorAll('.ls-route-dot')).toHaveLength(3)

  useOrg.mockReturnValue({ org: { id: 'o1', show_orbit: true } })
  expect(orbitImg(render(<RouteLoading />).container)).not.toBeNull()

  useOrg.mockReturnValue({ org: { id: 'o1', show_orbit: false } })
  expect(orbitImg(render(<RouteLoading />).container)).toBeNull()
})

test('while the organisation is still loading, a plain spinner', () => {
  useOrg.mockReturnValue({ org: null, loading: true })
  expect(orbitImg(render(<RouteLoading />).container)).toBeNull()
})
