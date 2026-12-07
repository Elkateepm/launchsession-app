// Server side of online giving. Runs inside api/create-checkout-session.js
// (branched by `action`) and api/stripe-webhook.js (Connect events). Direct
// charges on the organisation's own Stripe Standard account, cards only, no
// platform fee — the same shape as fee payments, so one Connect account
// serves both.
//
// Recording is idempotent end to end: the donation_checkouts row anchors the
// Stripe session, record_online_donation refuses to double-record, and the
// polling fallback (donation_status / donation_reconcile) reaches the same
// RPC as the webhook, so gifts land even before a Connect webhook endpoint
// is configured in Stripe.

import {
  accountParams, accountState, checkoutOutcome, safeOrigin, storedAccount,
} from '../lib/feePay.js'
import {
  cleanDonorPayload, declarationComplete, disputeState, donationCheckoutParams,
  donorPayloadProblem, fromPence, payoutPaymentIntents, toPence, validateDonationAmount,
} from '../lib/donationPay.js'
import { donationReceiptEmail } from '../lib/fundraisingEmail.js'
import { dayInLondon, todayInLondon } from '../lib/today.js'
import { orgIsReadOnly, READ_ONLY_MESSAGE } from './orgLock.js'

export const DONATION_ACTIONS = new Set([
  'donation_checkout', 'donation_status',
  'donation_connect_status', 'donation_connect_start',
  'donation_refund', 'donation_reconcile', 'donation_payouts',
])
const PUBLIC = new Set(['donation_checkout', 'donation_status'])
const ORG_COLS = 'id, name, logo_url, primary_color, contact_email, status, plan, trial_expires_at, modules, charity_number, stripe_connect_account_id, stripe_connect_livemode, stripe_connect_charges_enabled, stripe_connect_details_submitted, stripe_connect_checked_at'

class DonationError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

export async function handleDonationAction(req, res, deps) {
  const body = req.body || {}
  try {
    if (req.method !== 'POST') throw new DonationError(405, 'Method not allowed')
    const origin = safeOrigin(req.headers?.origin)
    const out = PUBLIC.has(body.action)
      ? await publicAction(body, origin, deps)
      : await adminAction(body, origin, await adminFor(req, body, deps), deps)
    return res.status(200).json(out)
  } catch (err) {
    if (err instanceof DonationError) return res.status(err.status).json({ error: err.message })
    const msg = err?.type?.startsWith?.('Stripe') ? err.message : 'Something went wrong. Try again in a moment.'
    console.error('donations:', body.action, err?.type || '', err?.code || '', err?.message || err)
    return res.status(err?.statusCode && err.statusCode < 500 ? 400 : 502).json({ error: msg })
  }
}

async function adminFor(req, body, { admin, anon }) {
  const token = (req.headers?.authorization || '').replace(/^Bearer /, '')
  if (!token) throw new DonationError(401, 'Sign in again to do that.')
  const { data: { user } = {}, error } = await anon.auth.getUser(token)
  if (error || !user) throw new DonationError(401, 'Sign in again to do that.')
  const { data: profile } = await admin.from('user_profiles').select('org_id, role, email').eq('id', user.id).maybeSingle()
  if (!profile || !body.org_id || profile.org_id !== body.org_id) throw new DonationError(403, 'You do not have access to this organisation.')
  if (!['owner', 'admin'].includes(profile.role)) throw new DonationError(403, 'Only organisation admins can manage online giving.')
  return { user, profile }
}

async function loadOrg(admin, id) {
  const { data, error } = await admin.from('organisations').select(ORG_COLS).eq('id', id).maybeSingle()
  if (error || !data) throw new DonationError(404, 'Organisation not found.')
  return data
}

async function pageForSlug(admin, slug) {
  const { data, error } = await admin.rpc('get_public_donation_page', { p_slug: slug || '' })
  if (error || !data) throw new DonationError(404, 'This donation page is not available.')
  const { data: link } = await admin.from('fundraising_payment_links')
    .select('campaign_id, org_id').eq('slug', data.slug).maybeSingle()
  if (!link) throw new DonationError(404, 'This donation page is not available.')
  return { page: data, campaignId: link.campaign_id, orgId: link.org_id }
}

// ---------------------------------------------------------------- public

