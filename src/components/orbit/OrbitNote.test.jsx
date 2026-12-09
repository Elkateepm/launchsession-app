import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import OrbitNote from './OrbitNote'

jest.mock('../../context/OrgContext', () => ({ useOrg: () => null }))

describe('OrbitNote', () => {
  it('shows Orbit with its line and slides in as a pair', () => {
    const { container } = render(<OrbitNote mood="celebrating" title="Great work!" text="Everyone is accounted for." />)
    expect(screen.getByText('Great work!')).toBeInTheDocument()
    expect(screen.getByText('Everyone is accounted for.')).toBeInTheDocument()
    expect(container.querySelector('[data-orbit="celebrating"]')).not.toBeNull()
    expect(container.querySelector('.ls-orbit-note')).not.toBeNull()
    expect(container.querySelector('.ls-orbit-note-text')).not.toBeNull()
    expect(container.querySelector('.ls-orbit-note-tada')).not.toBeNull()
  })

  it('runs its action when the button is tapped', () => {
    const onAction = jest.fn()
    render(<OrbitNote title="Next session" action="Open" onAction={onAction} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(onAction).toHaveBeenCalledTimes(1)
  })
})
