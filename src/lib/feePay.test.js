import {
  accountParams, accountState, checkoutOutcome, checkoutParams, checkoutSlot, fromPence, keyMode, publicCharge,
  safeOrigin, storedAccount, toPence,
} from './feePay'

test('keyMode reads secret and restricted keys', () => {
  expect(keyMode('sk_live_abc')).toBe('live')
  expect(keyMode('rk_test_abc')).toBe('test')
  expect(keyMode('pk_live_abc')).toBe(null)
  expect(keyMode('')).toBe(null)
  expect(keyMode(undefined)).toBe(null)
})

test('pence round properly', () => {
  expect(toPence(19.99)).toBe(1999)
  expect(toPence('0.1')).toBe(10)
  expect(toPence(1.005)).toBe(101)
  expect(fromPence(1999)).toBe(19.99)
})

describe('safeOrigin', () => {
  test('our hosts and local only', () => {
    expect(safeOrigin('https://app.launchsession.co.uk')).toBe('https://app.launchsession.co.uk')
    expect(safeOrigin('https://launchsession.co.uk')).toBe('https://launchsession.co.uk')
    expect(safeOrigin('http://localhost:3000')).toBe('http://localhost:3000')
    expect(safeOrigin('https://launchsession-npth1usn5-moe-elkateep-s-projects.vercel.app')).toBe('https://launchsession-npth1usn5-moe-elkateep-s-projects.vercel.app')
  })
  test('everything else gets the app', () => {
    expect(safeOrigin('https://launchsession.co.uk.evil.com')).toBe('https://app.launchsession.co.uk')
    expect(safeOrigin('http://app.launchsession.co.uk')).toBe('https://app.launchsession.co.uk')
    expect(safeOrigin('https://evil.vercel.app')).toBe('https://app.launchsession.co.uk')
    expect(safeOrigin('https://launchsession-evil.vercel.app')).toBe('https://app.launchsession.co.uk')
    expect(safeOrigin('null')).toBe('https://app.launchsession.co.uk')
    expect(safeOrigin(undefined)).toBe('https://app.launchsession.co.uk')
  })
})

test('accountState', () => {
  expect(accountState(null)).toBe(null)
  expect(accountState({ id: 'acct_1', business_profile: { name: 'Riverside' }, details_submitted: true, charges_enabled: true, requirements: { currently_due: ['x', 'y'] }, livemode: false }))
    .toEqual({ id: 'acct_1', name: 'Riverside', email: '', detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: false, due: 2, livemode: false })
})

test('storedAccount keeps test and live apart', () => {
  expect(storedAccount({ stripe_connect_account_id: 'acct_1', stripe_connect_livemode: true }, 'live')).toBe('acct_1')
  expect(storedAccount({ stripe_connect_account_id: 'acct_1', stripe_connect_livemode: false }, 'live')).toBe(null)
  expect(storedAccount({ stripe_connect_account_id: 'acct_1', stripe_connect_livemode: null }, 'test')).toBe('acct_1')
  expect(storedAccount({ stripe_connect_account_id: null }, 'live')).toBe(null)
  expect(storedAccount({ stripe_connect_account_id: 'acct_1' }, null)).toBe(null)
})

test('checkoutOutcome', () => {
  expect(checkoutOutcome({ status: 'complete', payment_status: 'paid' })).toBe('paid')
  expect(checkoutOutcome({ status: 'complete', payment_status: 'unpaid' })).toBe('open')
  expect(checkoutOutcome({ status: 'expired', payment_status: 'unpaid' })).toBe('expired')
  expect(checkoutOutcome({ status: 'open' })).toBe('open')
})

describe('checkoutParams', () => {
  const charge = { id: 'ch1', title: 'Thorpe Park trip' }
  const org = { id: 'org1', name: 'Riverside YC' }
  const base = { charge, org, childFirstName: 'Amara', amountPence: 2500, token: 'tok', origin: 'https://app.launchsession.co.uk', nowSeconds: 1000 }
  test('card only, gbp, direct to the family page', () => {
    const { params } = checkoutParams(base)
    expect(params.mode).toBe('payment')
    expect(params.payment_method_types).toEqual(['card'])
    expect(params.line_items[0].price_data).toEqual({ currency: 'gbp', unit_amount: 2500, product_data: { name: 'Thorpe Park trip for Amara' } })
    expect(params.success_url).toBe('https://app.launchsession.co.uk/fees/tok?paid=1&cs={CHECKOUT_SESSION_ID}')
    expect(params.cancel_url).toBe('https://app.launchsession.co.uk/fees/tok')
    expect(params.metadata).toEqual({ launchsession_charge: 'ch1', launchsession_org: 'org1' })
    expect(params).not.toHaveProperty('payment_intent_data.application_fee_amount')
  })
  test('same slot and amount give the same key; a new amount a new key', () => {
    const a = checkoutParams(base).idempotencyKey
    expect(checkoutParams({ ...base, nowSeconds: 1700 }).idempotencyKey).toBe(a)
    expect(checkoutParams({ ...base, nowSeconds: 1801 }).idempotencyKey).not.toBe(a)
    expect(checkoutParams({ ...base, amountPence: 2000 }).idempotencyKey).not.toBe(a)
  })
  test('expires at least 30 minutes out', () => {
    for (const now of [0, 1, 1799, 1800, 1801, 999999]) {
      const { expiresAt } = checkoutSlot(now)
      expect(expiresAt - now).toBeGreaterThanOrEqual(1800)
      expect(expiresAt - now).toBeLessThanOrEqual(24 * 3600)
    }
  })
})

test('accountParams is a GB Standard account', () => {
  expect(accountParams({ id: 'o', name: 'Riverside', contact_email: '' }, 'me@x.org')).toEqual({
    type: 'standard', country: 'GB', email: 'me@x.org', business_profile: { name: 'Riverside' }, metadata: { launchsession_org: 'o' },
  })
})

describe('publicCharge', () => {
  const org = { name: 'Riverside', logo_url: 'l.png', primary_color: '#123456', contact_email: 'secret@x', stripe_connect_account_id: 'acct_1' }
  const child = { first_name: 'Amara', last_name: 'Okafor', date_of_birth: '2015-01-01' }
  const charge = { title: 'Trip', amount: 20, paid_amount: 5, remaining: 15, due_date: '2026-12-01', computed_status: 'part_paid' }
  const bank = { bank_account_name: 'Riverside YC', bank_sort_code: '12-34-56', bank_account_number: '12345678' }
  test('first name only, no private org fields', () => {
    const p = publicCharge({ charge, child, org, bank, cardsOn: true, today: '2026-11-30' })
    expect(JSON.stringify(p)).not.toMatch(/Okafor|secret@x|acct_1|2015/)
    expect(p).toMatchObject({ childFirstName: 'Amara', remaining: 15, status: 'open', card: true, bank: { sortCode: '12-34-56' } })
  })
  test('paid, waived, overdue, no bank', () => {
    expect(publicCharge({ charge: { ...charge, remaining: 0 }, child, org, cardsOn: true }).status).toBe('paid')
    expect(publicCharge({ charge: { ...charge, remaining: 0 }, child, org, cardsOn: true }).card).toBe(false)
    const w = publicCharge({ charge: { ...charge, computed_status: 'waived' }, child, org, cardsOn: true })
    expect(w).toMatchObject({ status: 'waived', remaining: 0, card: false })
    expect(publicCharge({ charge, child, org, cardsOn: false, today: '2026-12-05' })).toMatchObject({ status: 'overdue', card: false, bank: null })
  })
})
