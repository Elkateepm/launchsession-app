import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import FormsTutorial, { tutorialSteps, tutorialSeen } from './FormsTutorial'

jest.mock('../shared/OverlayPortal', () => ({ children }) => children)
const terms = { session: 'session', sessions: 'sessions', people: 'young people' }

beforeEach(() => window.localStorage.clear())

test('admins get every step; others are not taught to make or tidy forms', () => {
  expect(tutorialSteps({ isAdmin: true, terms }).map(s => s.key)).toEqual(['tabs', 'make', 'share', 'replies', 'tidy', 'feedback'])
  const staff = tutorialSteps({ isAdmin: false, terms })
  expect(staff.map(s => s.key)).toEqual(['tabs', 'share', 'replies', 'feedback'])
  expect(staff.flatMap(s => s.points).join(' ')).not.toMatch(/Ready-made|Who can read replies|What people are asked/)
})

test('steps through with Next and Back, and Show me goes to that tab', () => {
  const onGo = jest.fn(); const onClose = jest.fn()
  render(<FormsTutorial isAdmin onGo={onGo} onClose={onClose} />)
  expect(tutorialSeen()).toBe(true)
  expect(screen.getByRole('heading', { name: 'Four parts, one row of tabs' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('How Forms works · 2 of 6')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  fireEvent.click(screen.getByRole('tab', { name: /Step 4: Read the replies/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Show me Replies' }))
  expect(onGo).toHaveBeenCalledWith('replies')
  expect(onClose).toHaveBeenCalled()
})

test('the last step ends with Done', () => {
  const onClose = jest.fn()
  render(<FormsTutorial isAdmin={false} onGo={jest.fn()} onClose={onClose} />)
  fireEvent.click(screen.getByRole('tab', { name: /Step 4/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(onClose).toHaveBeenCalled()
})
