import { handleFeeAction } from './feePayments'

// A tiny in-memory stand-in for the service-role Supabase client: eq filters,
// maybeSingle, update, upsert (ignoreDuplicates) and the record_card_checkout rpc.
function fakeDb(seed) {
  const t = JSON.parse(JSON.stringify(seed))
  const recompute = () => {
    t.payment_charge_balances = t.payment_charges.map(c => {
      const paid = t.payment_transactions.filter(x => x.charge_id === c.id).reduce((s, x) => s + (x.transaction_type === 'refund' ? -x.amount : x.amount), 0)
      const remaining = Math.max(c.amount - paid, 0)
      return { ...c, paid_amount: paid, remaining, computed_status: c.status === 'waived' ? 'waived' : remaining <= 0 ? 'paid' : paid > 0 ? 'part_paid' : 'unpaid' }
    })
  }
  recompute()
  const query = (name) => {
    const filters = []
    let op = 'select', patch = null
    const rows = () => (t[name] || []).filter(r => filters.every(([k, v]) => r[k] === v))
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => { filters.push([k, v]); return q },
      update: (p) => { op = 'update'; patch = p; return q },
      upsert: (row, { onConflict }) => {
        if (!t[name].some(r => r[onConflict] === row[onConflict])) t[name].push({ id: `row${t[name].length + 1}`, status: 'open', created_at: new Date().toISOString(), ...row })
        return Promise.resolve({ error: null })
      },
      maybeSingle: () => Promise.resolve({ data: rows()[0] || null, error: null }),
      then: (resolve) => {
        if (op === 'update') { rows().forEach(r => Object.assign(r, patch)); recompute(); return resolve({ error: null }) }
        return resolve({ data: rows(), error: null })
      },
    }
    return q
  }
  return {
    t,
    from: query,
    rpc: async (fn, args) => {
      if (fn === 'org_write_locked') return { data: !!(t.locked_orgs || []).includes(args.p_org_id), error: null }
      expect(fn).toBe('record_card_checkout')
      const row = t.payment_checkouts.find(r => r.checkout_session_id === args.p_checkout_session_id)
      if (row.status !== 'paid') {
        const charge = t.payment_charges.find(c => c.id === row.charge_id)
        t.payment_transactions.push({ id: `tx${t.payment_transactions.length + 1}`, charge_id: row.charge_id, child_id: charge.child_id, amount: args.p_amount, payment_method: 'card', transaction_type: 'payment', reference: args.p_payment_intent_id })
        row.status = 'paid'
        recompute()
      }
      return { data: 'tx', error: null }
    },
  }
}

function fakeStripe() {
  const sessions = {}
  const calls = []
  return {
    sessions, calls,
    accounts: {
      create: async (p, o) => { calls.push(['accounts.create', p, o]); return { id: 'acct_new', livemode: false, charges_enabled: false, details_submitted: false } },
      retrieve: async (id) => ({ id, livemode: false, charges_enabled: true, details_submitted: true, business_profile: { name: 'Riverside' }, requirements: { currently_due: [] } }),
    },
    accountLinks: { create: async (p) => { calls.push(['accountLinks.create', p]); return { url: 'https://connect.stripe.com/setup/x' } } },
    checkout: {
      sessions: {
        create: async (p, o) => {
          calls.push(['checkout.create', p, o])
          const id = `cs_${o.idempotencyKey.length}`
          sessions[id] = sessions[id] || { id, url: `https://checkout.stripe.com/${id}`, status: 'open', payment_status: 'unpaid', amount_total: p.line_items[0].price_data.unit_amount, account: o.stripeAccount }
          return sessions[id]
        },
        retrieve: async (id, _p, o) => {
          const s = sessions[id]
          if (!s || s.account !== o.stripeAccount) throw new Error('No such checkout.session')
          return s
        },
      },
    },
  }
}

