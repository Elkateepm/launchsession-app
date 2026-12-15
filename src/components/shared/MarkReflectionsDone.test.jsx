import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import MarkReflectionsDone from './MarkReflectionsDone'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn() } }))

test('asks first, says reports are unchanged, then marks them all', async () => {
  supabase.rpc.mockResolvedValue({ data: 110, error: null })
  const onDone = jest.fn()
  render(<MarkReflectionsDone orgId="o1" count={110} onDone={onDone} />)
  fireEvent.click(screen.getByRole('button', { name: 'Mark all 110 as done' }))
  expect(supabase.rpc).not.toHaveBeenCalled()
  expect(screen.getByRole('group', { name: 'Mark all reflections as done' })).toHaveTextContent("Reports don't change")
  fireEvent.click(screen.getByRole('button', { name: 'Mark 110 as done' }))
  await waitFor(() => expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ count: 110 })))
  expect(supabase.rpc).toHaveBeenCalledWith('mark_reflections_done', { p_org: 'o1' })
  expect(screen.getByRole('status')).toHaveTextContent('Marked 110 reflections as done. Reports are unchanged.')
})

test('cancel changes nothing, and a failure is shown', async () => {
  supabase.rpc.mockResolvedValue({ data: null, error: { message: 'network' } })
  render(<MarkReflectionsDone orgId="o1" count={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Mark all 3 as done' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('button', { name: 'Mark all 3 as done' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Mark all 3 as done' }))
  fireEvent.click(screen.getByRole('button', { name: 'Mark 3 as done' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be marked')
})

test('nothing to mark shows nothing', () => {
  const { container } = render(<MarkReflectionsDone orgId="o1" count={0} />)
  expect(container).toBeEmptyDOMElement()
})