async function publicAction(body, origin, deps) {
  const { admin, stripe, mode } = deps
  if (body.action === 'donation_status') {
    if (!stripe) return { status: 'open' }
    const { data: row } = await admin.from('donation_checkouts').select('*').eq('checkout_session_id', body.checkout_session_id || '').maybeSingle()
    if (!row) return { status: 'open' }
    if (row.status === 'paid') return { status: 'paid' }
    const result = await settleCheckout(row, deps)
    return { status: result }
  }

  // donation_checkout
  const { page, campaignId, orgId } = await pageForSlug(admin, body.slug)
  if (!page.card_available) throw new DonationError(409, 'Card giving is not available for this campaign. The bank-transfer details on the page still work.')
  if (!stripe) throw new DonationError(503, 'Card giving is not switched on yet. Please use the bank-transfer details.')
  const org = await loadOrg(admin, orgId)
  const account = storedAccount(org, mode)
  if (!account) throw new DonationError(409, 'Card giving is not available right now.')

  const amountPence = toPence(body.amount)
  const amountProblem = validateDonationAmount(amountPence)
  if (amountProblem) throw new DonationError(400, amountProblem)
  const payload = cleanDonorPayload(body.donor || {})
  const payloadProblem = donorPayloadProblem(payload)
  if (payloadProblem) throw new DonationError(400, payloadProblem)

  const { data: campaign } = await admin.from('fundraising_campaigns').select('id, name').eq('id', campaignId).maybeSingle()
  const { params, idempotencyKey } = donationCheckoutParams({
    campaign, org, amountPence, slug: page.slug, origin, nowSeconds: Math.floor(Date.now() / 1000), email: payload.email,
  })
  const session = await stripe.checkout.sessions.create(params, { stripeAccount: account, idempotencyKey })
  await admin.from('donation_checkouts').upsert({
    org_id: org.id, campaign_id: campaignId, stripe_account_id: account, livemode: mode === 'live',
    checkout_session_id: session.id, amount: fromPence(amountPence), donor_payload: payload,
  }, { onConflict: 'checkout_session_id', ignoreDuplicates: true })
  return { url: session.url, declaration_complete: declarationComplete(payload) }
}

// ---------------------------------------------------------------- recording

async function feeForPaymentIntent(stripe, account, paymentIntentId) {
  try {
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge.balance_transaction'] }, { stripeAccount: account })
    const bt = pi.latest_charge?.balance_transaction
    return bt ? fromPence(bt.fee) : 0
  } catch (err) {
    console.error('donations: fee lookup', paymentIntentId, err?.message)
    return 0
  }
}

export async function settleCheckout(row, deps) {
  const { admin, stripe } = deps
  let session
  try {
    session = await stripe.checkout.sessions.retrieve(row.checkout_session_id, {}, { stripeAccount: row.stripe_account_id })
  } catch (err) {
    if (Date.now() - new Date(row.created_at).getTime() > 86400000) {
      await admin.from('donation_checkouts').update({ status: 'expired', completed_at: new Date().toISOString() }).eq('id', row.id).eq('status', 'open')
      return 'expired'
    }
    console.error('donations: checking', row.checkout_session_id, err?.message)
    return 'open'
  }
  const outcome = checkoutOutcome(session)
  if (outcome === 'paid') {
    const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id
    const fee = pi ? await feeForPaymentIntent(stripe, row.stripe_account_id, pi) : 0
    await recordPaid(row, pi, fromPence(session.amount_total), fee, deps)
    return 'paid'
  }
  if (outcome === 'expired') {
    await admin.from('donation_checkouts').update({ status: 'expired', completed_at: new Date().toISOString() }).eq('id', row.id).eq('status', 'open')
    return 'expired'
  }
  return 'open'
}

export async function recordPaid(row, paymentIntentId, amount, fee, deps) {
  const { admin } = deps
  const { data, error } = await admin.rpc('record_online_donation', {
    p_checkout_session_id: row.checkout_session_id, p_payment_intent_id: paymentIntentId, p_amount: amount, p_fee: fee,
  })
  if (error) {
    console.error('donations: recording', row.checkout_session_id, error.message)
    return null
  }
  if (!data.duplicate) {
    // Scrub the donor address from the checkout row: the declaration snapshot
    // is the lasting record, and the checkout only needs audit shape now.
    const scrubbed = { ...row.donor_payload, address_line1: '', city: '', postcode: '' }
    await admin.from('donation_checkouts').update({ donor_payload: scrubbed }).eq('id', row.id)
    await sendReceipt(data, row, amount, deps)
  }
  return data
}

