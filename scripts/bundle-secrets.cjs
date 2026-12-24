// What must never be in the files browsers download. Used by build.cjs.
const { readdirSync, readFileSync } = require('node:fs')
const { extname, join } = require('node:path')

// The only REACT_APP_* settings the browser build may see. Both are public.
const FOR_BROWSERS = ['REACT_APP_TURNSTILE_SITE_KEY', 'REACT_APP_VAPID_PUBLIC_KEY']

const SHAPES = [
  ['a Supabase secret key', /sb_secret_[\w-]{16,}/],
  ['a Stripe secret key', /\b[rs]k_(?:live|test)_\w{16,}/],
  ['a webhook signing secret', /\bwhsec_[\w+/=]{16,}/],
  ['an Anthropic key', /\bsk-ant-[\w-]{16,}/],
  ['a Resend key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[\w+/=]{16,}/],
]
const TOKEN = /eyJ[\w-]{8,}\.(eyJ[\w-]{8,})\.[\w-]{8,}/g
const MEDIA = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.mp4', '.webm', '.pdf'])

function roleOf(payload) {
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).role } catch { return null }
}

// Secrets in this build's own settings, for any kind without a shape above.
function secretSettings(env) {
  return Object.entries(env).filter(([name, value]) =>
    /KEY|SECRET|TOKEN|PASSWORD/.test(name) && !/PUBLIC|PUBLISHABLE|ANON|SITE_KEY/.test(name) && String(value).length >= 16)
}

// Says what kind of secret is in `text`, never the secret itself.
function secretsIn(text, env = {}) {
  const found = SHAPES.filter(([, shape]) => shape.test(text)).map(([kind]) => kind)
  if ([...text.matchAll(TOKEN)].some(([, payload]) => roleOf(payload) === 'service_role')) found.push('a Supabase service_role key')
  for (const [name, value] of secretSettings(env)) if (text.includes(value)) found.push(`the value of ${name}`)
  return found
}

function filesWithSecrets(dir, env) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile() && !MEDIA.has(extname(entry.name).toLowerCase()))
    .map(entry => join(entry.parentPath, entry.name))
    .map(file => ({ file, kinds: secretsIn(readFileSync(file, 'utf8'), env) }))
    .filter(({ kinds }) => kinds.length)
}

module.exports = { FOR_BROWSERS, secretsIn, filesWithSecrets }
