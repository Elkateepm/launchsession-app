import React from 'react'
import { render, screen } from '@testing-library/react'

// Each table read is a chain ending in a promise; the sign-up count is awaited
// straight off the chain.
const chain = (result) => {
  const p = Promise.resolve(result)
  const c = { select: () => c, eq: () => c, is: () => c, order: () => p, then: (a, b) => p.then(a, b) }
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
