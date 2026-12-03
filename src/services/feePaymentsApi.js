// Calls to the server for pay links and Stripe (src/server/feePayments.js,
// reached through api/create-checkout-session.js). No Stripe code runs in the
// browser; this only posts an action and reads back JSON.

import { supabase } from '../lib/supabase'

const ENDPOINT = '/api/create-checkout-session'

async function post(body, { signedIn }) {
  const headers = { 'Content-Type': 'application/json' }
  if (signedIn) {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (token) headers.Authorization = `Bearer ${token}`
  }
  let res
  try {
    res = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify(body) })
  } catch {
    return { error: 'No connection. Check your signal and try again.' }
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) return { error: json.error || 'Something went wrong. Try again in a moment.' }
  return { data: json }
}

export const stripeStatus = orgId => post({ action: 'connect_status', org_id: orgId }, { signedIn: true })
export const stripeStart = orgId => post({ action: 'connect_start', org_id: orgId }, { signedIn: true })
export const stripeForget = orgId => post({ action: 'connect_forget', org_id: orgId }, { signedIn: true })
export const reconcileFees = orgId => post({ action: 'fees_reconcile', org_id: orgId }, { signedIn: true })

export const feeInfo = (token, cs) => post({ action: 'fee_info', token, cs: cs || undefined }, { signedIn: false })
export const feeCheckout = token => post({ action: 'fee_checkout', token }, { signedIn: false })
