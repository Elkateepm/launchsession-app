import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { isServer, databaseKey } from './serverCaller.mjs'

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const jwt = role => `${b64({ alg: 'HS256' })}.${b64({ role })}.signature`
const SECRETS = { default: 'sb_secret_made_up_default', console: 'sb_secret_made_up_console' }
const envOf = values => name => values[name]
const env = envOf({ SUPABASE_URL: 'https://project.test', SUPABASE_SECRET_KEYS: JSON.stringify(SECRETS), SUPABASE_SERVICE_ROLE_KEY: jwt('service_role') })

// `takes` is whether Supabase still accepts the older key.
const ask = (headers, { takes = true, using = env } = {}) => {
  const calls = []
  const fetch = async (url, options) => { calls.push({ url, ...options }); return new Response('{}', { status: takes ? 200 : 401 }) }
  return isServer(new Request('https://function.test', { method: 'POST', headers }), { env: using, fetch }).then(ok => ({ ok, calls }))
}

test('any of our secret keys is let in, on either header, without asking anyone', async () => {
  for (const key of Object.values(SECRETS)) {
    for (const headers of [{ apikey: key }, { Authorization: `Bearer ${key}` }, { apikey: key, Authorization: `Bearer ${key}` }]) {
      const { ok, calls } = await ask(headers)
      assert.equal(ok, true)
      assert.equal(calls.length, 0)
    }
  }
})

test('the public key, a signed-in person and a stranger are refused', async () => {
  for (const headers of [
    {},
    { apikey: 'sb_publishable_made_up' },
    { apikey: 'sb_publishable_made_up', Authorization: 'Bearer sb_publishable_made_up' },
    { apikey: 'sb_publishable_made_up', Authorization: `Bearer ${jwt('authenticated')}` },
    { apikey: jwt('anon'), Authorization: `Bearer ${jwt('anon')}` },
    { apikey: 'sb_secret_made_up_defaul' },
    { apikey: 'sb_secret_made_up_default_and_more' },
    { Authorization: 'Bearer not-a-token' },
    { Authorization: 'Bearer a.!!!.c' },
  ]) {
    const { ok, calls } = await ask(headers)
    assert.equal(ok, false, JSON.stringify(headers))
    assert.equal(calls.length, 0)
  }
})

test('the older service_role key works only while Supabase still takes it', async () => {
  const headers = { apikey: jwt('service_role'), Authorization: `Bearer ${jwt('service_role')}` }
  const on = await ask(headers)
  assert.equal(on.ok, true)
  assert.equal(on.calls[0].url, 'https://project.test/auth/v1/settings')
  assert.equal(on.calls[0].headers.apikey, jwt('service_role'))
  assert.equal((await ask(headers, { takes: false })).ok, false)
})

test('a forged service_role token is refused', async () => {
  assert.equal((await ask({ apikey: 'sb_publishable_made_up', Authorization: `Bearer ${jwt('service_role')}` }, { takes: false })).ok, false)
})

test('if Supabase cannot be asked, the answer is no', async () => {
  const request = new Request('https://function.test', { headers: { apikey: jwt('service_role') } })
  assert.equal(await isServer(request, { env, fetch: async () => { throw new Error('offline') } }), false)
})

test('missing or broken settings let nobody in', async () => {
  for (const SUPABASE_SECRET_KEYS of [undefined, '', '{}', 'null', 'not json', '{"default":""}']) {
    const { ok } = await ask({ apikey: '', Authorization: 'Bearer ' }, { using: envOf({ SUPABASE_URL: 'https://project.test', SUPABASE_SECRET_KEYS }) })
    assert.equal(ok, false)
  }
})

test('database calls use the new key, and the older one only when there is no new one', () => {
  assert.equal(databaseKey(env), SECRETS.default)
  assert.equal(databaseKey(envOf({ SUPABASE_SECRET_KEYS: '{"other":"sb_secret_other"}', SUPABASE_SERVICE_ROLE_KEY: 'older' })), 'sb_secret_other')
  assert.equal(databaseKey(envOf({ SUPABASE_SERVICE_ROLE_KEY: 'older' })), 'older')
  assert.equal(databaseKey(envOf({ SUPABASE_SECRET_KEYS: 'not json', SUPABASE_SERVICE_ROLE_KEY: 'older' })), 'older')
})

// Functions a browser calls. Each does its own checking.
const PUBLIC = ['send-password-reset-email', 'send-push', 'send-volunteer-verification']

test('every other function asks isServer first, and none reads the older key itself', () => {
  const root = new URL('../', import.meta.url)
  const names = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && d.name !== '_shared').map(d => d.name)
  assert.ok(names.length > 10)
  for (const name of names) {
    assert.ok(existsSync(new URL(`${name}/index.ts`, root)), `${name} has no source here`)
    const source = readdirSync(new URL(`${name}/`, root)).filter(f => /\.(ts|js|mjs)$/.test(f) && !f.includes('.test.'))
      .map(f => readFileSync(new URL(`${name}/${f}`, root), 'utf8')).join('\n')
    assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/, name)
    if (!PUBLIC.includes(name)) assert.match(source, /if \(!await isServer\(req\)\)/, name)
  }
})
