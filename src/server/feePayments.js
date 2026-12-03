// Server side of pay links and card payments for charges. Runs inside
// api/create-checkout-session.js (api/ is capped at 12 functions, so this is a
// branch of an existing one, picked by `action` in the body). Nothing in src/
// imports this file, so it never reaches the browser bundle.
//
// LaunchSession's Stripe account is the platform. Each organisation connects
// its own Standard account; payments are direct charges on that account
// (stripeAccount), cards only, no application fee. There is no webhook: open
// Checkout sessions are checked with Stripe when a family comes back, when a
// pay link opens and when the Payments tab loads (fees_reconcile).
//
// With no STRIPE_SECRET_KEY (every preview) card payments are simply off: the
// tab says so and pay links show the bank details only.

import {
  accountParams, accountState, checkoutOutcome, checkoutParams, keyMode, MIN_CARD_PENCE, publicCharge,
  safeOrigin, storedAccount, toPence, fromPence,
} from '../lib/feePay.js'
import { orgIsReadOnly, READ_ONLY_MESSAGE } from './orgLock.js'

export const FEE_ACTIONS = new Set(['connect_status', 'connect_start', 'connect_forget', 'fees_reconcile', 'fee_info', 'fee_checkout'])
const PUBLIC = new Set(['fee_info', 'fee_checkout'])
const ADMIN_ONLY = new Set(['connect_start', 'connect_forget'])
const TOKEN = /^[a-f0-9]{64}$/
const ORG_COLS = 'id, name, logo_url, primary_color, secondary_color, contact_email, status, stripe_connect_account_id, stripe_connect_livemode, stripe_connect_charges_enabled, stripe_connect_details_submitted, stripe_connect_checked_at'

const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

class FeeError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

/**
 * deps: { admin (service-role Supabase client), anon (anon client, for
 * getUser), stripe (Stripe SDK instance or null), mode ('live'|'test'|null) }
 */
export async function handleFeeAction(req, res, deps) {
  const body = req.body || {}
  try {
    if (req.method !== 'POST') throw new FeeError(405, 'Method not allowed')
    const origin = safeOrigin(req.headers?.origin)
    const out = PUBLIC.has(body.action)
      ? await publicAction(body, origin, deps)
      : await staffAction(body, origin, await staffFor(req, body, deps), deps)
    return res.status(200).json(out)
  } catch (err) {
    if (err instanceof FeeError) return res.status(err.status).json({ error: err.message })
    // Stripe's own messages are written for people ("Your card was declined").
    const msg = err?.type?.startsWith?.('Stripe') ? err.message : 'Something went wrong. Try again in a moment.'
    console.error('fee payments:', body.action, err?.type || '', err?.code || '', err?.message || err)
    return res.status(err?.statusCode && err.statusCode < 500 ? 400 : 502).json({ error: msg })
  }
}

async function staffFor(req, body, { admin, anon }) {
  const token = (req.headers?.authorization || '').replace(/^Bearer /, '')
  if (!token) throw new FeeError(401, 'Sign in again to do that.')
  const { data: { user } = {}, error } = await anon.auth.getUser(token)
  if (error || !user) throw new FeeError(401, 'Sign in again to do that.')
  const { data: profile } = await admin.from('user_profiles').select('org_id, role, email').eq('id', user.id).maybeSingle()
  if (!profile || !body.org_id || profile.org_id !== body.org_id) throw new FeeError(403, 'You do not have access to this organisation.')
  const allowed = ADMIN_ONLY.has(body.action) ? ['owner', 'admin'] : ['owner', 'admin', 'staff']
  if (!allowed.includes(profile.role)) {
    throw new FeeError(403, ADMIN_ONLY.has(body.action) ? 'Only owners and administrators can connect Stripe.' : 'You do not have access to payments.')
  }
  return { user, profile }
}

async function loadOrg(admin, id) {
  const { data, error } = await admin.from('organisations').select(ORG_COLS).eq('id', id).maybeSingle()
  if (error || !data) throw new FeeError(404, 'Organisation not found.')
  return data
}

// ---------------------------------------------------------------- staff

async function staffAction(body, origin, { user, profile }, deps) {
  const { admin, stripe, mode } = deps
  const org = await loadOrg(admin, body.org_id)

  if (body.action === 'fees_reconcile') {
    if (!stripe) return { recorded: 0 }
    const { data: open } = await admin.from('payment_checkouts').select('*').eq('org_id', org.id).eq('status', 'open').limit(50)
    return { recorded: await reconcileCheckouts(open || [], deps) }
  }

  if (!stripe) return { configured: false }

  // Connecting or forgetting a Stripe account changes the organisation, and
  // these writes use the service key, which skips the database's read-only
  // lock. Reconciling and reading the status stay open: they only record what
  // Stripe already did.
  if (ADMIN_ONLY.has(body.action) && await orgIsReadOnly(admin, org.id, user.id)) {
    throw new FeeError(403, READ_ONLY_MESSAGE)
  }

  if (body.action === 'connect_forget') {
    await admin.from('organisations').update({
      stripe_connect_account_id: null, stripe_connect_livemode: null, stripe_connect_charges_enabled: false,
      stripe_connect_details_submitted: false, stripe_connect_checked_at: new Date().toISOString(),
    }).eq('id', org.id)
    return { configured: true, mode, account: null }
  }

  let accountId = storedAccount(org, mode)

  if (body.action === 'connect_start') {
    if (!accountId) {
      // Ten-minute key: a double tap makes one account. checked_at moves on
      // "use a different account", so that never hands back the old one.
      const account = await stripe.accounts.create(accountParams(org, profile.email || user.email), {
        idempotencyKey: `ls-connect:${org.id}:${mode}:${org.stripe_connect_checked_at || 'never'}:${Math.floor(Date.now() / 600000)}`,
      })
      accountId = account.id
      await admin.from('organisations').update({
        stripe_connect_account_id: account.id, stripe_connect_livemode: !!account.livemode,
        stripe_connect_charges_enabled: !!account.charges_enabled, stripe_connect_details_submitted: !!account.details_submitted,
        stripe_connect_checked_at: new Date().toISOString(),
      }).eq('id', org.id)
    }
    const link = await stripe.accountLinks.create({
      account: accountId, type: 'account_onboarding',
      return_url: `${origin}/?tab=payments&stripe=return`,
      refresh_url: `${origin}/?tab=payments&stripe=refresh`,
    })
    return { url: link.url }
  }

  // connect_status
  if (!accountId) return { configured: true, mode, account: null }
  const state = accountState(await stripe.accounts.retrieve(accountId))
  await admin.from('organisations').update({
    stripe_connect_charges_enabled: state.chargesEnabled, stripe_connect_details_submitted: state.detailsSubmitted,
    stripe_connect_checked_at: new Date().toISOString(),
  }).eq('id', org.id)
  return { configured: true, mode, account: state }
}