async function sendReceipt(recorded, row, amount, { admin }) {
  const email = recorded.email || row.donor_payload?.email
  if (!email) return
  try {
    const [{ data: org }, { data: campaign }] = await Promise.all([
      admin.from('organisations').select('name, primary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email, charity_number').eq('id', row.org_id).maybeSingle(),
      admin.from('fundraising_campaigns').select('name, thank_you_message').eq('id', row.campaign_id).maybeSingle(),
    ])
    const mail = donationReceiptEmail({
      orgName: org?.name || 'Your organisation',
      donorName: row.donor_payload?.name,
      amount, campaignName: campaign?.name,
      date: todayInLondon(),
      giftAid: !!row.donor_payload?.gift_aid && recorded.gift_aid_ready,
      charityNumber: org?.charity_number, thankYouMessage: campaign?.thank_you_message,
    })
    const { data: r, error: fnErr } = await admin.functions.invoke('send-volunteer-broadcast', {
      body: {
        recipients: [{ email }],
        subject: mail.subject,
        preheader: `Your donation receipt from ${org?.name || 'us'}`,
        body_html: mail.html,
        prerendered: true,
        org_name: org?.name || 'Your organisation',
        org_color: org?.primary_color,
        org_logo: org?.email_logo_url || org?.logo_url,
        branded: org?.branding_enabled === true,
        org_sender_name: org?.email_sender_name || '',
        org_footer_text: org?.email_footer_text || '',
        ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(org?.contact_email || '') ? { reply_to: org.contact_email } : {}),
      },
    })
    if (!fnErr && (r?.results || [])[0]?.ok === true) {
      // The online receipt carries the thank-you message, so it is also the
      // automatic thank-you; the unthanked queue only holds gifts with no email.
      const sentAt = new Date().toISOString()
      await admin.from('fundraising_donations').update({ receipt_sent_at: sentAt, thank_you_sent_at: sentAt, thank_you_method: 'email' }).eq('id', recorded.donation_id)
    }
  } catch (err) {
    console.error('donations: receipt', recorded.donation_id, err?.message)
  }
}

// ---------------------------------------------------------------- webhook

export async function handleDonationWebhook(event, deps) {
  const { admin, stripe } = deps
  const obj = event.data?.object || {}
  if (event.type === 'checkout.session.completed' && obj.metadata?.launchsession_donation === '1') {
    const { data: row } = await admin.from('donation_checkouts').select('*').eq('checkout_session_id', obj.id).maybeSingle()
    if (!row) return { handled: false }
    if (obj.payment_status === 'paid') {
      const pi = typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id
      const fee = pi ? await feeForPaymentIntent(stripe, row.stripe_account_id, pi) : 0
      await recordPaid(row, pi, fromPence(obj.amount_total), fee, deps)
    }
    return { handled: true }
  }
  if (event.type === 'charge.refunded') {
    const pi = typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id
    const { data: donation } = await admin.from('fundraising_donations').select('id, refunded_amount').eq('provider_payment_id', pi || '').maybeSingle()
    if (!donation) return { handled: false }
    const refundedTotal = fromPence(obj.amount_refunded)
    const delta = Math.round((refundedTotal - Number(donation.refunded_amount || 0)) * 100) / 100
    if (delta > 0) {
      const refundId = obj.refunds?.data?.[0]?.id || null
      await admin.rpc('record_online_refund', { p_donation_id: donation.id, p_amount: delta, p_provider_refund_id: refundId, p_reason: 'Refund recorded by Stripe' })
    }
    return { handled: true }
  }
  if (event.type.startsWith('charge.dispute.')) {
    const pi = typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id
    await admin.rpc('record_online_dispute', { p_payment_intent_id: pi, p_dispute_status: disputeState(obj), p_dispute_id: obj.id })
    return { handled: true }
  }
  if (event.type === 'payout.paid') {
    await reconcilePayout(event.account, obj, deps)
    return { handled: true }
  }
  return { handled: false }
}

async function reconcilePayout(accountId, payout, deps) {
  const { admin, stripe } = deps
  const { data: org } = await admin.from('organisations').select('id').eq('stripe_connect_account_id', accountId).maybeSingle()
  if (!org) return { matched: 0 }
  const txs = await stripe.balanceTransactions.list({ payout: payout.id, limit: 100, expand: ['data.source'] }, { stripeAccount: accountId })
  const piIds = payoutPaymentIntents(txs.data)
  const { data } = await admin.rpc('reconcile_donation_payout', { p_org_id: org.id, p_payout_id: payout.id, p_payment_intent_ids: piIds })
  return data || { matched: 0 }
}

// ---------------------------------------------------------------- admin

