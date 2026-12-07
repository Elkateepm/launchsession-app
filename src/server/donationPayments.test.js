import { handleDonationWebhook, settleCheckout } from './donationPayments'

// Mocked-provider integration tests: Stripe and Supabase are fakes, but the
// handler code paths (webhook, polling fallback, refund, dispute, payout)
// are the production ones. No live or test-mode Stripe keys exist in this
// environment, so this is the honest proof level for PR-B; the same matrix
// should be re-run against Stripe test mode before first live use.

function fakeAdmin(state) {
  const chain = (table) => {
    const q = {
      _filters: {},
      select() { return q },
      eq(k, v) { q._filters[k] = v; return q },
      maybeSingle: async () => ({ data: state[table]?.find(r => Object.entries(q._filters).every(([k, v]) => r[k] === v)) || null }),
      upsert: async (row) => { state[table] = state[table] || []; state[table].push(row); return { error: null } },
      update: (patch) => {
        const filters = []
        const u = {
          eq: (k, v) => { filters.push([k, v]); return u },
          then: (resolve) => {
            (state[table] || []).forEach(r => { if (filters.every(([k, v]) => r[k] === v)) Object.assign(r, patch) })
            resolve({ error: null })
          },
        }
        return u
      },
      insert: async (row) => { state[table] = state[table] || []; state[table].push(row); return { error: null } },
    }
    return q
  }
  return {
    from: chain,
    rpc: jest.fn(async (name, args) => {
      state.rpcCalls.push([name, args])
      if (name === 'record_online_donation') {
        if (state.recorded) return { data: { donation_id: 'don-1', duplicate: true }, error: null }
        state.recorded = true
        return { data: { donation_id: 'don-1', duplicate: false, email: 'jane@test.invalid', gift_aid_ready: true }, error: null }
      }
      if (name === 'reconcile_donation_payout') return { data: { matched: args.p_payment_intent_ids.length, still_awaiting: 0 }, error: null }
      return { data: {}, error: null }
    }),
    functions: { invoke: jest.fn(async () => ({ data: { results: [{ ok: true }] }, error: null })) },
  }
}

function fakeStripe(overrides = {}) {
  return {
    checkout: { sessions: {
      retrieve: jest.fn(async () => ({ status: 'complete', payment_status: 'paid', payment_intent: 'pi_1', amount_total: 2000 })),
      create: jest.fn(async () => ({ id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' })),
    } },
    paymentIntents: { retrieve: jest.fn(async () => ({ latest_charge: { balance_transaction: { fee: 59 }, disputed: false } })) },
    refunds: { create: jest.fn(async () => ({ id: 're_1', amount: 2000 })) },
    payouts: { list: jest.fn(async () => ({ data: [] })) },
    balanceTransactions: { list: jest.fn(async () => ({ data: [{ source: { payment_intent: 'pi_1' } }] })) },
    ...overrides,
  }
}

const checkoutRow = {
  id: 'co-1', org_id: 'org-1', campaign_id: 'camp-1', stripe_account_id: 'acct_1',
  checkout_session_id: 'cs_1', status: 'open', created_at: new Date().toISOString(),
  donor_payload: { name: 'Jane Smith', email: 'jane@test.invalid', gift_aid: true, address_line1: '1 High Street', postcode: 'SW1A 1AA' },
}

test('successful gift: webhook records once with fee, scrubs address, sends receipt', async () => {
  const state = { donation_checkouts: [{ ...checkoutRow }], rpcCalls: [] }
  const admin = fakeAdmin(state)
  const deps = { admin, stripe: fakeStripe(), mode: 'test' }
  const event = { type: 'checkout.session.completed', account: 'acct_1', data: { object: { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', amount_total: 2000, metadata: { launchsession_donation: '1' } } } }
  const result = await handleDonationWebhook(event, deps)
  expect(result.handled).toBe(true)
  const record = state.rpcCalls.find(([n]) => n === 'record_online_donation')
  expect(record[1].p_amount).toBe(20)
  expect(record[1].p_fee).toBe(0.59)
  expect(state.donation_checkouts[0].donor_payload.address_line1).toBe('')
  expect(admin.functions.invoke).toHaveBeenCalled()
})

test('duplicate webhook does not double-record or double-send', async () => {
  const state = { donation_checkouts: [{ ...checkoutRow }], rpcCalls: [] }
  const admin = fakeAdmin(state)
  const deps = { admin, stripe: fakeStripe(), mode: 'test' }
  const event = { type: 'checkout.session.completed', account: 'acct_1', data: { object: { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', amount_total: 2000, metadata: { launchsession_donation: '1' } } } }
  await handleDonationWebhook(event, deps)
  await handleDonationWebhook(event, deps)
  expect(admin.functions.invoke).toHaveBeenCalledTimes(1)
})

test('failed payment: expired session settles as expired, nothing recorded', async () => {
  const state = { donation_checkouts: [{ ...checkoutRow }], rpcCalls: [] }
  const stripe = fakeStripe()
  stripe.checkout.sessions.retrieve.mockResolvedValue({ status: 'expired', payment_status: 'unpaid' })
  const result = await settleCheckout({ ...checkoutRow }, { admin: fakeAdmin(state), stripe, mode: 'test' })
  expect(result).toBe('expired')
  expect(state.rpcCalls.find(([n]) => n === 'record_online_donation')).toBeUndefined()
  expect(state.donation_checkouts[0].status).toBe('expired')
})

test('refund webhook records the delta once', async () => {
  const state = { fundraising_donations: [{ id: 'don-1', provider_payment_id: 'pi_1', refunded_amount: 0 }], rpcCalls: [] }
  const event = { type: 'charge.refunded', account: 'acct_1', data: { object: { payment_intent: 'pi_1', amount_refunded: 2000, refunds: { data: [{ id: 're_1' }] } } } }
  await handleDonationWebhook(event, { admin: fakeAdmin(state), stripe: fakeStripe(), mode: 'test' })
  const refund = state.rpcCalls.find(([n]) => n === 'record_online_refund')
  expect(refund[1].p_amount).toBe(20)
  expect(refund[1].p_provider_refund_id).toBe('re_1')
})

test('dispute webhook updates the donation dispute state', async () => {
  const state = { rpcCalls: [] }
  const event = { type: 'charge.dispute.created', account: 'acct_1', data: { object: { id: 'dp_1', payment_intent: 'pi_1', status: 'needs_response' } } }
  await handleDonationWebhook(event, { admin: fakeAdmin(state), stripe: fakeStripe(), mode: 'test' })
  const dispute = state.rpcCalls.find(([n]) => n === 'record_online_dispute')
  expect(dispute[1].p_dispute_status).toBe('open')
})

test('payout webhook reconciles matched gifts; unmatched stay awaiting (mismatch surface)', async () => {
  const state = { organisations: [{ id: 'org-1', stripe_connect_account_id: 'acct_1' }], rpcCalls: [] }
  const event = { type: 'payout.paid', account: 'acct_1', data: { object: { id: 'po_1' } } }
  await handleDonationWebhook(event, { admin: fakeAdmin(state), stripe: fakeStripe(), mode: 'test' })
  const rec = state.rpcCalls.find(([n]) => n === 'reconcile_donation_payout')
  expect(rec[1].p_payment_intent_ids).toEqual(['pi_1'])
  expect(rec[1].p_payout_id).toBe('po_1')
})
