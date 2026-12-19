import { createHash } from 'crypto'
import { joinMailingList, joinMailingListFromWebsite, mailingListPopupConfig, mailingListPopupPreflight, originMatchesWebsite, popupOriginAllowed } from './mailingListJoin'

const TOKEN = '3f2b6c1e-8a4d-4f5e-9b7a-1c2d3e4f5a6b'
const confirmRow = { kind: 'confirm', subscriber_id: 's1', email: 'sam@example.org', first_name: 'Sam', confirm_token: TOKEN, org_id: 'o1', org_name: 'Riverside Youth', org_slug: 'riverside' }

function setup({ row = confirmRow, joinError = null } = {}) {
  const req = {
    headers: { host: 'app.launchsession.co.uk', origin: 'https://app.launchsession.co.uk', 'content-type': 'application/json', 'x-vercel-forwarded-for': '192.0.2.10' },
    body: { type: 'mailing_list_join', slug: 'riverside', email: ' Sam@Example.org ', first_name: ' Sam ', consent: true, website: '' },
  }
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
  const rpc = jest.fn((fn) => (fn === 'check_rate_limit'
    ? Promise.resolve({ data: true })
    : Promise.resolve(joinError ? { data: null, error: joinError } : { data: [row], error: null })))
  const org = { name: 'Riverside Youth', primary_color: '#EC5428', logo_url: 'https://cdn.example/logo.png', email_logo_url: null, branding_enabled: true, email_sender_name: 'Riverside', email_footer_text: 'Riverside Youth, Watford', contact_email: 'hello@riverside.example' }
  const from = jest.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: org }) }) }) }))
  const invoke = jest.fn().mockResolvedValue({ data: { results: [{ ok: true }] } })
  const run = () => joinMailingList(req, res, { rpc, from, functions: { invoke } }, 'https://app.launchsession.co.uk/')
  return { req, res, rpc, from, invoke, run }
}

test('a new sign-up is emailed a confirmation link, and nobody else is', async () => {
  const { res, rpc, invoke, run } = setup()
  await run()
  expect(rpc.mock.calls[0][1].p_bucket).toMatch(/^mailing-list-web:ip:[a-f0-9]{64}$/)
  expect(rpc.mock.calls[1][1].p_bucket).toBe('mailing-list-web:all')
  expect(rpc.mock.calls[2]).toEqual(['join_mailing_list', { p_org_slug: 'riverside', p_email: 'Sam@Example.org', p_first_name: 'Sam', p_source: 'sign_up_page' }])
  expect(invoke).toHaveBeenCalledTimes(1)
  const [fn, { body }] = invoke.mock.calls[0]
  expect(fn).toBe('send-volunteer-broadcast')
  // The address comes from the database row, not from the browser.
  expect(body.recipients).toEqual([{ email: 'sam@example.org' }])
  expect(body.subject).toBe("Confirm you'd like news from Riverside Youth")
  expect(body.body_html).toContain(`https://app.launchsession.co.uk/subscribe/riverside/confirm/${TOKEN}`)
  expect(body).toMatchObject({ prerendered: true, branded: true, org_name: 'Riverside Youth', org_color: '#EC5428', org_logo: 'https://cdn.example/logo.png', reply_to: 'hello@riverside.example' })
  expect(res.status).toHaveBeenCalledWith(200)
  expect(res.json).toHaveBeenCalledWith({ success: true })
})

test('recipients, subjects and links sent by the browser are ignored', async () => {
  const { req, invoke, run } = setup()
  Object.assign(req.body, { recipients: [{ email: 'victim@example.org' }], subject: 'override', body_html: '<b>x</b>', confirm_url: 'https://evil.example', reply_to: 'x@evil.example' })
  await run()
  const { body } = invoke.mock.calls[0][1]
  expect(body.recipients).toEqual([{ email: 'sam@example.org' }])
  expect(body.subject).not.toBe('override')
  expect(body.body_html).not.toContain('evil.example')
  expect(body.reply_to).toBe('hello@riverside.example')
})

test('someone already on the list is told so, with no link to click', async () => {
  const { res, invoke, run } = setup({ row: { ...confirmRow, kind: 'already', confirm_token: null } })
  await run()
  const { body } = invoke.mock.calls[0][1]
  expect(body.subject).toBe("You're already on Riverside Youth's mailing list")
  expect(body.body_html).not.toContain('/confirm/')
  expect(res.json).toHaveBeenCalledWith({ success: true })
})

test('nothing is sent when an email went to that address in the last five minutes, and the answer is the same', async () => {
  const { res, invoke, run } = setup({ row: { ...confirmRow, kind: 'none', confirm_token: null } })
  await run()
  expect(invoke).not.toHaveBeenCalled()
  expect(res.status).toHaveBeenCalledWith(200)
  expect(res.json).toHaveBeenCalledWith({ success: true })
})

