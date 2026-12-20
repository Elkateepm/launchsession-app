import { sendPublicEnquiry } from './publicEnquiry'

const inbox = 'team@example.org'
const visitor = 'visitor+help@example.org'
function setup() {
  const req = {
    headers: { host: 'www.launchsession.co.uk', origin: 'https://www.launchsession.co.uk', 'content-type': 'application/json', 'x-vercel-forwarded-for': '192.0.2.10' },
    body: { email: visitor, message: 'Can you help?', website: '' },
  }
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
  const rpc = jest.fn().mockResolvedValue({ data: true })
  const invoke = jest.fn().mockResolvedValue({ data: { results: [{ ok: true }] } })
  const run = () => sendPublicEnquiry(req, res, { rpc, functions: { invoke } }, inbox)
  return { req, res, rpc, invoke, run }
}

test('only the support inbox receives escaped text, with the visitor as reply-to', async () => {
  const { req, res, rpc, invoke, run } = setup()
  Object.assign(req.body, { message: 'Hi <img src=x> & help', recipients: [{ email: visitor }], org_id: 'fake', subject: 'override', reply_to: inbox })
  await run()
  expect(rpc.mock.calls[0][1].p_bucket).toMatch(/^website-help:ip:[a-f0-9]{64}$/)
  expect(rpc.mock.calls[1][1].p_bucket).toBe('website-help:all')
  expect(invoke).toHaveBeenCalledTimes(1)
  const [fn, { body }] = invoke.mock.calls[0]
  expect(fn).toBe('send-volunteer-broadcast')
  expect(body.recipients).toEqual([{ email: inbox }])
  expect(body.reply_to).toBe(visitor)
  expect(body.subject).not.toBe('override')
  expect(body.body_html).toContain('&lt;img src=x&gt; &amp; help')
  expect(body.body_html).not.toContain('<img')
  expect(res.status).toHaveBeenCalledWith(200)
  expect(res.json).toHaveBeenCalledWith({ success: true })
})

test.each([
  { email: 'bad' }, { email: 'a@example.org,b@example.org' }, { email: 'a@example.org\r\nBcc:x@example.org' },
  { message: '   ' }, { message: 'x'.repeat(4001) }, { website: 'spam' }, { message: {} },
])('rejects invalid submissions before delivery %#', async patch => {
  const { req, res, rpc, invoke, run } = setup()
  Object.assign(req.body, patch)
  await run()
  expect(res.status).toHaveBeenCalledWith(400)
  expect(rpc).not.toHaveBeenCalled()
  expect(invoke).not.toHaveBeenCalled()
})

test.each([{ origin: 'https://other.example' }, { 'content-type': 'text/plain' }])('rejects foreign or non-JSON posts', async headers => {
  const { req, res, invoke, run } = setup()
  Object.assign(req.headers, headers)
  await run()
  expect(res.status).toHaveBeenCalledWith(403)
  expect(invoke).not.toHaveBeenCalled()
})

test.each([0, 1])('stops when rate limit %i is reached', async index => {
  const { rpc, res, invoke, run } = setup()
  if (index) rpc.mockResolvedValueOnce({ data: true })
  rpc.mockResolvedValueOnce({ data: false })
  await run()
  expect(res.status).toHaveBeenCalledWith(429)
  expect(invoke).not.toHaveBeenCalled()
})

test('fails closed if limits cannot be checked', async () => {
  const { rpc, res, invoke, run } = setup()
  rpc.mockResolvedValue({ error: new Error('unavailable') })
  await run()
  expect(res.status).toHaveBeenCalledWith(503)
  expect(invoke).not.toHaveBeenCalled()
})

test.each([{}, { error: 'internal' }, { data: { success: true, results: [{ ok: false }] } }])('requires confirmed provider acceptance', async result => {
  const { res, invoke, run } = setup()
  invoke.mockResolvedValue(result)
  await run()
  expect(res.status).toHaveBeenCalledWith(502)
  expect(res.json).toHaveBeenCalledWith({ error: expect.any(String) })
})

test('Ask about Connect is labelled as a Connect enquiry; unknown topics are ignored', async () => {
  const a = setup()
  a.req.body.topic = 'connect'
  await a.run()
  expect(a.invoke.mock.calls[0][1].body.subject).toBe('LaunchSession Connect enquiry from the website')
  expect(a.invoke.mock.calls[0][1].body.body_html).toContain('LaunchSession Connect')
  const b = setup()
  b.req.body.topic = '__proto__'
  await b.run()
  expect(b.invoke.mock.calls[0][1].body.subject).toBe('New question from the LaunchSession website')
})
