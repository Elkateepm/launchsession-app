import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { loadSessionReport, reportSessionPage } from '../../lib/sessionReportData'
import SessionReportPicker from './SessionReportPicker'

jest.mock('../../lib/supabase', () => ({ supabase: {} }))
jest.mock('../../lib/sessionReportData', () => ({
  loadSessionReport: jest.fn(), reportSessionPage: jest.fn(), SESSION_PAGE_SIZE: 50,
}))

const org = { id: 'org', name: 'Example Club' }
const one = { id: 'first', session_date: '2026-11-18', title: 'Football' }
const two = { id: 'second', session_date: '2026-11-25', title: 'Football' }
const data = {
  session: two, reflection: { what_went_well: 'Teamwork' },
  attendance: [{ child_id: '1', status: 'signed_in', children: { first_name: 'Alex' } }],
  forms: [{ id: 'q', name: 'Quick review', purpose: 'Quick review', fields: [{ type: 'textarea', label: 'Comment' }] }],
  submissions: [
    { form_id: 'q', session_id: 'second', data: { Comment: 'Anonymous review' } },
    { form_id: 'q', session_id: 'second', linked_child_id: '1', data: { Comment: 'Extra training' } },
  ],
}
const paper = () => screen.getByRole('region', { name: 'Report preview' }).textContent
const button = name => screen.findByRole('button', { name })

beforeEach(() => {
  reportSessionPage.mockResolvedValue({ rows: [two, one], more: false })
  loadSessionReport.mockResolvedValue(data)
})

test('opening a different week resets personal details and reflection choices', async () => {
  render(<SessionReportPicker org={org} onClose={jest.fn()} />)
  fireEvent.click(await button(/Football.*25 Nov/))
  await screen.findByText('At a glance')
  expect(loadSessionReport).toHaveBeenCalledWith('org', 'second')
  expect(paper()).toContain('Anonymous review')
  expect(paper()).not.toMatch(/Teamwork|Alex/)
  fireEvent.change(screen.getByLabelText(/names$/), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Reflections' }))
  expect(paper()).toContain('Alex attended')
  expect(paper()).toContain('Teamwork')
  expect(paper()).toContain('Extra training')
  expect(paper()).not.toContain('Anonymous review')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Feedback' }))
  expect(paper()).not.toContain('Extra training')
  fireEvent.click(await button(/Back/))
  loadSessionReport.mockResolvedValueOnce({ ...data, session: one })
  fireEvent.click(await button(/Football.*18 Nov/))
  await screen.findByText('At a glance')
  expect(loadSessionReport).toHaveBeenCalledWith('org', 'first')
  expect(paper()).not.toMatch(/Teamwork|Alex|Extra training|Anonymous review/)
  expect(screen.getByRole('checkbox', { name: 'Feedback' })).toBeChecked()
})

test('retries the picker and warns about missing optional reads instead of claiming success', async () => {
  reportSessionPage.mockRejectedValueOnce(new Error('network'))
  loadSessionReport.mockResolvedValueOnce({ session: two, feedbackUnavailable: true })
  render(<SessionReportPicker org={org} onClose={jest.fn()} />)
  fireEvent.click(await button('Try again'))
  fireEvent.click(await button(/Football.*25 Nov/))
  expect(await screen.findByRole('alert')).toHaveTextContent('Form replies could not be loaded')
  expect(screen.getByLabelText(/names$/)).toBeDisabled()
})

test('moves options beside the paper without losing report choices on resize', async () => {
  const width = window.innerWidth
  try {
    window.innerWidth = 1366
    render(<SessionReportPicker org={org} onClose={jest.fn()} />)
    fireEvent.click(await button(/Football.*25 Nov/))
    const options = await screen.findByRole('region', { name: 'Report options' })
    expect(options).toHaveStyle({ position: 'sticky' })
    fireEvent.change(screen.getByLabelText(/names$/), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reflections' }))
    window.innerWidth = 390
    fireEvent(window, new Event('resize'))
    expect(options).not.toHaveStyle({ position: 'sticky' })
    expect(paper()).toContain('Alex attended')
    expect(paper()).toContain('Teamwork')
    expect(paper()).not.toContain('Anonymous review')
    expect(loadSessionReport).toHaveBeenCalledTimes(1)
  } finally {
    window.innerWidth = width
  }
})