test.each([
  { website: 'spam' }, { consent: false }, { consent: 'yes' }, { first_name: '   ' }, { first_name: 'Sam <b>' },
  { first_name: 'x'.repeat(81) }, { email: 'bad' }, { email: 'a@example.org,b@example.org' },
  { email: 'a@example.org\r\nBcc:x@example.org' }, { slug: '../admin' }, { slug: '' }, { slug: { $ne: 1 } },
])('turns away invalid sign-ups before anything runs %#', async patch => {
  const { req, res, rpc, invoke, run } = setup()
  Object.assign(req.body, patch)
  await run()
  expect(res.status).toHaveBeenCalledWith(400)
  expect(rpc).not.toHaveBeenCalled()
  expect(invoke).not.toHaveBeenCalled()
})

test.each([{ origin: 'https://other.example' }, { origin: undefined }, { 'content-type': 'text/plain' }])('turns away posts from other sites or not in JSON', async headers => {
  const { req, res, rpc, run } = setup()
  Object.assign(req.headers, headers)
  await run()
  expect(res.status).toHaveBeenCalledWith(403)
  expect(rpc).not.toHaveBeenCalled()
})

test.each([0, 1])('stops at rate limit %i', async index => {
  const { rpc, res, invoke, run } = setup()
  rpc.mockImplementation(() => Promise.resolve({ data: true }))
  if (index) rpc.mockResolvedValueOnce({ data: true })
  rpc.mockResolvedValueOnce({ data: false })
  await run()
  expect(res.status).toHaveBeenCalledWith(429)
  expect(rpc).not.toHaveBeenCalledWith('join_mailing_list', expect.anything())
  expect(invoke).not.toHaveBeenCalled()
})

test('a list that does not exist is a 404', async () => {
  const { res, invoke, run } = setup({ joinError: { message: 'This mailing list is not available.' } })
  await run()
  expect(res.status).toHaveBeenCalledWith(404)
  expect(invoke).not.toHaveBeenCalled()
})

test('the organisation\'s own hourly limit is passed on', async () => {
  const { res, run } = setup({ joinError: { message: 'A lot of people have signed up just now. Please try again in a little while.' } })
  await run()
  expect(res.status).toHaveBeenCalledWith(429)
  expect(res.json).toHaveBeenCalledWith({ error: 'A lot of people have signed up just now. Please try again in a little while.' })
})

test.each([
  [{ error: { message: 'boom' } }],
  [{ data: { results: [{ ok: false }] } }],
])('a failed send says so (%#)', async outcome => {
  const { res, invoke, run } = setup()
  invoke.mockResolvedValueOnce(outcome)
  await run()
  expect(res.status).toHaveBeenCalledWith(502)
})

test('anything unexpected fails closed without detail', async () => {
  const { res, invoke, run } = setup({ joinError: { message: 'relation does not exist' } })
  await run()
  expect(res.status).toHaveBeenCalledWith(503)
  expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('relation')
  expect(invoke).not.toHaveBeenCalled()
})


// ── The pop-up on the organisation's own website ──────────────────────────

const popupSettings = { enabled: true, delay_seconds: 12, scroll_percent: 50, quiet_days: 30, website_origin: 'https://www.riverside.example' }
const popupOrgRow = { id: 'o1', name: 'Riverside Youth', slug: 'riverside', status: 'active', primary_color: '#EC5428', secondary_color: '#16110E', logo_url: 'https://cdn.example/logo.png', privacy_url: null }

function popupSetup({ settings = popupSettings, orgRow = popupOrgRow } = {}) {
  const headers = {}
  const res = {
    status: jest.fn().mockReturnThis(), json: jest.fn(), end: jest.fn(),
    setHeader: jest.fn((k, v) => { headers[k] = v }),
  }
  const rpc = jest.fn((fn) => (fn === 'check_rate_limit'
    ? Promise.resolve({ data: true })
    : Promise.resolve({ data: [{ ...confirmRow, first_name: null }], error: null })))
  const from = jest.fn((table) => ({
    select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({
      data: table === 'mailing_list_popup_settings' ? settings
        : table === 'organisations' && orgRow && orgRow.email_sender_name === undefined && settings !== 'email-org' ? orgRow
        : { name: 'Riverside Youth', primary_color: '#EC5428', logo_url: null, email_logo_url: null, branding_enabled: true, email_sender_name: '', email_footer_text: '', contact_email: '' },
    }) }) }),
  }))
  const invoke = jest.fn().mockResolvedValue({ data: { results: [{ ok: true }] } })
  const client = { rpc, from, functions: { invoke } }
  const joinReq = (origin = 'https://riverside.example') => ({
    headers: { origin, 'content-type': 'application/json', 'x-vercel-forwarded-for': '192.0.2.10' },
    body: { type: 'mailing_list_popup_join', slug: 'riverside', email: 'sam@example.org', consent: true, website: '' },
  })
  return { res, headers, rpc, from, invoke, client, joinReq }
}