async function adminAction(body, origin, { user, profile }, deps) {
  const { admin, stripe, mode } = deps
  const org = await loadOrg(admin, body.org_id)

  if (body.action === 'donation_connect_status') {
    if (!stripe) return { configured: false }
    const accountId = storedAccount(org, mode)
    if (!accountId) return { configured: true, mode, account: null }
    const state = accountState(await stripe.accounts.retrieve(accountId))
    await admin.from('organisations').update({
      stripe_connect_charges_enabled: state.chargesEnabled, stripe_connect_details_submitted: state.detailsSubmitted,
      stripe_connect_checked_at: new Date().toISOString(),
    }).eq('id', org.id)
    await admin.rpc('sync_donation_payment_account', { p_org_id: org.id })
    return { configured: true, mode, account: state }
  }

  if (!stripe) throw new DonationError(503, 'Stripe is not configured on this deployment yet.')

  if (body.action === 'donation_connect_start') {
    if (await orgIsReadOnly(admin, org.id, user.id)) throw new DonationError(403, READ_ONLY_MESSAGE)
    let accountId = storedAccount(org, mode)
    if (!accountId) {
      const account = await stripe.accounts.create(accountParams(org, profile.email || user.email), {
        idempotencyKey: `ls-connect:${org.id}:${mode}:${org.stripe_connect_checked_at || 'never'}:${Math.floor(Date.now() / 600000)}`,
      })
      accountId = account.id
      await admin.from('organisations').update({
        stripe_connect_account_id: account.id, stripe_connect_livemode: !!account.livemode,
        stripe_connect_charges_enabled: !!account.charges_enabled, stripe_connect_details_submitted: !!account.details_submitted,
        stripe_connect_checked_at: new Date().toISOString(),
      }).eq('id', org.id)
      await admin.rpc('sync_donation_payment_account', { p_org_id: org.id })
    }
    const link = await stripe.accountLinks.create({
      account: accountId, type: 'account_onboarding',
      return_url: `${origin}/?tab=fundraising&stripe=return`,
      refresh_url: `${origin}/?tab=fundraising&stripe=refresh`,
    })
    return { url: link.url }
  }

  const account = storedAccount(org, mode)
  if (!account) throw new DonationError(409, 'Connect Stripe before managing online giving.')

  if (body.action === 'donation_refund') {
    if (await orgIsReadOnly(admin, org.id, user.id)) throw new DonationError(403, READ_ONLY_MESSAGE)
    const { data: donation } = await admin.from('fundraising_donations')
      .select('id, provider_payment_id, amount, refunded_amount, source').eq('id', body.donation_id || '').eq('org_id', org.id).maybeSingle()
    if (!donation || donation.source !== 'online' || !donation.provider_payment_id) throw new DonationError(404, 'That online donation was not found.')
    const amountPence = body.amount ? toPence(body.amount) : null
    const refund = await stripe.refunds.create(
      { payment_intent: donation.provider_payment_id, ...(amountPence ? { amount: amountPence } : {}) },
      { stripeAccount: account, idempotencyKey: `ls-donation-refund:${donation.id}:${amountPence || 'full'}:${donation.refunded_amount}` },
    )
    const { data, error } = await admin.rpc('record_online_refund', {
      p_donation_id: donation.id, p_amount: fromPence(refund.amount), p_provider_refund_id: refund.id,
      p_actor: user.id, p_reason: body.reason || 'Refund issued from LaunchSession',
    })
    if (error) throw new DonationError(502, 'Stripe refunded the gift but recording it failed. Reconcile online giving to catch up.')
    return { refunded: data }
  }

  if (body.action === 'donation_reconcile') {
    const { data: open } = await admin.from('donation_checkouts').select('*').eq('org_id', org.id).eq('status', 'open').limit(50)
    let recorded = 0
    for (const row of open || []) {
      if (await settleCheckout(row, deps) === 'paid') recorded += 1
    }
    // Dispute sync for gifts still awaiting payout.
    const { data: awaiting } = await admin.from('fundraising_donations')
      .select('id, provider_payment_id').eq('org_id', org.id).eq('source', 'online').eq('payout_status', 'awaiting_payout').limit(50)
    for (const d of awaiting || []) {
      try {
        const pi = await stripe.paymentIntents.retrieve(d.provider_payment_id, { expand: ['latest_charge'] }, { stripeAccount: account })
        const charge = pi.latest_charge
        if (charge?.disputed) {
          await admin.rpc('record_online_dispute', { p_payment_intent_id: d.provider_payment_id, p_dispute_status: 'open', p_dispute_id: null })
        }
      } catch (err) { console.error('donations: dispute sync', d.id, err?.message) }
    }
    const payouts = await stripe.payouts.list({ limit: 10 }, { stripeAccount: account })
    let matched = 0
    for (const payout of payouts.data.filter(p => p.status === 'paid')) {
      const result = await reconcilePayout(account, payout, deps)
      matched += result.matched || 0
    }
    return { recorded, payout_matched: matched }
  }

  if (body.action === 'donation_payouts') {
    const payouts = await stripe.payouts.list({ limit: 10 }, { stripeAccount: account })
    const { data: awaiting } = await admin.from('fundraising_donations')
      .select('id, donor_name, amount, net_amount, donation_date, provider_payment_id')
      .eq('org_id', org.id).eq('source', 'online').eq('payout_status', 'awaiting_payout')
      .order('donation_date', { ascending: false }).limit(100)
    return {
      payouts: payouts.data.map(p => ({ id: p.id, amount: fromPence(p.amount), status: p.status, arrival_date: p.arrival_date ? dayInLondon(p.arrival_date * 1000) : null })),
      awaiting: awaiting || [],
    }
  }

  throw new DonationError(400, 'Unknown action.')
}
