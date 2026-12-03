import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import WhatsAppConnection, { readiness } from './WhatsAppConnection'
import { whatsappApi } from '../../lib/whatsappApi'
jest.mock('../../lib/whatsappApi', () => ({ whatsappApi: jest.fn() }))

test('an admin connects, is asked for the PIN when needed, and the token is cleared', async () => {
  whatsappApi.mockResolvedValueOnce({ ok: true, connected: false })
  render(<WhatsAppConnection isAdmin />)
  fireEvent.click(await screen.findByRole('button', { name: 'Connect WhatsApp' }))
  fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '11111' } })
  fireEvent.change(screen.getByLabelText('WhatsApp Business account ID'), { target: { value: '22222' } })
  expect(screen.getByLabelText('Access token')).toHaveAttribute('type', 'password')
  fireEvent.change(screen.getByLabelText('Access token'), { target: { value: 'abc' } })
  whatsappApi.mockResolvedValueOnce({ ok: false, needs_pin: true, error: 'Enter its PIN' })
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
  fireEvent.change(await screen.findByLabelText(/Two-step PIN/), { target: { value: '123456' } })
  whatsappApi.mockResolvedValueOnce({ ok: true, connected: true, name: 'Riverside', template_status: 'PENDING' })
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
  expect(await screen.findByText(/Waiting for Meta/)).toBeInTheDocument()
  expect(whatsappApi).toHaveBeenLastCalledWith('whatsapp_connect', { phone_number_id: '11111', waba_id: '22222', token: 'abc', pin: '123456' })
  expect(screen.queryByLabelText('Access token')).not.toBeInTheDocument()
})

test('a refused message is not called ready', () => {
  expect(readiness({ connected: true, ready: false, template_status: 'REJECTED' }).tone).toBe('danger')
  expect(readiness({ connected: false })).toBe(null)
})
