import React from 'react'
import { render, screen } from '@testing-library/react'

// Each table read is a chain ending in a promise; the sign-up count is awaited
// straight off the chain.
const chain = (result) => {
  const p = Promise.resolve(result)
  const c = { select: () => c, eq: () => c, is: () => c, order: () => p, maybeSingle: () => Promise.resolve({ data: null }), then: (a, b) => p.then(a, b) }
  return c
}
jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: [
      { email: 'p@example.org', source: 'parent', suppressed: false },
      { email: 's@example.org', source: 'subscriber', suppressed: false },
      { email: 'gone@example.org', source: 'subscriber', suppressed: true },
    ] }),
    from: (table) => (table === 'newsletter_subscribers' ? chain({ count: 2 }) : chain({ data: [] })),
  },
}))

const NewsletterSubscribers = require('./NewsletterSubscribers').default

test('the mailing list shows sign-ups, the link to share, and who has not confirmed yet', async () => {
  render(<NewsletterSubscribers org={{ id: 'o1', slug: 'riverside' }} onBack={() => {}} />)
  const link = await screen.findByRole('textbox', { name: 'Your mailing list sign-up link' })
  expect(link).toHaveValue(`${window.location.origin}/subscribe/riverside`)
  expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', `${window.location.origin}/subscribe/riverside`)
  expect(await screen.findByText(/2 people have signed up but not clicked their email link yet/)).toBeInTheDocument()
  const card = screen.getByText('Mailing list sign-ups').parentElement
  expect(card).toHaveTextContent('1')
})


test('the pop-up card offers the snippet, off until switched on, with the usual triggers', async () => {
  render(<NewsletterSubscribers org={{ id: 'o1', slug: 'riverside' }} onBack={() => {}} />)
  const snippet = await screen.findByRole('textbox', { name: 'Your mailing list pop-up snippet' })
  expect(snippet).toHaveValue('<script src="https://app.launchsession.co.uk/embed/mailing-list.js" data-org="riverside" async></script>')
  expect(screen.getByRole('checkbox', { name: 'Show the pop-up on your website' })).not.toBeChecked()
  expect(screen.getByLabelText('Show the pop-up after this many seconds')).toHaveValue(12)
  expect(screen.getByLabelText('Or show the pop-up after scrolling this percent of the page')).toHaveValue(50)
  expect(screen.getByLabelText('Days to stay quiet after someone closes the pop-up')).toHaveValue(30)
  expect(screen.getByRole('button', { name: 'Save pop-up settings' })).toBeInTheDocument()
})
