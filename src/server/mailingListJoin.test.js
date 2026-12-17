import { joinMailingList } from './mailingListJoin'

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
  expect(rpc.mock.calls[2]).toEqual(['join_mailing_list', { p_org_slug: 'riverside', p_email: 'Sam@Example.org', p_first_name: 'Sam' }])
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
