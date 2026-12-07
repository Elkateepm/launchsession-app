// Pure rules for online donations: checkout parameters, donor payload
// validation and payout matching. Shared by the server handler and tests.
// Money moves as direct charges on the organisation's own Stripe account,
// exactly like fee payments — LaunchSession never holds the funds.

import { checkoutSlot, MIN_CARD_PENCE, toPence, fromPence } from './feePay.js'

export { MIN_CARD_PENCE, toPence, fromPence }
export const MAX_DONATION_PENCE = 1000000 // £10,000 per gift; larger gifts belong in a conversation

export function validateDonationAmount(amountPence) {
  if (!Number.isInteger(amountPence) || amountPence < MIN_CARD_PENCE) return 'Donations by card start at £1.'
  if (amountPence > MAX_DONATION_PENCE) return 'For gifts over £10,000, please contact the organisation directly.'
  return ''
}

// The donor payload is stored on the checkout row (service-only) until the
// gift is recorded, then address fields are scrubbed — the declaration
// snapshot in gift_aid_declarations is the lasting record.
export function cleanDonorPayload(body = {}) {
  const str = (v, max = 200) => String(v || '').trim().slice(0, max)
  const anonymous = !!body.anonymous
  const giftAid = !!body.gift_aid && !anonymous
  return {
    name: anonymous ? '' : str(body.name, 120),
    email: str(body.email, 200).toLowerCase(),
    anonymous,
    gift_aid: giftAid,
    tax_confirmed: giftAid && !!body.tax_confirmed,
    use_saved_declaration: giftAid && !!body.use_saved_declaration,
    scope: ['this_gift', 'present_future', 'past_future'].includes(body.scope) ? body.scope : 'present_future',
    address_line1: str(body.address_line1, 200),
    city: str(body.city, 100),
    postcode: str(body.postcode, 20).toUpperCase(),
    country: str(body.country, 60) || 'GB',
    marketing_opt_in: !!body.marketing_opt_in,
    message: str(body.message, 500),
    wording_version: str(body.wording_version, 20) || '2026-12',
  }
}

export function donorPayloadProblem(payload) {
  if (!payload.anonymous && !payload.name) return 'Please add your name, or choose to give anonymously.'
  if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) return 'That email address does not look right.'
  // Gift Aid never blocks the gift: an incomplete declaration simply means
  // the gift records without a claim, and the charity can ask later.
  return ''
}

export function declarationComplete(payload) {
  if (!payload.gift_aid) return false
  if (payload.use_saved_declaration) return true
  const uk = ['GB', 'UK', 'United Kingdom', ''].includes(payload.country)
  return payload.tax_confirmed && !!payload.address_line1 && (!uk || !!payload.postcode) && !!payload.name
}

export function donationCheckoutParams({ campaign, org, amountPence, slug, origin, nowSeconds, email }) {
  const { slot, expiresAt } = checkoutSlot(nowSeconds)
  const name = `Donation to ${campaign.name}`.slice(0, 120)
  const meta = { launchsession_donation: '1', launchsession_org: org.id, launchsession_campaign: campaign.id, launchsession_slug: slug }
  return {
    idempotencyKey: `ls-donation:${campaign.id}:${amountPence}:${slot}:${email || 'anon'}`,
    params: {
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [{ quantity: 1, price_data: { currency: 'gbp', unit_amount: amountPence, product_data: { name } } }],
      customer_email: email || undefined,
      client_reference_id: campaign.id,
      metadata: meta,
      payment_intent_data: { description: `${org.name}: ${name}`.slice(0, 200), metadata: meta },
      expires_at: expiresAt,
      success_url: `${origin}/pay/${slug}?thanks=1&cs={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pay/${slug}`,
    },
  }
}

// Which payment intents belong to a payout, from its balance transactions.
export function payoutPaymentIntents(balanceTransactions = []) {
  const ids = []
  for (const tx of balanceTransactions) {
    const charge = tx.source
    const pi = typeof charge === 'string' ? null : charge?.payment_intent
    if (pi) ids.push(typeof pi === 'string' ? pi : pi.id)
  }
  return [...new Set(ids)]
}

export function disputeState(dispute) {
  if (!dispute) return null
  if (dispute.status === 'won') return 'won'
  if (dispute.status === 'lost') return 'lost'
  if (dispute.status === 'charge_refunded') return 'refunded'
  return 'open'
}
