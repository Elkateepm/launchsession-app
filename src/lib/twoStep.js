import { supabase } from './supabase'

// Two-step sign-in: a 6-digit code from an authenticator app after the
// password (Supabase Auth MFA, TOTP). The database keeps the rules
// (migration 20261130120000_child_data_security):
//  - anyone who has turned it on sees nothing until this sign-in has had the
//    code (the session's level goes from aal1 to aal2);
//  - organisation owners and admins must turn it on, from the date in
//    security_settings;
//  - a member waiting for approval sees only their own profile.
// The app only decides which screen to show. If it gets that wrong, the
// database still refuses.

export const LATER_KEY = 'ls_twoStepLater'

// Where this sign-in stands. The session's level needs no network; the
// person's status comes from my_two_step(). Either can fail on a weak signal:
// what is known is still used, and nothing at all means no screen.
export async function readTwoStep() {
  const [aalRes, statusRes] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().catch(error => ({ error })),
    supabase.rpc('my_two_step').then(r => r, error => ({ error })),
  ])
  const aal = aalRes?.error ? null : aalRes?.data
  const status = statusRes?.error ? null : statusRes?.data
  if (!aal && !status) return null
  return {
    currentLevel: aal?.currentLevel || null,
    nextLevel: aal?.nextLevel || null,
    required: !!status?.required,
    enforced: !!status?.enforced,
    requiredFrom: status?.required_from || null,
    hasFactor: status ? !!status.has_factor : aal?.nextLevel === 'aal2',
  }
}

// Which screen comes before the hub, if any:
//  'code'           turned on, and this sign-in has not had the code yet
//  'setup'          owner or admin, past the date, not turned on: no way round it
//  'setup-optional' owner or admin before the date: the same screen with Not now
export function twoStepGate(state, { later = false } = {}) {
  if (!state) return null
  if (state.currentLevel === 'aal1' && state.nextLevel === 'aal2') return 'code'
  if (state.required && !state.hasFactor) {
    if (state.enforced) return 'setup'
    return later ? null : 'setup-optional'
  }
  return null
}

export function laterThisVisit() {
  try { return sessionStorage.getItem(LATER_KEY) === '1' } catch { return false }
}

export function setLaterThisVisit() {
  try { sessionStorage.setItem(LATER_KEY, '1') } catch { /* storage blocked: asked again next time */ }
}

// "Monday 7 December"
export function requiredFromLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' })
}

// The QR code comes back as an SVG, sometimes already a data: URL.
export function qrSrc(qr) {
  if (!qr) return ''
  if (qr.startsWith('data:')) return qr
  return `data:image/svg+xml;utf8,${encodeURIComponent(qr)}`
}

// ABCD EFGH IJKL ... is easier to type into an app than one long run.
export function groupKey(secret) {
  return (secret || '').replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')
}

export function cleanCode(value) {
  return (value || '').replace(/\D/g, '').slice(0, 6)
}

// What went wrong, in words.
export function codeError(error) {
  if (!error) return ''
  const code = error.code || ''
  const msg = error.message || ''
  if (code === 'mfa_verification_failed' || /invalid totp|invalid code|verification failed/i.test(msg)) {
    return "That code didn't work. Type the one showing in your app now."
  }
  if (code === 'mfa_challenge_expired' || /expired/i.test(msg)) return 'That took too long. Type the code showing now.'
  if (error.status === 429 || /rate limit|too many/i.test(msg)) return 'Too many tries. Wait a minute, then try again.'
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return "Can't reach LaunchSession. Check your signal and try again."
  return msg || 'Something went wrong. Try again.'
}

// Start setting it up: a new secret, shown as a QR code and a key.
export async function startSetup() {
  // A setup started and left half way leaves an unverified authenticator
  // behind. Clear those first: they clutter, and can block a new one.
  const { data: listed } = await supabase.auth.mfa.listFactors()
  const stale = (listed?.all || []).filter(f => f.factor_type === 'totp' && f.status !== 'verified')
  for (const f of stale) {
    await supabase.auth.mfa.unenroll({ factorId: f.id }).catch(() => {})
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'LaunchSession',
    friendlyName: `Authenticator app ${new Date().toISOString().slice(0, 16)}`,
  })
  if (error) throw error
  return { factorId: data.id, qr: data.totp?.qr_code, secret: data.totp?.secret, uri: data.totp?.uri }
}

// Check a code. On success Supabase raises this sign-in to aal2.
export async function checkCode(factorId, code) {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
  return error || null
}

export async function verifiedFactorId() {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) throw error
  return (data?.totp || []).find(f => f.status === 'verified')?.id || null
}

// Turn it off for yourself (only offered to people who don't need it).
export async function turnOff() {
  const id = await verifiedFactorId()
  if (!id) return null
  const { error } = await supabase.auth.mfa.unenroll({ factorId: id })
  if (error) return error
  // The session still says aal2 until it is renewed; renew it now so the app
  // and the database agree straight away.
  await supabase.auth.refreshSession().catch(() => {})
  return null
}