const ORG = 'org1'
const TOKEN = 'a'.repeat(64)
const seed = (extra = {}) => ({
  organisations: [{ id: ORG, name: 'Riverside', status: 'active', contact_email: '', stripe_connect_account_id: 'acct_1', stripe_connect_livemode: false, stripe_connect_charges_enabled: true, ...extra }],
  user_profiles: [{ id: 'owner', org_id: ORG, role: 'owner', email: 'o@x' }, { id: 'staff', org_id: ORG, role: 'staff' }, { id: 'vol', org_id: ORG, role: 'volunteer' }, { id: 'other', org_id: 'org2', role: 'owner' }],
  children: [{ id: 'kid', first_name: 'Amara', last_name: 'Okafor' }],
  payment_charges: [{ id: 'ch1', org_id: ORG, child_id: 'kid', title: 'Trip', amount: 25, status: 'unpaid', due_date: null, pay_token: TOKEN }],
  payment_transactions: [],
  payment_checkouts: [],
  org_payment_settings: [{ org_id: ORG, bank_account_name: 'Riverside YC', bank_sort_code: '12-34-56', bank_account_number: '12345678' }],
})

const anon = { auth: { getUser: async (tok) => ({ data: { user: tok ? { id: tok, email: `${tok}@x` } : null }, error: null }) } }

async function call(body, { db, stripe, auth, origin = 'https://app.launchsession.co.uk', mode = 'test' }) {
  let status, json
  const res = { status: (s) => { status = s; return { json: (j) => { json = j } } } }
  await handleFeeAction({ method: 'POST', body, headers: { origin, authorization: auth ? `Bearer ${auth}` : '' } }, res, { admin: db, anon, stripe, mode: stripe ? mode : null })
  return { status, json }
}

