import {
  cleanDonorPayload, declarationComplete, donationCheckoutParams, donorPayloadProblem,
  payoutPaymentIntents, validateDonationAmount, disputeState,
} from './donationPay'

test('amount bounds keep card gifts sane', () => {
  expect(validateDonationAmount(99)).toMatch(/£1/)
  expect(validateDonationAmount(100)).toBe('')
  expect(validateDonationAmount(1000001)).toMatch(/£10,000/)
  expect(validateDonationAmount(12.5)).toMatch(/£1/)
})

test('donor payload is cleaned and anonymous gifts carry no name', () => {
  const p = cleanDonorPayload({ name: '  Jane Smith ', email: ' Jane@Test.Invalid ', anonymous: true, gift_aid: true, postcode: ' sw1a 1aa ' })
  expect(p.name).toBe('')
  expect(p.email).toBe('jane@test.invalid')
  expect(p.gift_aid).toBe(false)
  expect(p.postcode).toBe('SW1A 1AA')
})

test('Gift Aid never blocks the gift', () => {
  const incomplete = cleanDonorPayload({ name: 'Jane', gift_aid: true, tax_confirmed: false })
  expect(donorPayloadProblem(incomplete)).toBe('')
  expect(declarationComplete(incomplete)).toBe(false)
  const complete = cleanDonorPayload({ name: 'Jane', gift_aid: true, tax_confirmed: true, address_line1: '1 High Street', postcode: 'SW1A 1AA', country: 'GB' })
  expect(declarationComplete(complete)).toBe(true)
  const saved = cleanDonorPayload({ name: 'Jane', gift_aid: true, use_saved_declaration: true })
  expect(declarationComplete(saved)).toBe(true)
})

test('checkout params carry donation metadata and return to the pay page', () => {
  const { params, idempotencyKey } = donationCheckoutParams({
    campaign: { id: 'camp-1', name: 'Winter appeal' }, org: { id: 'org-1', name: 'Riverside' },
    amountPence: 2000, slug: 'riverside-winter', origin: 'https://app.launchsession.co.uk', nowSeconds: 1000000, email: 'jane@test.invalid',
  })
  expect(params.mode).toBe('payment')
  expect(params.metadata.launchsession_donation).toBe('1')
  expect(params.success_url).toContain('/pay/riverside-winter?thanks=1')
  expect(params.line_items[0].price_data.unit_amount).toBe(2000)
  expect(idempotencyKey).toContain('camp-1')
})

test('payout matching extracts payment intents from balance transactions', () => {
  const txs = [
    { source: { payment_intent: 'pi_1' } },
    { source: { payment_intent: { id: 'pi_2' } } },
    { source: { payment_intent: 'pi_1' } },
    { source: 'ch_x' },
  ]
  expect(payoutPaymentIntents(txs)).toEqual(['pi_1', 'pi_2'])
  expect(disputeState({ status: 'needs_response' })).toBe('open')
  expect(disputeState({ status: 'won' })).toBe('won')
})
