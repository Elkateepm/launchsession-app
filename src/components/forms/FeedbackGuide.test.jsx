import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { FeedbackGuide, FeedbackForms } from './FeedbackGuide'

beforeEach(() => window.localStorage.clear())

test('the guide explains the four steps and closes, staying closed', () => {
  const { unmount } = render(<FeedbackGuide />)
  const guide = screen.getByRole('region', { name: /feedback works/ })
  expect(within(guide).queryByText('Getting useful feedback')).not.toBeInTheDocument()
  fireEvent.click(within(guide).getByRole('button', { name: 'Show' }))
  expect(within(guide).getByText(/Quick review/)).toBeInTheDocument()
  expect(within(guide).getByText('Getting useful feedback')).toBeInTheDocument()
  fireEvent.click(within(guide).getByRole('button', { name: 'Hide' }))
  expect(within(guide).queryByText('Getting useful feedback')).not.toBeInTheDocument()
  unmount()
  render(<FeedbackGuide />)
  expect(screen.getByRole('button', { name: 'Show' })).toBeInTheDocument()
})

test('each group shows the form in use, or says it is made on first use', () => {
  const parents = { id: 'p', name: 'How was it for your child?', purpose: 'Parent feedback', status: 'active', fields: [{ label: 'Did your child enjoy it?' }] }
  const onEdit = jest.fn()
  render(<FeedbackForms forms={[parents]} isAdmin replyCount={() => 6} onEdit={onEdit} onPreview={jest.fn()} />)
  expect(screen.getByText(/How was it for your child\? · 1 question · 6 replies/)).toBeInTheDocument()
  expect(screen.getByText(/Not used yet\. Made the first time you ask volunteers/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Change the Parents and carers questions' }))
  expect(onEdit).toHaveBeenCalledWith(parents)
  fireEvent.click(screen.getAllByRole('button', { name: 'See questions' })[2])
  expect(screen.getByText('Did your child enjoy it?')).toBeInTheDocument()
})
