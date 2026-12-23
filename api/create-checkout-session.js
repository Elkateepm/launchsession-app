import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { safeError, allowedReturnUrl, memberAccessOk, MEMBER_ACCESS_REFUSED } from '../src/server/apiGuards.js'
import { FEE_ACTIONS, handleFeeAction, keyMode } from '../src/server/feePayments.js'
import { DONATION_ACTIONS, handleDonationAction } from '../src/server/donationPayments.js'

// Price IDs are found by convention rather than a lookup table, so that
// stripe-webhook.js can invert the same rule to turn a price back into a plan
// without the two files sharing a module. api/ is capped at 12 serverless
// functions on the Hobby plan, so a shared file here is not free.
//
//   starter  + monthly -> STRIPE_PRICE_STARTER_MONTHLY
//   pro_plus + annual  -> STRIPE_PRICE_PRO_PLUS_ANNUAL
const priceEnvName = (plan, cycle) => `STRIPE_PRICE_${plan.toUpperCase()}_${cycle.toUpperCase()}`

const CYCLES = ['monthly', 'annual']

// Stripe refuses a trial_end less than 48 hours out. Below that we just start
// billing immediately rather than failing the checkout.
const MIN_TRIAL_SECONDS = 48 * 60 * 60

// Registered charities get 20% off every plan, for as long as the
// subscription runs (src/lib/charityDiscount.js has the client's copy of the
// percentage). A claim counts while LaunchSession checks it against the
// register; a rejected one does not. The coupon has a fixed id and is made on
// first use, so the sandbox and the live account each get one without a new
// environment variable -- and api/ has no room for a setup function.
const CHARITY_COUPON_ID = 'launchsession-registered-charity-20'
const hasCharityDiscount = org => !!org.charity_number && ['claimed', 'verified'].includes(org.charity_status)

async function charityCoupon(stripe) {
  try {
    return (await stripe.coupons.retrieve(CHARITY_COUPON_ID)).id
  } catch (err) {
    if (err?.code !== 'resource_missing') throw err
  }
  try {
    return (await stripe.coupons.create({ id: CHARITY_COUPON_ID, percent_off: 20, duration: 'forever', name: 'Registered charity (20% off)' })).id
  } catch (err) {
    // Two checkouts racing to make it: the other one won, which is fine.
    if (err?.code === 'resource_already_exists') return CHARITY_COUPON_ID
    throw err
  }
}

