// Who counts as our own server, and which key a function uses itself.
//
// verify_jwt cannot answer the first part: it also lets in the public key,
// which is in every browser. So a function that sends email, or reads the
// database with full rights for its caller, asks isServer() first. Only a
// Supabase secret key will do.

const fromDeno = name => Deno.env.get(name)

// SUPABASE_SECRET_KEYS is a JSON object of name -> key.
function secretKeys(env) {
  try { return JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}') || {} } catch { return {} }
}

// Compares every character, so the time taken says nothing about the key.
function sameText(a, b) {
  let diff = a.length ^ b.length
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length)
  return diff === 0
}

function roleOf(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4))).role
  } catch { return null }
}

export async function isServer(req, { env = fromDeno, fetch: ask = fetch } = {}) {
  const given = [
    (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim(),
    (req.headers.get('apikey') || '').trim(),
  ].filter(Boolean)
  const keys = Object.values(secretKeys(env)).filter(key => typeof key === 'string' && key)
  if (given.some(value => keys.some(key => sameText(value, key)))) return true

  // The older service_role key counts only while Supabase itself still takes
  // it, so turning it off in the dashboard turns it off here as well.
  const older = given.find(value => roleOf(value) === 'service_role')
  if (!older) return false
  try {
    const res = await ask(`${env('SUPABASE_URL')}/auth/v1/settings`, { headers: { apikey: older } })
    return res.ok
  } catch { return false }
}

// The key for a function's own database calls.
export function databaseKey(env = fromDeno) {
  const keys = secretKeys(env)
  return keys.default || Object.values(keys)[0] || env('SUPABASE_SERVICE_ROLE_KEY')
}