test('the pop-up config carries the brand and triggers, to the named website only', async () => {
  const { res, headers, client } = popupSetup()
  await mailingListPopupConfig(
    { headers: { origin: 'https://riverside.example' }, query: { slug: 'riverside' } }, res, client)
  expect(headers['Access-Control-Allow-Origin']).toBe('https://riverside.example')
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
    enabled: true, org_name: 'Riverside Youth', primary_color: '#EC5428',
    delay_seconds: 12, scroll_percent: 50, quiet_days: 30,
    privacy_url: 'https://www.launchsession.co.uk/privacy.html',
  }))

  const other = popupSetup()
  await mailingListPopupConfig(
    { headers: { origin: 'https://somewhere-else.example' }, query: { slug: 'riverside' } }, other.res, other.client)
  expect(other.res.json).toHaveBeenCalledWith({ enabled: false })
})

test('a pop-up that is off, or never set up, says so quietly', async () => {
  for (const settings of [{ ...popupSettings, enabled: false }, null]) {
    const { res, client } = popupSetup({ settings })
    await mailingListPopupConfig(
      { headers: { origin: 'https://riverside.example' }, query: { slug: 'riverside' } }, res, client)
    expect(res.json).toHaveBeenCalledWith({ enabled: false })
  }
})

test('joining from the pop-up needs an email and the tick, not a name, and records where it came from', async () => {
  const { res, headers, rpc, invoke, client, joinReq } = popupSetup()
  await joinMailingList(joinReq(), res, client, 'https://app.launchsession.co.uk', true)
  expect(headers['Access-Control-Allow-Origin']).toBe('https://riverside.example')
  expect(rpc).toHaveBeenCalledWith('join_mailing_list', {
    p_org_slug: 'riverside', p_email: 'sam@example.org', p_first_name: null, p_source: 'website_popup',
  })
  expect(invoke).toHaveBeenCalledTimes(1)
  expect(res.json).toHaveBeenCalledWith({ success: true })
})

test('the pop-up join is refused from another website, while off, and without the tick', async () => {
  const wrongSite = popupSetup()
  await joinMailingList(wrongSite.joinReq('https://somewhere-else.example'), wrongSite.res, wrongSite.client, undefined, true)
  expect(wrongSite.res.status).toHaveBeenCalledWith(404)
  expect(wrongSite.rpc).not.toHaveBeenCalledWith('join_mailing_list', expect.anything())
  expect(wrongSite.invoke).not.toHaveBeenCalled()

  const off = popupSetup({ settings: { ...popupSettings, enabled: false } })
  await joinMailingList(off.joinReq(), off.res, off.client, undefined, true)
  expect(off.res.status).toHaveBeenCalledWith(404)
  expect(off.invoke).not.toHaveBeenCalled()

  const noTick = popupSetup()
  const req = noTick.joinReq()
  req.body.consent = false
  await joinMailingList(req, noTick.res, noTick.client, undefined, true)
  expect(noTick.res.status).toHaveBeenCalledWith(400)
  expect(noTick.invoke).not.toHaveBeenCalled()
})

test('preflights and origin rules: https anywhere, http only on localhost, www is the same website', () => {
  const { res, headers } = popupSetup()
  mailingListPopupPreflight({ headers: { origin: 'https://riverside.example' } }, res)
  expect(res.status).toHaveBeenCalledWith(204)
  expect(headers['Access-Control-Allow-Origin']).toBe('https://riverside.example')

  expect(popupOriginAllowed('https://riverside.example')).toBe(true)
  expect(popupOriginAllowed('http://localhost:3000')).toBe(true)
  expect(popupOriginAllowed('http://riverside.example')).toBe(false)
  expect(popupOriginAllowed(undefined)).toBe(false)
  expect(originMatchesWebsite('https://riverside.example', 'https://www.riverside.example')).toBe(true)
  expect(originMatchesWebsite('https://evil-riverside.example', 'https://www.riverside.example')).toBe(false)
  expect(originMatchesWebsite('https://anything.example', null)).toBe(true)
})

// ── The organisation's own website, server to server with its key ──────────

const SITE_KEY = 'lsw_0123456789abcdef0123456789abcdef'
const VISITOR = 'a'.repeat(64)