describe('pay link', () => {
  test('a family sees first name, amount, bank first and card on', async () => {
    const db = fakeDb(seed())
    const { status, json } = await call({ action: 'fee_info', token: TOKEN }, { db, stripe: fakeStripe() })
    expect(status).toBe(200)
    expect(json).toMatchObject({ title: 'Trip', childFirstName: 'Amara', remaining: 25, card: true, bank: { sortCode: '12-34-56' } })
    expect(JSON.stringify(json)).not.toMatch(/Okafor|acct_1/)
  })
  test('bad or unknown token is a 404', async () => {
    const db = fakeDb(seed())
    expect((await call({ action: 'fee_info', token: 'nope' }, { db, stripe: null })).status).toBe(404)
    expect((await call({ action: 'fee_info', token: 'b'.repeat(64) }, { db, stripe: null })).status).toBe(404)
  })
  test('no Stripe key: bank only, checkout refused', async () => {
    const db = fakeDb(seed())
    expect((await call({ action: 'fee_info', token: TOKEN }, { db, stripe: null })).json.card).toBe(false)
    expect((await call({ action: 'fee_checkout', token: TOKEN }, { db, stripe: null })).status).toBe(409)
  })
  test('account connected in test mode does not count under a live key', async () => {
    const db = fakeDb(seed())
    expect((await call({ action: 'fee_info', token: TOKEN }, { db, stripe: fakeStripe(), mode: 'live' })).json.card).toBe(false)
  })
  test('pay by card, come back, recorded exactly once', async () => {
    const db = fakeDb(seed())
    const stripe = fakeStripe()
    const first = await call({ action: 'fee_checkout', token: TOKEN }, { db, stripe, origin: 'https://evil.example' })
    expect(first.status).toBe(200)
    const [, params, opts] = stripe.calls.find(c => c[0] === 'checkout.create')
    expect(opts.stripeAccount).toBe('acct_1')
    expect(params.line_items[0].price_data.unit_amount).toBe(2500)
    expect(params.success_url).toMatch(/^https:\/\/app\.launchsession\.co\.uk\/fees\//) // not the caller's origin
    expect(params.payment_intent_data.application_fee_amount).toBeUndefined()
    // A second tap gives the same page and one row.
    const again = await call({ action: 'fee_checkout', token: TOKEN }, { db, stripe })
    expect(again.json.url).toBe(first.json.url)
    expect(db.t.payment_checkouts).toHaveLength(1)
    // Paid at Stripe; the family comes back.
    const cs = db.t.payment_checkouts[0].checkout_session_id
    Object.assign(stripe.sessions[cs], { status: 'complete', payment_status: 'paid', payment_intent: 'pi_1' })
    const back = await call({ action: 'fee_info', token: TOKEN, cs }, { db, stripe })
    expect(back.json).toMatchObject({ justPaid: true, status: 'paid', remaining: 0, card: false })
    await call({ action: 'fee_info', token: TOKEN, cs }, { db, stripe })
    await call({ action: 'fees_reconcile', org_id: ORG }, { db, stripe, auth: 'staff' })
    expect(db.t.payment_transactions).toHaveLength(1)
    expect(db.t.payment_transactions[0]).toMatchObject({ amount: 25, payment_method: 'card', reference: 'pi_1' })
  })
  test('nothing to pay: refused', async () => {
    const s = seed()
    s.payment_charges[0].status = 'waived'
    expect((await call({ action: 'fee_checkout', token: TOKEN }, { db: fakeDb(s), stripe: fakeStripe() })).status).toBe(409)
  })
})

describe('connecting Stripe', () => {
  test('owner starts onboarding: account made once and stored', async () => {
    const db = fakeDb(seed({ stripe_connect_account_id: null, stripe_connect_charges_enabled: false }))
    const stripe = fakeStripe()
    const { status, json } = await call({ action: 'connect_start', org_id: ORG }, { db, stripe, auth: 'owner' })
    expect(status).toBe(200)
    expect(json.url).toMatch(/connect\.stripe\.com/)
    const [, params] = stripe.calls.find(c => c[0] === 'accounts.create')
    expect(params).toMatchObject({ type: 'standard', country: 'GB' })
    expect(db.t.organisations[0]).toMatchObject({ stripe_connect_account_id: 'acct_new', stripe_connect_livemode: false })
    const link = stripe.calls.find(c => c[0] === 'accountLinks.create')[1]
    expect(link.return_url).toBe('https://app.launchsession.co.uk/?tab=payments&stripe=return')
  })
  test('staff, volunteers and other organisations cannot connect', async () => {
    const db = fakeDb(seed())
    expect((await call({ action: 'connect_start', org_id: ORG }, { db, stripe: fakeStripe(), auth: 'staff' })).status).toBe(403)
    expect((await call({ action: 'connect_start', org_id: ORG }, { db, stripe: fakeStripe(), auth: 'other' })).status).toBe(403)
    expect((await call({ action: 'fees_reconcile', org_id: ORG }, { db, stripe: fakeStripe(), auth: 'vol' })).status).toBe(403)
    expect((await call({ action: 'connect_status', org_id: ORG }, { db, stripe: fakeStripe() })).status).toBe(401)
  })
  test('status reads Stripe and stores what it says', async () => {
    const db = fakeDb(seed({ stripe_connect_charges_enabled: false }))
    const { json } = await call({ action: 'connect_status', org_id: ORG }, { db, stripe: fakeStripe(), auth: 'staff' })
    expect(json).toMatchObject({ configured: true, mode: 'test', account: { id: 'acct_1', chargesEnabled: true } })
    expect(db.t.organisations[0].stripe_connect_charges_enabled).toBe(true)
  })
  test('no key: status says off, never errors', async () => {
    const { status, json } = await call({ action: 'connect_status', org_id: ORG }, { db: fakeDb(seed()), stripe: null, auth: 'owner' })
    expect(status).toBe(200)
    expect(json).toEqual({ configured: false })
  })
  test('a read-only organisation cannot connect or forget an account, but status and reconcile still run', async () => {
    const db = fakeDb({ ...seed({ stripe_connect_account_id: null }), locked_orgs: [ORG] })
    const stripe = fakeStripe()
    const start = await call({ action: 'connect_start', org_id: ORG }, { db, stripe, auth: 'owner' })
    expect(start.status).toBe(403)
    expect(start.json.error).toMatch(/read-only because its plan has ended/)
    expect(stripe.calls.find(c => c[0] === 'accounts.create')).toBeUndefined()
    const lockedDb = fakeDb({ ...seed(), locked_orgs: [ORG] })
    expect((await call({ action: 'connect_forget', org_id: ORG }, { db: lockedDb, stripe: fakeStripe(), auth: 'owner' })).status).toBe(403)
    expect(lockedDb.t.organisations[0].stripe_connect_account_id).toBe('acct_1')
    expect((await call({ action: 'connect_status', org_id: ORG }, { db: lockedDb, stripe: fakeStripe(), auth: 'owner' })).status).toBe(200)
    expect((await call({ action: 'fees_reconcile', org_id: ORG }, { db: lockedDb, stripe: fakeStripe(), auth: 'owner' })).status).toBe(200)
  })
  test('use a different account clears it', async () => {
    const db = fakeDb(seed())
    await call({ action: 'connect_forget', org_id: ORG }, { db, stripe: fakeStripe(), auth: 'owner' })
    expect(db.t.organisations[0]).toMatchObject({ stripe_connect_account_id: null, stripe_connect_charges_enabled: false })
  })
})
