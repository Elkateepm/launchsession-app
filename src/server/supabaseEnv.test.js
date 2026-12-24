import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { supabaseEnv } from './supabaseEnv.js'
import { SUPABASE_PUBLISHABLE_KEY } from '../lib/supabaseConfig.js'

const { FOR_BROWSERS, secretsIn } = require('../../scripts/bundle-secrets.cjs')

const root = join(__dirname, '../..')
const filesIn = (dir, wanted) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? filesIn(`${dir}/${entry.name}`, wanted) : wanted.test(entry.name) && !entry.name.includes('.test.') ? [`${dir}/${entry.name}`] : [])
const read = file => readFileSync(join(root, file), 'utf8')
const SCRIPT = /\.(js|jsx|mjs|cjs|ts)$/

describe('supabaseEnv', () => {
  const saved = { ...process.env }
  afterEach(() => { process.env = { ...saved } })

  test('uses the new secret key, and the older name only until that is set', () => {
    delete process.env.SUPABASE_SECRET_KEY
    delete process.env.REACT_APP_SUPABASE_SERVICE_KEY
    expect(supabaseEnv().secretKey).toBe('')
    process.env.REACT_APP_SUPABASE_SERVICE_KEY = 'older'
    expect(supabaseEnv().secretKey).toBe('older')
    process.env.SUPABASE_SECRET_KEY = 'newer'
    expect(supabaseEnv().secretKey).toBe('newer')
  })

  test('the public key is the publishable one, whatever the settings say', () => {
    process.env.REACT_APP_SUPABASE_ANON_KEY = 'older'
    expect(supabaseEnv().publicKey).toBe(SUPABASE_PUBLISHABLE_KEY)
    expect(SUPABASE_PUBLISHABLE_KEY).toMatch(/^sb_publishable_/)
  })
})

describe('keys stay where they belong', () => {
  test('API routes get their Supabase keys from supabaseEnv only', () => {
    const others = [...filesIn('api', SCRIPT), ...filesIn('src/server', SCRIPT)].filter(file => file !== 'src/server/supabaseEnv.js')
    expect(others.length).toBeGreaterThan(20)
    const code = file => read(file).replace(/^\s*(\/\/|\*).*$/gm, '')
    expect(others.filter(file => /SUPABASE_\w*KEY/.test(code(file)))).toEqual([])
  })

  test('browser code reads only the public settings, one at a time', () => {
    const browser = filesIn('src', SCRIPT).filter(file => !file.startsWith('src/server/'))
    const reads = browser.flatMap(file => [...read(file).matchAll(/process\.env(?:\.(\w+))?/g)].map(([, name]) => `${file}: ${name}`))
    expect(reads.filter(line => ![...FOR_BROWSERS, 'NODE_ENV'].includes(line.split(': ')[1]))).toEqual([])
  })

  test('no key but the publishable one is written into the code', () => {
    const all = ['api', 'src', 'scripts', 'supabase/functions'].flatMap(dir => filesIn(dir, SCRIPT)).concat(filesIn('public', /\.(html|js)$/))
    expect(all.filter(file => /eyJ[\w-]{8,}\.eyJ[\w-]{8,}\./.test(read(file)) || secretsIn(read(file)).length)).toEqual([])
  })
})

describe('the check on the built files', () => {
  const token = role => ['{"alg":"HS256"}', JSON.stringify({ role }), 'a made-up signature'].map(part => Buffer.from(part).toString('base64url')).join('.')
  const long = 'x'.repeat(30)

  test.each([
    ['a Supabase service_role key', token('service_role')],
    ['a Supabase secret key', `sb_secret_${long}`],
    ['a Stripe secret key', `sk_${'live'}_${long}`],
    ['a webhook signing secret', `whsec_${long}`],
    ['an Anthropic key', `sk-ant-${long}`],
    ['a Resend key', `re_${long}_${long}`],
    ['a private key', `-----BEGIN PRIVATE KEY-----\n${long}`],
  ])('finds %s and does not repeat it', (kind, secret) => {
    const found = secretsIn(`const a={k:"${secret}"}`)
    expect(found).toEqual([kind])
    expect(found.join()).not.toContain(secret)
  })

  test('finds any other secret from the build settings by its value', () => {
    expect(secretsIn('a="made-up-value-of-no-known-shape"', { DB_EVENT_SECRET: 'made-up-value-of-no-known-shape' })).toEqual(['the value of DB_EVENT_SECRET'])
  })

  test('leaves public keys alone', () => {
    const settings = { REACT_APP_VAPID_PUBLIC_KEY: 'made-up-public-push-key', REACT_APP_TURNSTILE_SITE_KEY: 'made-up-public-site-key', EMPTY_KEY: '' }
    expect(secretsIn(`${SUPABASE_PUBLISHABLE_KEY} ${token('anon')} made-up-public-push-key made-up-public-site-key`, settings)).toEqual([])
  })
})