function websiteSetup({ key = SITE_KEY, enabled = true, storedKey = SITE_KEY, body = {}, headers = {}, lookupError = null } = {}) {
  const req = {
    headers: { 'content-type': 'application/json', 'x-launchsession-website-key': key, 'x-vercel-forwarded-for': '203.0.113.7', ...headers },
    body: { type: 'website_mailing_list_join', slug: 'riverside', email: ' Sam@Example.org ', first_name: ' Sam ', consent: true, visitor: VISITOR, ...body },
  }
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn(), setHeader: jest.fn() }
  const rpc = jest.fn((fn) => (fn === 'check_rate_limit'
    ? Promise.resolve({ data: true })
    : Promise.resolve({ data: [confirmRow], error: null })))
  const updates = []
  const brand = { name: 'Riverside Youth', primary_color: '#EC5428', logo_url: null, email_logo_url: null, branding_enabled: false, email_sender_name: '', email_footer_text: '', contact_email: '' }
  const from = jest.fn((table) => ({
    select: (cols) => ({
      eq: () => ({
        maybeSingle: () => {
          if (lookupError) return Promise.resolve({ data: null, error: lookupError })
          if (table === 'website_connections') return Promise.resolve({ data: storedKey ? { key_hash: createHash('sha256').update(storedKey).digest('hex') } : null, error: null })
          if (table === 'organisations' && /website_enabled/.test(cols)) return Promise.resolve({ data: { id: 'o1', website_enabled: enabled }, error: null })
          return Promise.resolve({ data: brand, error: null })
        },
      }),
    }),
    update: (row) => { updates.push([table, row]); return { eq: () => Promise.resolve({ error: null }) } },
  }))
  const invoke = jest.fn().mockResolvedValue({ data: { results: [{ ok: true }] } })
  const run = () => joinMailingListFromWebsite(req, res, { rpc, from, functions: { invoke } }, 'https://app.launchsession.co.uk')
  return { req, res, rpc, from, invoke, updates, run }
}

test('a website with its key joins someone as website_form, and they get the same confirmation email', async () => {
  const { res, rpc, invoke, updates, run } = websiteSetup()
  await run()
  expect(rpc.mock.calls.map(c => c[1].p_bucket).filter(Boolean)).toEqual([
    `mailing-list-site:visitor:${VISITOR}`, 'mailing-list-site:org:o1', 'mailing-list-site:all',
  ])
  expect(rpc).toHaveBeenCalledWith('join_mailing_list', { p_org_slug: 'riverside', p_email: 'Sam@Example.org', p_first_name: 'Sam', p_source: 'website_form' })
  expect(invoke).toHaveBeenCalledTimes(1)
  expect(invoke.mock.calls[0][1].body.recipients).toEqual([{ email: 'sam@example.org' }])
  expect(invoke.mock.calls[0][1].body.body_html).toContain(`https://app.launchsession.co.uk/subscribe/riverside/confirm/${TOKEN}`)
  expect(updates).toEqual([['website_connections', { last_used_at: expect.any(String) }]])
  expect(res.status).toHaveBeenCalledWith(200)
  expect(res.json).toHaveBeenCalledWith({ success: true })
  // Server to server: no CORS, so no browser can use this door.
  expect(res.setHeader).not.toHaveBeenCalled()
})

test('a wrong or missing key, or the add-on switched off, gets the same quiet 404 and joins nobody', async () => {
  for (const opts of [{ key: 'lsw_wrongwrongwrongwrongwrongwrong' }, { headers: { 'x-launchsession-website-key': undefined } }, { key: 'short' }, { enabled: false }, { storedKey: null }]) {
    const { res, rpc, invoke, updates, run } = websiteSetup(opts)
    await run()
    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({ error: 'This mailing list is not available.' })
    expect(rpc).not.toHaveBeenCalled()
    expect(invoke).not.toHaveBeenCalled()
    expect(updates).toEqual([])
  }
})

test('the website door needs a first name, an email, the tick and JSON, and a filled-in trap is refused', async () => {
  for (const [body, headers] of [
    [{ consent: false }, {}], [{ first_name: '' }, {}], [{ email: 'not-an-email' }, {}],
    [{ website: 'http://spam.example' }, {}], [{ first_name: 'Sam<script>' }, {}], [{}, { 'content-type': 'text/plain' }],
  ]) {
    const { res, from, rpc, run } = websiteSetup({ body, headers })
    await run()
    expect(res.status).toHaveBeenCalledWith(400)
    expect(from).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  }
})

test('a visitor hash that is not a hash is ignored, and the organisation limit still applies', async () => {
  const { rpc, run } = websiteSetup({ body: { visitor: '203.0.113.7' } })
  await run()
  expect(rpc.mock.calls.map(c => c[1].p_bucket).filter(Boolean)).toEqual(['mailing-list-site:org:o1', 'mailing-list-site:all'])
})

test('a lookup that fails is a 503, not a join', async () => {
  const { res, rpc, run } = websiteSetup({ lookupError: { message: 'connection reset' } })
  await run()
  expect(res.status).toHaveBeenCalledWith(503)
  expect(rpc).not.toHaveBeenCalled()
})