// ---------------------------------------------------------------- families

async function chargeByToken(admin, token) {
  if (!TOKEN.test(token || '')) throw new FeeError(404, 'This pay link is not right. Ask for a new one.')
  const { data: charge } = await admin.from('payment_charge_balances').select('*').eq('pay_token', token).maybeSingle()
  if (!charge) throw new FeeError(404, 'This pay link is not right. Ask for a new one.')
  return charge
}

async function publicAction(body, origin, deps) {
  const { admin, stripe, mode } = deps
  let charge = await chargeByToken(admin, body.token)
  const org = await loadOrg(admin, charge.org_id)
  if (org.status === 'suspended') throw new FeeError(404, 'This pay link is not available.')
  const account = stripe ? storedAccount(org, mode) : null
  const cardsOn = !!(account && org.stripe_connect_charges_enabled)

  if (body.action === 'fee_checkout') {
    if (!cardsOn) throw new FeeError(409, 'Card payments are not available for this. Use the bank details instead.')
    const pence = toPence(charge.remaining)
    if (charge.computed_status === 'waived' || pence < MIN_CARD_PENCE) throw new FeeError(409, 'There is nothing left to pay on this.')
    const { data: child } = await admin.from('children').select('first_name').eq('id', charge.child_id).maybeSingle()
    const { params, idempotencyKey } = checkoutParams({
      charge, org, childFirstName: child?.first_name, amountPence: pence, token: body.token, origin, nowSeconds: Math.floor(Date.now() / 1000),
    })
    const session = await stripe.checkout.sessions.create(params, { stripeAccount: account, idempotencyKey })
    // The same key gives back the same session; the unique index keeps one row.
    await admin.from('payment_checkouts').upsert({
      org_id: org.id, charge_id: charge.id, stripe_account_id: account, livemode: mode === 'live',
      checkout_session_id: session.id, amount: fromPence(pence),
    }, { onConflict: 'checkout_session_id', ignoreDuplicates: true })
    return { url: session.url }
  }

  // fee_info: settle anything waiting first, so a family back from Stripe sees "Paid".
  let justPaid = false
  if (stripe) {
    const { data: open } = await admin.from('payment_checkouts').select('*').eq('charge_id', charge.id).eq('status', 'open')
    const recorded = await reconcileCheckouts(open || [], deps)
    if (recorded) charge = await chargeByToken(admin, body.token)
    if (body.cs) {
      const { data: done } = await admin.from('payment_checkouts').select('status').eq('charge_id', charge.id).eq('checkout_session_id', body.cs).maybeSingle()
      justPaid = done?.status === 'paid'
    }
  }
  const [{ data: child }, { data: bank }] = await Promise.all([
    admin.from('children').select('first_name').eq('id', charge.child_id).maybeSingle(),
    admin.from('org_payment_settings').select('bank_account_name, bank_sort_code, bank_account_number, bank_reference_hint').eq('org_id', org.id).maybeSingle(),
  ])
  return { ...publicCharge({ charge, child, org, bank, cardsOn, today: londonToday() }), justPaid }
}

/** Asks Stripe about each open checkout; records the paid ones once. Returns how many were recorded. */
export async function reconcileCheckouts(rows, { admin, stripe }) {
  let recorded = 0
  await Promise.all(rows.map(async row => {
    let session
    try {
      session = await stripe.checkout.sessions.retrieve(row.checkout_session_id, {}, { stripeAccount: row.stripe_account_id })
    } catch (err) {
      // An account that was disconnected, or a test session under a live key:
      // after a day there is no point asking again.
      if (Date.now() - new Date(row.created_at).getTime() > 86400000) {
        await admin.from('payment_checkouts').update({ status: 'expired', completed_at: new Date().toISOString() }).eq('id', row.id).eq('status', 'open')
      }
      console.error('fee payments: checking', row.checkout_session_id, err?.message)
      return
    }
    const outcome = checkoutOutcome(session)
    if (outcome === 'paid') {
      const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id
      const { error } = await admin.rpc('record_card_checkout', {
        p_checkout_session_id: row.checkout_session_id, p_payment_intent_id: pi || null, p_amount: fromPence(session.amount_total),
      })
      if (error) console.error('fee payments: recording', row.checkout_session_id, error.message)
      else recorded += 1
    } else if (outcome === 'expired') {
      await admin.from('payment_checkouts').update({ status: 'expired', completed_at: new Date().toISOString() }).eq('id', row.id).eq('status', 'open')
    }
  }))
  return recorded
}

export { keyMode }
