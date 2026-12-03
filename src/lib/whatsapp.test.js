import { toWaNumber, waLink, formMessage } from './whatsapp'
import { handleWhatsapp, TEMPLATE } from './whatsappCloud'

test.each([
  ['07123 456789', '447123456789'], ['7123456789', '447123456789'], ['+44 7123 456789', '447123456789'], ['+44 (0)7123-456789', '447123456789'],
  ['00447123456789', '447123456789'], ['447123456789', '447123456789'], ['+353 87 123 4567', '353871234567'], ['+212612345678', '212612345678'],
  ['020 7946 0000', null], ['07123', null], ['', null], [null, null], ['n/a', null],
])('%s is %s to WhatsApp', (raw, out) => expect(toWaNumber(raw)).toBe(out))

test('the chat opens with the message written, & and line breaks intact', () => {
  const text = formMessage({ orgName: 'Arts & Crafts', formName: 'How was it?', sessionTitle: 'Clay', url: 'https://x.uk/f' })
  expect(decodeURIComponent(new URL(waLink('447123456789', text)).search.slice(6))).toBe('Hello, this is Arts & Crafts. Please fill in our form about Clay: How was it?\nhttps://x.uk/f')
})

describe('the server', () => {
  const connection = { org_id: 'o1', phone_number_id: '11111', waba_id: '22222', display_phone: '+44 7000', verified_name: 'Riverside', template_status: 'APPROVED' }
  const form = { id: 'f1', name: 'How\nwas it?', status: 'active', visibility: 'public' }
  let saved
  const run = async (body, { row = connection, admin = true, canEdit = true, myOrg = 'o1', meta = () => ({}) } = {}) => {
    saved = []
    const calls = []
    global.fetch = jest.fn(async (url, opts) => {
      const call = { path: url.replace(/^.*\/v[\d.]+\//, ''), method: opts.method, body: opts.body && JSON.parse(opts.body) }
      calls.push(call)
      const answer = meta(call)
      return { ok: !answer.error, json: async () => answer }
    })
    const tables = { whatsapp_connections: row, org_forms: form, sessions: { id: 's1', title: 'Football' }, organisations: { name: 'Riverside', slug: 'riverside' } }
    const client = {
      from: t => { const q = { select: () => q, eq: () => q, update: () => q, delete: () => { saved.push(['delete', t]); return q }, maybeSingle: async () => ({ data: tables[t] && { ...tables[t] } }), then: ok => ok({ error: null }) }; return q },
      rpc: async (fn, args) => { saved.push([fn, args]); return { data: fn === 'whatsapp_connection_token' ? 'secret-token' : null } },
    }
    const userClient = { rpc: async fn => ({ data: { get_my_org_id: myOrg, module_can_edit: canEdit, is_org_admin: admin }[fn] }) }
    const res = { status(c) { this.code = c; return this }, json(d) { this.body = d; return this } }
    await handleWhatsapp({ body, res, userClient, admin: client, profile: { org_id: 'o1' }, user: { id: 'u1' } })
    return { code: res.code, body: res.body, calls }
  }
  const details = { type: 'whatsapp_connect', phone_number_id: '11111', waba_id: '22222', token: 'x'.repeat(40) }

  test('sends the approved message once per number, with the session in the link', async () => {
    const r = await run({ type: 'whatsapp_form', form_id: 'f1', session_id: 's1', phones: ['07123456789', '+447123456789', '07999999999', 'nope'] },
      { meta: c => (c.body.to === '447999999999' ? { error: { code: 131026, message: 'Not on WhatsApp' } } : {}) })
    expect(r.body).toEqual({ success: true, sent: 1, failed: ['447999999999'], reason: 'Not on WhatsApp' })
    expect(r.calls).toHaveLength(2)
    const [body, button] = r.calls[0].body.template.components
    expect(body.parameters.map(p => p.text)).toEqual(['Riverside', 'How was it? (Football)'])
    expect(button.parameters[0].text).toBe('riverside/f1/s1')
  })

  test('refuses people who may not send, and a message Meta has not approved', async () => {
    expect((await run({ type: 'whatsapp_form' }, { canEdit: false })).code).toBe(403)
    expect((await run({ type: 'whatsapp_status' }, { myOrg: null })).code).toBe(403)
    expect((await run({ ...details }, { admin: false })).code).toBe(403)
    expect((await run({ type: 'whatsapp_disconnect' }, { admin: false })).code).toBe(403)
    const r = await run({ type: 'whatsapp_form' }, { row: { ...connection, template_status: 'PENDING' } })
    expect(r.code).toBe(409)
    expect(r.calls).toHaveLength(0)
  })

  test('connecting submits the message for approval and never hands the token back', async () => {
    const r = await run(details, { row: null, meta: c => (c.path.includes('phone_numbers') ? { data: [{ id: '11111', display_phone_number: '+44 7000', status: 'CONNECTED' }] } : c.method === 'POST' ? { id: 't', status: 'PENDING', category: 'UTILITY' } : { data: [] }) })
    expect(r.body).toMatchObject({ connected: true, ready: false, template_status: 'PENDING' })
    expect(r.calls.find(c => c.method === 'POST').body.name).toBe(TEMPLATE.name)
    expect(saved[0]).toEqual(['save_whatsapp_connection', expect.objectContaining({ p_org: 'o1', p_token: details.token })])
    expect(JSON.stringify(r.body)).not.toContain(details.token)
  })

  test('a number that is not switched on asks for its PIN first', async () => {
    const off = c => (c.path.includes('phone_numbers') ? { data: [{ id: '11111', status: 'PENDING' }] } : { data: [], status: 'PENDING' })
    const r = await run(details, { row: null, meta: off })
    expect(r).toMatchObject({ code: 409, body: { needs_pin: true } })
    expect(saved).toEqual([])
    const again = await run({ ...details, pin: '123456' }, { row: null, meta: off })
    expect(again.calls.some(c => c.path === '11111/register')).toBe(true)
    expect(again.code).toBe(200)
  })

  test('an expired token is explained and nothing is saved', async () => {
    const r = await run(details, { row: null, meta: () => ({ error: { code: 190 } }) })
    expect(r.code).toBe(502)
    expect(r.body.error).toMatch(/access token is not valid/)
    expect(saved).toEqual([])
  })
})
