// Card payments for charges through each organisation's own Stripe account.
// Pure rules shared by the server (server/feePayments.js) and its tests: no
// network, no database.
//
// LaunchSession's Stripe account is the platform. An organisation connects a
// Standard account; every payment is a direct charge on that account (the
// Stripe-Account header), cards only, no platform fee.

export const MIN_CARD_PENCE = 100

/** 'live' | 'test' | null from a secret or restricted key. */
export function keyMode(key) {
  const m = /^(sk|rk)_(test|live)_/.exec(key || '')
  return m ? m[2] : null
}

export function toPence(amount) {
  // toFixed first: 1.005 * 100 is 100.4999… in floating point.
  return Math.round(Number(((Number(amount) || 0) * 100).toFixed(4)))
}

export function fromPence(p) {
  return Math.round(Number(p) || 0) / 100
}

/**
 * Where to send people back to. Only our own hosts (and local development);
 * anything else gets the app's address, so nobody can make a Checkout page
 * that returns a family to a look-alike site.
 */
export function safeOrigin(origin, fallback = 'https://app.launchsession.co.uk') {
  try {
    const u = new URL(origin)
    const host = u.hostname.toLowerCase()
    const ours = host === 'launchsession.co.uk' || host.endsWith('.launchsession.co.uk')
    // Preview deployments carry the team's suffix, which nobody else can claim.
    const preview = u.protocol === 'https:' && /^launchsession-[a-z0-9-]+-moe-elkateep-s-projects\.vercel\.app$/.test(host)
    const local = host === 'localhost' || host === '127.0.0.1'
    if ((ours && u.protocol === 'https:') || preview || local) return u.origin
  } catch { /* fall through */ }
  return fallback
}

/** What the Payments tab is told about the connected account. */
export function accountState(a) {
  if (!a) return null
  return {
    id: a.id,
    name: a.settings?.dashboard?.display_name || a.business_profile?.name || '',
    email: a.email || '',
    detailsSubmitted: !!a.details_submitted,
    chargesEnabled: !!a.charges_enabled,
    payoutsEnabled: !!a.payouts_enabled,
    due: (a.requirements?.currently_due || []).length,
    livemode: a.livemode === undefined ? null : !!a.livemode,
  }
}

/** The stored account counts only in the mode the server's key is in. */
export function storedAccount(org, mode) {
  if (!org?.stripe_connect_account_id || !mode) return null
  if (org.stripe_connect_livemode != null && org.stripe_connect_livemode !== (mode === 'live')) return null
  return org.stripe_connect_account_id
}

/** Turns a Checkout session into what happened: paid | open | expired. */
export function checkoutOutcome(session) {
  if (!session) return 'open'
  if (session.status === 'complete' && session.payment_status === 'paid') return 'paid'
  if (session.status === 'expired') return 'expired'
  return 'open'
}

/**
 * Checkout sessions are grouped into half-hour slots and expire with them
 * (Stripe's minimum lifetime is 30 minutes). Pressing Pay twice gives the same
 * page; the amount is in the key, so a changed balance makes a new one.
 */
export function checkoutSlot(nowSeconds) {
  const slot = Math.ceil(nowSeconds / 1800) * 1800
  return { slot, expiresAt: slot + 2100 }
}

export function checkoutParams({ charge, org, childFirstName, amountPence, token, origin, nowSeconds }) {
  const { slot, expiresAt } = checkoutSlot(nowSeconds)
  const name = `${charge.title}${childFirstName ? ` for ${childFirstName}` : ''}`.slice(0, 120)
  const meta = { launchsession_charge: charge.id, launchsession_org: org.id }
  return {
    idempotencyKey: `ls-fee:${charge.id}:${amountPence}:${slot}`,
    params: {
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [{ quantity: 1, price_data: { currency: 'gbp', unit_amount: amountPence, product_data: { name } } }],
      client_reference_id: charge.id,
      metadata: meta,
      payment_intent_data: { description: `${org.name}: ${name}`.slice(0, 200), metadata: meta },
      expires_at: expiresAt,
      success_url: `${origin}/fees/${token}?paid=1&cs={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/fees/${token}`,
    },
  }
}

/** A new Standard account; Stripe's own onboarding asks for everything else. */
export function accountParams(org, userEmail) {
  return {
    type: 'standard',
    country: 'GB',
    email: org.contact_email || userEmail || undefined,
    business_profile: { name: org.name || undefined },
    metadata: { launchsession_org: org.id },
  }
}

/** Only the parts of a charge a family needs to see. First name only. */
export function publicCharge({ charge, child, org, bank, cardsOn, today }) {
  const remaining = Number(charge.remaining) || 0
  const waived = charge.computed_status === 'waived' || charge.status === 'waived'
  return {
    title: charge.title,
    description: charge.description || null,
    childFirstName: child?.first_name || null,
    amount: Number(charge.amount) || 0,
    paid: Number(charge.paid_amount) || 0,
    remaining: waived ? 0 : remaining,
    dueDate: charge.due_date || null,
    status: waived ? 'waived' : remaining <= 0 ? 'paid' : (charge.due_date && today && charge.due_date < today ? 'overdue' : 'open'),
    org: { name: org.name, logoUrl: org.logo_url || null, primaryColor: org.primary_color || null, secondaryColor: org.secondary_color || null },
    bank: bank && bank.bank_sort_code && bank.bank_account_number ? {
      accountName: bank.bank_account_name, sortCode: bank.bank_sort_code, accountNumber: bank.bank_account_number, hint: bank.bank_reference_hint || null,
    } : null,
    card: !waived && cardsOn && toPence(remaining) >= MIN_CARD_PENCE,
  }
}
