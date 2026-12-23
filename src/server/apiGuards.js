import { timingSafeEqual } from 'crypto'
import { createClient } from '@supabase/supabase-js'

// Shared guards for the api/ routes.
//
// Why this exists (security quick-check, 10 Dec 2026): several routes
// enforced role and org but skipped the checks RLS would have applied --
// profile status and per-module edit level -- because they run with the
// service key, which bypasses RLS entirely. The database already knows
// the right answer (module_can_edit / module_can_view / my_module_access
// are the exact predicates the policies call), so the routes ask it with
// the caller's own JWT instead of re-implementing precedence rules.

/** Constant-time string comparison for shared secrets. Length mismatch
 * returns false without throwing (timingSafeEqual requires equal
 * lengths); the length itself is not secret-dependent in any useful way
 * over a network, but the byte comparison must not short-circuit. */
export function secretEquals(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** A Supabase client that acts as the signed-in caller, so RPCs and
 * policies see auth.uid() exactly as the browser would. */
export function userScopedClient(url, anonKey, authHeader) {
  return createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * The database's own gate for a member: two-step (aal2) where it is
 * required, approval, and an unexpired support grant. Every RLS policy
 * applies it through the RESTRICTIVE member_access policy, but the routes
 * here use the service key, which skips RLS -- so without this a
 * password-only owner (two-step required since 14 Dec 2026) or a pending
 * invitee could still import children, email parents or open billing
 * through the API. Asked with the caller's own JWT, so the aal claim in
 * that token is what counts. Fails closed: any error means no.
 */
export async function memberAccessOk(token) {
  const url = process.env.REACT_APP_SUPABASE_URL
  const anonKey = process.env.REACT_APP_SUPABASE_ANON_KEY
  if (!url || !anonKey || !token) return false
  const { data, error } = await userScopedClient(url, anonKey, `Bearer ${token}`).rpc('member_access_ok')
  return !error && data === true
}

export const MEMBER_ACCESS_REFUSED = {
  error: 'Please finish signing in with your two-step code (or wait for your account to be approved), then try again.',
  code: 'MEMBER_ACCESS',
}

/** Only an active profile may act. A pending_invite or suspended profile
 * can hold a valid JWT (invites create the auth row early), so role
 * alone is not enough. */
export function isActiveProfile(profile) {
  return !!profile && profile.status === 'active'
}

/** The same edit predicate the RLS policies call, evaluated for the
 * caller. Fails closed: any RPC error means no. */
export async function moduleCanEdit(userClient, moduleKey) {
  const { data, error } = await userClient.rpc('module_can_edit', { p_module: moduleKey })
  return !error && data === true
}

export async function moduleCanView(userClient, moduleKey) {
  const { data, error } = await userClient.rpc('module_can_view', { p_module: moduleKey })
  return !error && data === true
}

/** The caller's effective level for every module ({} on failure). */
export async function myModuleLevels(userClient) {
  const { data, error } = await userClient.rpc('my_module_access')
  return error ? {} : (data || {})
}

/**
 * Whether this person may see personal details (names included), mirroring
 * canSee() in src/lib/sensitiveFields.js: owners/admins always; otherwise
 * the personal_details level decides, with a missing level read as closed
 * for staff and open for everyone else -- the database's own standard.
 */
export function canSeePersonalDetails(profile, levels) {
  if (!profile) return false
  if (profile.role === 'owner' || profile.role === 'admin') return true
  const level = levels?.personal_details
  if (level) return level !== 'none'
  return profile.role !== 'staff'
}

const RETURN_HOSTS = ['app.launchsession.co.uk', 'launchsession.co.uk', 'www.launchsession.co.uk']

/**
 * Stripe success/cancel/return URLs: only our own hosts, or the exact
 * origin the request came from (preview deployments). Anything else --
 * a client-supplied https://evil.example -- falls back to the safe
 * default instead of becoming an open redirect off a payment flow.
 */
export function allowedReturnUrl(candidate, fallback, requestOrigin) {
  if (typeof candidate !== 'string' || !candidate) return fallback
  let url
  try { url = new URL(candidate) } catch { return fallback }
  if (url.protocol !== 'https:') return fallback
  if (RETURN_HOSTS.includes(url.hostname)) return url.toString()
  // Preview deployments live on *.vercel.app; the request's own origin
  // may be reused only there, so a forged Origin header cannot turn
  // into an arbitrary redirect base.
  if (requestOrigin && url.hostname.endsWith('.vercel.app')) {
    try {
      const origin = new URL(requestOrigin)
      if (origin.protocol === 'https:' && url.hostname === origin.hostname) return url.toString()
    } catch { /* fall through */ }
  }
  return fallback
}

/**
 * Send a generic error to the client and keep the detail in the server
 * log, where it belongs. Raw Postgres/Stripe messages in responses hand
 * an attacker table and constraint names for free.
 */
export function safeError(res, status, publicMessage, err, context) {
  if (err) console.error(`${context || 'api'}:`, err)
  return res.status(status).json({ error: publicMessage })
}