export default async function handler(req, res) {
  // Pay links and card payments for charges (Office -> Payments) share this
  // function: api/ is at Vercel's 12-function limit. See src/server/feePayments.js.
  if (FEE_ACTIONS.has(req.body?.action)) {
    const { REACT_APP_SUPABASE_URL: url, REACT_APP_SUPABASE_ANON_KEY: anonKey, REACT_APP_SUPABASE_SERVICE_KEY: serviceKey, STRIPE_SECRET_KEY: key } = process.env
    if (!url || !anonKey || !serviceKey) return res.status(500).json({ error: 'Server misconfiguration: missing required credentials' })
    const mode = keyMode(key)
    return handleFeeAction(req, res, {
      admin: createClient(url, serviceKey), anon: createClient(url, anonKey),
      stripe: mode ? new Stripe(key) : null, mode,
    })
  }

  // Online giving (Fundraising) shares this function the same way. See
  // src/server/donationPayments.js.
  if (DONATION_ACTIONS.has(req.body?.action)) {
    const { REACT_APP_SUPABASE_URL: url, REACT_APP_SUPABASE_ANON_KEY: anonKey, REACT_APP_SUPABASE_SERVICE_KEY: serviceKey, STRIPE_SECRET_KEY: key } = process.env
    if (!url || !anonKey || !serviceKey) return res.status(500).json({ error: 'Server misconfiguration: missing required credentials' })
    const mode = keyMode(key)
    return handleDonationAction(req, res, {
      admin: createClient(url, serviceKey), anon: createClient(url, anonKey),
      stripe: mode ? new Stripe(key) : null, mode,
    })
  }

  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

    const {
      REACT_APP_SUPABASE_URL,
      REACT_APP_SUPABASE_ANON_KEY,
      REACT_APP_SUPABASE_SERVICE_KEY,
      STRIPE_SECRET_KEY,
    } = process.env

    if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_ANON_KEY || !REACT_APP_SUPABASE_SERVICE_KEY || !STRIPE_SECRET_KEY) {
      console.error('create-checkout-session: missing required env vars', {
        hasUrl: !!REACT_APP_SUPABASE_URL,
        hasAnonKey: !!REACT_APP_SUPABASE_ANON_KEY,
        hasServiceKey: !!REACT_APP_SUPABASE_SERVICE_KEY,
        hasStripeKey: !!STRIPE_SECRET_KEY,
      })
      return res.status(500).json({ error: 'Server misconfiguration: missing required credentials' })
    }

    const authHeader = req.headers.authorization
    if (!authHeader) return res.status(401).json({ error: 'Unauthorized' })

    const anonClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY)
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: userErr } = await anonClient.auth.getUser(token)
    if (userErr || !user) return res.status(401).json({ error: 'Invalid session' })
    if (!await memberAccessOk(token)) return res.status(403).json(MEMBER_ACCESS_REFUSED)

    const { org_id, plan, cycle = 'monthly', success_url, cancel_url } = req.body || {}
    if (!org_id || !plan) return res.status(400).json({ error: 'Missing org_id or plan' })
    if (!CYCLES.includes(cycle)) return res.status(400).json({ error: `Unknown billing cycle: ${cycle}` })

    const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)

    // The catalogue is the authority on what may be bought, so a plan that is
    // not self-serve (trial, expired) can't be reached by posting its key.
    const { data: entitlement, error: planErr } = await adminClient
      .from('plan_entitlements')
      .select('plan, label, self_serve')
      .eq('plan', plan)
      .maybeSingle()
    if (planErr) {
      console.error('create-checkout-session: could not read plan catalogue', planErr)
      return res.status(500).json({ error: 'Could not read the plan catalogue' })
    }
    if (!entitlement || !entitlement.self_serve) return res.status(400).json({ error: `Unknown plan: ${plan}` })

    const priceId = process.env[priceEnvName(plan, cycle)]
    if (!priceId) {
      console.error(`create-checkout-session: missing env var ${priceEnvName(plan, cycle)}`)
      return res.status(500).json({ error: `Billing is not configured for the ${entitlement.label} plan yet` })
    }

    // Confirm the calling user belongs to this org and can manage billing.
    // Owners were locked out of their own billing before this check included
    // them -- 'admin' alone is not the set of people who run an organisation.
    const { data: profile, error: profileErr } = await adminClient
      .from('user_profiles')
      .select('org_id, role, email')
      .eq('id', user.id)
      .single()
    if (profileErr || !profile) return res.status(403).json({ error: 'No profile found for this user' })
    if (profile.org_id !== org_id) return res.status(403).json({ error: 'You do not have access to this organisation' })
    if (!['owner', 'admin'].includes(profile.role)) return res.status(403).json({ error: 'Only owners and administrators can manage billing' })

    const { data: org, error: orgErr } = await adminClient
      .from('organisations')
      .select('id, name, stripe_customer_id, stripe_subscription_id, contact_email, plan, trial_expires_at, charity_number, charity_status')
      .eq('id', org_id)
      .single()
    if (orgErr || !org) return res.status(404).json({ error: 'Organisation not found' })

    const stripe = new Stripe(STRIPE_SECRET_KEY)
    // The Origin header is client-supplied; only our own hosts (or the
    // exact preview origin) may become the base for Stripe return URLs.
    const origin = new URL(allowedReturnUrl(req.headers.origin, 'https://app.launchsession.co.uk', req.headers.origin)).origin
    const charity = hasCharityDiscount(org)

    // Already subscribed? Change the price on the existing subscription rather
    // than sending them through Checkout again -- a second Checkout would
    // create a second subscription and bill them twice.
    if (org.stripe_subscription_id) {
      let existing = null
      try {
        existing = await stripe.subscriptions.retrieve(org.stripe_subscription_id)
      } catch (err) {
        // A subscription id that Stripe no longer knows (test data wiped, or
        // deleted in the dashboard) should not block a fresh checkout.
        console.warn('create-checkout-session: stored subscription not found in Stripe', org.stripe_subscription_id, err?.message)
      }

      if (existing && !['canceled', 'incomplete_expired'].includes(existing.status)) {
        const item = existing.items.data[0]
        if (item.price.id === priceId) {
          return res.status(400).json({ error: `This organisation is already on ${entitlement.label}.` })
        }
        // A charity that claimed after subscribing gets its discount with the
        // change; one that already has a discount keeps whatever it has.
        const hasDiscount = (existing.discounts || []).length > 0 || !!existing.discount
        const updated = await stripe.subscriptions.update(existing.id, {
          items: [{ id: item.id, price: priceId }],
          ...(charity && !hasDiscount ? { discounts: [{ coupon: await charityCoupon(stripe) }] } : {}),
          // Bill the difference now rather than at the next renewal, so an
          // upgrade takes effect immediately and is paid for immediately.
          proration_behavior: 'always_invoice',
          metadata: { org_id, plan, cycle },
        })
        // The subscription.updated webhook writes the plan; returning it here
        // only lets the UI show the right thing before that round trip lands.
        return res.status(200).json({ updated: true, plan, cycle, status: updated.status })
      }
    }

    // Reuse an existing Stripe customer for this org, or create one
    let customerId = org.stripe_customer_id
    if (customerId) {
      // A customer created in test mode does not exist in live mode (or was
      // deleted in the dashboard); passing it to Checkout fails the whole
      // upgrade with "No such customer". Treat it as absent and start afresh.
      try {
        const existing = await stripe.customers.retrieve(customerId)
        if (existing?.deleted) customerId = null
      } catch (err) {
        console.warn('create-checkout-session: stored customer not found in Stripe', customerId, err?.message)
        customerId = null
      }
    }
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: org.contact_email || profile.email,
        name: org.name,
        metadata: { org_id },
      })
      customerId = customer.id
      await adminClient.from('organisations').update({ stripe_customer_id: customerId }).eq('id', org_id)
    }

    // An organisation that subscribes on day 3 of its 14 keeps the other 11.
    // The trial was sold as 14 days free; taking money on day 3 because they
    // made up their mind early would not be that.
    const subscriptionData = { metadata: { org_id, plan, cycle } }
    if (org.plan === 'trial' && org.trial_expires_at) {
      const trialEnd = Math.floor(new Date(org.trial_expires_at).getTime() / 1000)
      const now = Math.floor(Date.now() / 1000)
      if (Number.isFinite(trialEnd) && trialEnd - now >= MIN_TRIAL_SECONDS) {
        subscriptionData.trial_end = trialEnd
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: org_id,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: subscriptionData,
      // Stripe takes one or the other: a charity's discount is applied for
      // them; everyone else can still enter a promotion code.
      ...(charity ? { discounts: [{ coupon: await charityCoupon(stripe) }] } : { allow_promotion_codes: true }),
      // ?tab= and ?section= rather than a /settings path: this app selects its
      // screen from the query string, so a path-based return URL landed the
      // customer on Home with their old plan still showing.
      success_url: allowedReturnUrl(success_url, `${origin}/?tab=settings&section=billing&checkout=success`, origin),
      cancel_url: allowedReturnUrl(cancel_url, `${origin}/?tab=settings&section=billing&checkout=cancelled`, origin),
    })

    return res.status(200).json({ url: session.url })
  } catch (err) {
    console.error('create-checkout-session: unhandled exception', err)
    return safeError(res, 500, 'Internal server error', err, 'create-checkout-session')
  }
}
