import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import LegalAcceptancePrompt from './LegalAcceptancePrompt'
import { formatLegalVersion, legalPromptState, LEGAL_VERSIONS } from '../../lib/legalVersions'

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn() } }))

const outstanding = {
  needs_acceptance: true,
  can_accept: true,
  documents: [
    { document: 'terms', version: '2026-12-07', url: '/terms.html', accepted: false, summary: 'New trial rules.' },
    { document: 'dpa', version: '2026-12-07', url: '/data-processing-agreement.html', accepted: false },
  ],
}
const done = { ...outstanding, needs_acceptance: false, documents: outstanding.documents.map(d => ({ ...d, accepted: true })) }

beforeEach(() => sessionStorage.clear())

test('dates read as people write them, without a timezone slip', () => {
  expect(formatLegalVersion('2026-12-07')).toBe('7 December 2026')
  expect(formatLegalVersion('nonsense')).toBe('nonsense')
})

test('the prompt state only shows what is outstanding', () => {
  expect(legalPromptState(null).show).toBe(false)
  expect(legalPromptState(done).show).toBe(false)
  const s = legalPromptState({ ...outstanding, documents: [outstanding.documents[0], { ...outstanding.documents[1], accepted: true }] })
  expect(s.show).toBe(true)
  expect(s.outstanding.map(d => d.document)).toEqual(['terms'])
})

test('an admin must tick the box, then accepting sends the current versions and closes it', async () => {
  const accept = jest.fn().mockResolvedValue(done)
  render(<LegalAcceptancePrompt userId="u1" fetchStatus={() => Promise.resolve(outstanding)} accept={accept} />)
  const button = await screen.findByRole('button', { name: 'Agree for my organisation' })
  expect(screen.getByRole('link', { name: /Terms of Service/ })).toHaveAttribute('href', '/terms.html')
  expect(screen.getByRole('link', { name: /Data Processing Agreement/ })).toHaveAttribute('href', '/data-processing-agreement.html')
  expect(screen.getByText('New trial rules.')).toBeInTheDocument()
  expect(button).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(button)
  await waitFor(() => expect(accept).toHaveBeenCalledWith(LEGAL_VERSIONS.terms, LEGAL_VERSIONS.dpa))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('nothing shows for someone who cannot accept (staff, or LaunchSession support)', async () => {
  const fetchStatus = jest.fn().mockResolvedValue({ ...outstanding, can_accept: false })
  render(<LegalAcceptancePrompt userId="u1" fetchStatus={fetchStatus} />)
  await waitFor(() => expect(fetchStatus).toHaveBeenCalled())
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('Not now puts it off for this visit only, for this person', async () => {
  const fetchStatus = jest.fn().mockResolvedValue(outstanding)
  const { unmount } = render(<LegalAcceptancePrompt userId="u1" fetchStatus={fetchStatus} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  unmount()

  render(<LegalAcceptancePrompt userId="u1" fetchStatus={fetchStatus} />)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(fetchStatus).toHaveBeenCalledTimes(1)

  render(<LegalAcceptancePrompt userId="u2" fetchStatus={fetchStatus} />)
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
})

test('a version published while the page was open asks for a reload', async () => {
  const accept = jest.fn().mockRejectedValue(new Error('LEGAL_VERSION_STALE: Our terms have been updated'))
  render(<LegalAcceptancePrompt userId="u1" fetchStatus={() => Promise.resolve(outstanding)} accept={accept} />)
  fireEvent.click(await screen.findByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'Agree for my organisation' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Reload the page')
})

test('Settings shows the accepted versions, when and by whom', async () => {
  const LegalRecordCard = require('./LegalRecordCard').default
  const status = { ...done, documents: done.documents.map(d => ({ ...d, accepted_at: '2026-12-07T10:00:00Z', accepted_by_name: 'Olu Owner' })) }
  render(<LegalRecordCard fetchStatus={() => Promise.resolve(status)} />)
  expect(await screen.findAllByText('Accepted 7 December 2026 by Olu Owner')).toHaveLength(2)
  expect(screen.getByRole('link', { name: 'All legal documents and versions' })).toHaveAttribute('href', '/legal.html')
})
